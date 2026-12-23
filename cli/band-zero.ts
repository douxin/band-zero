import fs from 'node:fs/promises';
import process from 'node:process';
import path from 'node:path';
import { inspectCover, setCover, removeCover } from '../server/coverStore';
import {
  createEmptyProject,
  deleteProject,
  getProject,
  getScoreFilePath,
  listProjects,
  updateProjectMeta,
  writeProjectAtomic,
} from '../server/projectStore';
import {
  DRUM_REGISTRY,
  INSTRUMENT_BY_ID,
  INSTRUMENT_REGISTRY,
  type InstrumentId,
} from '../src/shared/instruments';
import { beatToBarInfo, formatClock, midiToNoteName } from '../src/shared/musicTheory';
import {
  InstrumentIdSchema,
  NoteEventSchema,
  ProjectIdSchema,
  SectionSchema,
  SustainEventSchema,
  TempoSegmentSchema,
  TimeSignatureSchema,
  type NoteEvent,
  type Score,
  type SustainEvent,
  type TimeSignature,
  type Track,
  validateScoreDetailed,
} from '../src/shared/schema';
import { compileTimeline } from '../src/shared/timeline';

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token.startsWith('-') && token.length === 2) {
      const key = token.slice(1);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }

  return { positional, flags };
}

function getStr(flags: Record<string, string | boolean>, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = flags[k];
    if (typeof v === 'string') return v;
  }
  return undefined;
}

function getNum(flags: Record<string, string | boolean>, ...keys: string[]): number | undefined {
  const s = getStr(flags, ...keys);
  if (s === undefined) return undefined;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`Expected number for --${keys[0]}, got "${s}"`);
  return n;
}

function getBool(flags: Record<string, string | boolean>, ...keys: string[]): boolean {
  return keys.some((k) => flags[k] === true || flags[k] === 'true');
}

function parseMeter(meterStr?: string): TimeSignature | undefined {
  if (!meterStr) return undefined;
  const m = /^(\d+)\/(\d+)$/.exec(meterStr.trim());
  if (!m) throw new Error(`Invalid meter "${meterStr}", expected e.g. 4/4, 3/4, 6/8`);
  return TimeSignatureSchema.parse({ numerator: Number(m[1]), denominator: Number(m[2]) });
}

function parseBarsRange(barsStr: string, beatsPerBar: number): { startBar: number; endBar: number; startBeat: number; endBeat: number } {
  const m = /^(\d+)(?:-(\d+))?$/.exec(barsStr.trim());
  if (!m) throw new Error(`Invalid --bars "${barsStr}", expected format like "17-32" or "8"`);
  const startBar = Number(m[1]);
  const endBar = m[2] ? Number(m[2]) : startBar;
  if (startBar < 1 || endBar < startBar) {
    throw new Error(`Invalid bar range ${startBar}-${endBar} (bars are 1-based and end >= start)`);
  }
  return {
    startBar,
    endBar,
    startBeat: (startBar - 1) * beatsPerBar,
    endBeat: endBar * beatsPerBar,
  };
}

async function readJsonInput(filePath?: string): Promise<unknown> {
  let raw: string;
  if (filePath && filePath !== '-') {
    raw = await fs.readFile(filePath, 'utf-8');
  } else {
    if (process.stdin.isTTY) {
      throw new Error('Missing --file <path> or piped JSON on stdin');
    }
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    raw = Buffer.concat(chunks).toString('utf-8');
  }
  return JSON.parse(raw);
}

function extractNotesAndControls(input: unknown): {
  notes: NoteEvent[];
  sustain?: SustainEvent[];
  mix?: Track['mix'];
} {
  if (Array.isArray(input)) {
    const notes = input.map((item) => NoteEventSchema.parse(item));
    return { notes };
  }
  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (!Array.isArray(obj.notes)) {
      throw new Error('Missing notes array. Pass explicit notes: [] to clear a track.');
    }
    const rawNotes = obj.notes;
    const notes = rawNotes.map((item) => NoteEventSchema.parse(item));
    const rawSustain =
      obj.controls && typeof obj.controls === 'object' && Array.isArray((obj.controls as Record<string, unknown>).sustain)
        ? ((obj.controls as Record<string, unknown>).sustain as unknown[])
        : Array.isArray(obj.sustain)
          ? obj.sustain
          : undefined;
    const sustain = rawSustain ? rawSustain.map((s) => SustainEventSchema.parse(s)) : undefined;
    const mix = obj.mix && typeof obj.mix === 'object' ? (obj.mix as Track['mix']) : undefined;
    return { notes, sustain, mix };
  }
  throw new Error('Expected JSON array of notes or object { notes, controls?, mix? }');
}

function printOutput(asJson: boolean, data: unknown, humanText: string): void {
  if (asJson) {
    console.log(JSON.stringify(data, null, 2));
  } else {
    console.log(humanText);
  }
}

function printHelp(): void {
  console.log(`Band Zero CLI (v2.0) — Non-interactive composition & project management tool

Usage:
  npm run band-zero -- <command> [subcommand] [args] [options]
  npx band-zero <command> [subcommand] [args] [options]

Commands:
  instruments [--json]
      List all built-in instruments, ranges, and drum pieces.

  project list [--json]
      List all existing projects under projects/.

  project create <id> --title <title> [--subtitle <s>] [--bpm 112] [--meter 4/4]
                 [--key "C major"] [--genre <g>] [--description <d>] [--composer <c>] [--json]
      Create a new empty project.

  project delete <id> [--json]
      Delete a project permanently.

  cover inspect <id> [--json]
      Check for a custom cover. No image generation.

  cover set <id> --file <image> [--prompt-file <text.md>] [--json]
      Install a PNG, JPEG or WebP as a 2:1 cover via FFmpeg. Only on explicit request.

  cover remove <id> [--json]
      Remove the custom image and prompt, returning to the bundled artwork.

  score summary <id> [--json]
      Print a compact token-efficient overview (sections, tracks, bar spans, ranges).

  score inspect <id> --track <trackId> [--bars 17-32] [--json]
      Inspect notes and sustain controls for a track (optionally filtered to 1-based bars).

  score apply <id> [--file <score.json>] [--json]
      Validate and atomically write a complete Score JSON (from --file or stdin).

  score update-meta <id> [--title ...] [--subtitle ...] [--genre ...] [--description ...]
                    [--bpm ...] [--key ...] [--meter 4/4] [--sections-file <path>]
                    [--tempo-map-file <path>] [--json]
      Update project metadata, timing, sections, or tempoMap.

  score validate <id> [--json]
      Run strict Zod schema validation and musical health checks.

  track add <id> --instrument <instId> --name <name> [--track-id <tid>]
            [--volume 0.85] [--pan 0] [--reverb 0.22] [--file <notes.json>] [--json]
      Add a new instrument track (with optional initial notes/controls JSON).

  track remove <id> --track <trackId> [--json]
      Remove an instrument track from the project.

  track patch <id> --track <trackId> --mode <replace|replace-bars|append|remove-bars>
              [--bars 17-24] [--file <patch.json>] [--name ...] [--volume ...] [--pan ...] [--reverb ...] [--json]
      Surgically update a track's notes/controls or mix without touching other tracks.
`);
}

async function run(): Promise<void> {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const asJson = getBool(flags, 'json');

  if (positional.length === 0 || getBool(flags, 'help', 'h') || positional[0] === 'help') {
    printHelp();
    return;
  }

  const [cmd, sub, arg1] = positional;

  // 1. instruments
  if (cmd === 'instruments') {
    const arrangement = {
      guide: '.agents/skills/band-zero/SKILL.md',
      catalog: 'docs/instruments.md',
      trackPolicy: 'No fixed ensemble size. Use independent parts as needed. Instruments may repeat with unique track IDs.',
      pitchPolicy: 'For isPercussion=true use drum from that instrument’s drumIds. Otherwise use concert pitch, including taiko, timpani and bells.',
    };
    const payload = { instruments: INSTRUMENT_REGISTRY, drums: DRUM_REGISTRY, arrangement };
    const lines = [
      arrangement.trackPolicy,
      arrangement.pitchPolicy,
      `Built-in Instruments (${INSTRUMENT_REGISTRY.length}):`,
      ...INSTRUMENT_REGISTRY.map(i => [
        `  - ${i.id.padEnd(22)} ${i.name.padEnd(21)} (${i.zhName})`,
        i.rangeLabel.padEnd(9),
        `sustain=${i.supportsSustain ? 'yes' : 'no'}`,
        `engine=${i.engine}`,
        i.drumIds && 'drum=' + i.drumIds.join(','),
        i.modeledFrom && 'modeled from ' + i.modeledFrom,
      ].filter(Boolean).join(' | ')),
      '',
      `Drum IDs (${DRUM_REGISTRY.length}, see each instrument for allowed IDs):`,
      ...DRUM_REGISTRY.map(
        (d) => `  - ${d.id.padEnd(14)} [${d.shortLabel}] ${d.name} (${d.zhName}) | MIDI ${d.midi}`
      ),
    ];
    printOutput(asJson, payload, lines.join('\n'));
    return;
  }

  if (cmd === 'cover') {
    const id = ProjectIdSchema.parse(arg1);
    if (!await getProject(id)) throw new Error('Project not found: ' + id);
    const dir = path.dirname(getScoreFilePath(id));
    if (sub === 'set') {
      const file = getStr(flags, 'file', 'f');
      if (!file) throw new Error('cover set requires --file <image>');
      const prompt = getStr(flags, 'prompt-file');
      if ('prompt-file' in flags && !prompt) throw new Error('Expected a path after --prompt-file');
      await setCover(dir, file, prompt);
    } else if (sub === 'remove') {
      await removeCover(dir);
    } else if (sub !== 'inspect') {
      throw new Error('Use cover inspect, set or remove');
    }
    const cover = await inspectCover(dir);
    printOutput(asJson, { ok: true, id, ...cover }, id + ': ' + (cover.file ?? 'bundled artwork'));
    return;
  }

  // 2. project ...
  if (cmd === 'project') {
    if (sub === 'list') {
      const projects = await listProjects();
      const lines =
        projects.length === 0
          ? 'No projects found in projects/.'
          : [
              `Projects (${projects.length}):`,
              ...projects.map(
                (p) =>
                  `  - ${p.id.padEnd(20)} | ${p.title} | ${formatClock(p.durationSec)} | ${Math.round(p.bpm)} BPM | ${p.trackCount} tracks (${p.instruments.join(', ') || 'empty'})`
              ),
            ].join('\n');
      printOutput(asJson, { projects }, lines);
      return;
    }

    if (sub === 'create') {
      const id = ProjectIdSchema.parse(arg1);
      const title = getStr(flags, 'title');
      if (!title) throw new Error('--title is required for `project create`');
      const created = await createEmptyProject({
        id,
        title,
        subtitle: getStr(flags, 'subtitle'),
        composer: getStr(flags, 'composer'),
        genre: getStr(flags, 'genre'),
        description: getStr(flags, 'description'),
        bpm: getNum(flags, 'bpm'),
        keySignature: getStr(flags, 'key', 'key-signature'),
        timeSignature: parseMeter(getStr(flags, 'meter')),
      });
      printOutput(
        asJson,
        { ok: true, project: created },
        `Created project "${created.id}" (${created.meta.title}) at projects/${created.id}/score.json`
      );
      return;
    }

    if (sub === 'delete') {
      const id = ProjectIdSchema.parse(arg1);
      const deleted = await deleteProject(id);
      if (!deleted) throw new Error(`Project "${id}" not found`);
      printOutput(asJson, { ok: true, deleted: true, id }, `Deleted project "${id}".`);
      return;
    }

    throw new Error(`Unknown project subcommand "${sub ?? ''}". Use list | create | delete.`);
  }

  // 3. score ...
  if (cmd === 'score') {
    if (sub === 'summary') {
      const id = ProjectIdSchema.parse(arg1);
      const score = await getProject(id);
      if (!score) throw new Error(`Project "${id}" not found`);
      const tl = compileTimeline(score);

      const tracksSummary = tl.tracks.map((ct) => {
        const spec = INSTRUMENT_BY_ID.get(ct.track.instrument)!;
        const firstBeat = ct.notes.length > 0 ? ct.notes[0].startBeat : null;
        const lastEndBeat =
          ct.notes.length > 0
            ? Math.max(...ct.notes.map((n) => n.startBeat + n.durationBeats))
            : null;
        return {
          id: ct.track.id,
          instrument: ct.track.instrument,
          name: ct.track.name,
          noteCount: ct.notes.length,
          sustainCount: ct.sustain.length,
          range: spec.isPercussion
            ? ct.usedDrums
            : ct.notes.length > 0
              ? `${midiToNoteName(ct.minMidi)}-${midiToNoteName(ct.maxMidi)}`
              : 'empty',
          firstBar: firstBeat !== null ? beatToBarInfo(firstBeat, score.timing.timeSignature.numerator, score.timing.timeSignature.denominator).bar : null,
          lastBar: lastEndBeat !== null ? beatToBarInfo(Math.max(0, lastEndBeat - 0.001), score.timing.timeSignature.numerator, score.timing.timeSignature.denominator).bar : null,
          mix: ct.track.mix,
        };
      });

      const payload = {
        id: score.id,
        meta: score.meta,
        timing: score.timing,
        totalBars: tl.totalBars,
        totalBeats: tl.totalBeats,
        durationSec: Number(tl.totalSeconds.toFixed(2)),
        sections: (score.sections ?? []).map((s) => ({
          ...s,
          startBar: Math.floor(s.startBeat / tl.beatsPerBar) + 1,
          endBar: Math.ceil(s.endBeat / tl.beatsPerBar),
        })),
        tracks: tracksSummary,
      };

      const lines = [
        `Score Summary: ${score.meta.title} (${score.id})`,
        `  Timing: ${score.timing.bpm} BPM | ${score.timing.timeSignature.numerator}/${score.timing.timeSignature.denominator} | ${score.timing.keySignature} | ${tl.totalBars} bars (${formatClock(tl.totalSeconds)})`,
        `  Sections: ${(score.sections ?? []).map((s) => `${s.name}[b${Math.floor(s.startBeat / tl.beatsPerBar) + 1}-${Math.ceil(s.endBeat / tl.beatsPerBar)}]`).join(', ') || 'none'}`,
        `  Tracks (${tracksSummary.length}):`,
        ...tracksSummary.map(
          (t) =>
            `    - ${t.id} (${t.instrument}) "${t.name}": ${t.noteCount} notes | bars ${t.firstBar ?? '-'}..${t.lastBar ?? '-'} | range=${Array.isArray(t.range) ? t.range.join(',') : t.range}`
        ),
      ];
      printOutput(asJson, payload, lines.join('\n'));
      return;
    }

    if (sub === 'inspect') {
      const id = ProjectIdSchema.parse(arg1);
      const trackId = getStr(flags, 'track');
      if (!trackId) throw new Error('--track <trackId> is required for `score inspect`');
      const score = await getProject(id);
      if (!score) throw new Error(`Project "${id}" not found`);
      const track = score.tracks.find((t) => t.id === trackId);
      if (!track) throw new Error(`Track "${trackId}" not found in project "${id}"`);

      const tl = compileTimeline(score);
      const barsOpt = getStr(flags, 'bars');
      let notes = track.notes;
      let sustain = track.controls?.sustain ?? [];
      let barFilter: { startBar: number; endBar: number; startBeat: number; endBeat: number } | null = null;

      if (barsOpt) {
        barFilter = parseBarsRange(barsOpt, tl.beatsPerBar);
        notes = notes.filter(
          (n) => n.startBeat >= barFilter!.startBeat - 1e-4 && n.startBeat < barFilter!.endBeat - 1e-4
        );
        sustain = sustain.filter(
          (s) => s.beat >= barFilter!.startBeat - 1e-4 && s.beat < barFilter!.endBeat - 1e-4
        );
      }

      const payload = {
        projectId: id,
        track: {
          id: track.id,
          instrument: track.instrument,
          name: track.name,
          mix: track.mix,
        },
        bars: barFilter ? `${barFilter.startBar}-${barFilter.endBar}` : 'all',
        noteCount: notes.length,
        notes,
        sustain,
      };
      printOutput(
        asJson,
        payload,
        `Track "${track.id}" (${track.instrument}) [${payload.bars}]: ${notes.length} notes, ${sustain.length} sustain events\n` +
          JSON.stringify(notes.slice(0, 40), null, 2) +
          (notes.length > 40 ? `\n... (${notes.length - 40} more notes; use --json to view all)` : '')
      );
      return;
    }

    if (sub === 'apply') {
      const id = ProjectIdSchema.parse(arg1);
      const raw = (await readJsonInput(getStr(flags, 'file', 'f'))) as Record<string, unknown>;
      const existing = await getProject(id);

      const candidate = {
        ...raw,
        schemaVersion: 2,
        id,
        meta: {
          ...(raw.meta && typeof raw.meta === 'object' ? (raw.meta as Record<string, unknown>) : {}),
          createdAt:
            existing?.meta.createdAt ??
            ((raw.meta as Record<string, unknown> | undefined)?.createdAt as string | undefined) ??
            new Date().toISOString(),
        },
      };

      const validation = validateScoreDetailed(candidate);
      if (!validation.valid || !validation.score) {
        printOutput(
          asJson,
          { ok: false, errors: validation.errors, warnings: validation.warnings },
          `Validation failed:\n${validation.errors.map((e) => `  [ERROR] ${e.path}: ${e.message}`).join('\n')}`
        );
        process.exitCode = 1;
        return;
      }

      const saved = await writeProjectAtomic(validation.score);
      const tl = compileTimeline(saved);
      const payload = {
        ok: true,
        id: saved.id,
        file: `projects/${saved.id}/score.json`,
        tracks: saved.tracks.length,
        notes: saved.tracks.reduce((sum, t) => sum + t.notes.length, 0),
        durationSec: Number(tl.totalSeconds.toFixed(2)),
        warnings: validation.warnings,
      };
      const warnLines = validation.warnings.map((w) => `  [WARN] ${w.path}: ${w.message}`);
      printOutput(
        asJson,
        payload,
        [
          `Applied score to "${saved.id}" (${payload.tracks} tracks, ${payload.notes} notes, ${formatClock(tl.totalSeconds)})`,
          ...warnLines,
        ].join('\n')
      );
      return;
    }

    if (sub === 'update-meta') {
      const id = ProjectIdSchema.parse(arg1);
      const existing = await getProject(id);
      if (!existing) throw new Error(`Project "${id}" not found`);

      let updated: Score = await updateProjectMeta(id, {
        title: getStr(flags, 'title'),
        subtitle: getStr(flags, 'subtitle'),
        composer: getStr(flags, 'composer'),
        genre: getStr(flags, 'genre'),
        description: getStr(flags, 'description'),
        bpm: getNum(flags, 'bpm'),
        keySignature: getStr(flags, 'key', 'key-signature'),
        timeSignature: parseMeter(getStr(flags, 'meter')),
      });

      const sectionsFile = getStr(flags, 'sections-file');
      const tempoMapFile = getStr(flags, 'tempo-map-file');
      if (sectionsFile || tempoMapFile) {
        const next: Score = structuredClone(updated);
        if (sectionsFile) {
          const rawSections = await readJsonInput(sectionsFile);
          if (!Array.isArray(rawSections)) throw new Error('sections-file must contain a JSON array');
          next.sections = rawSections.map((s) => SectionSchema.parse(s));
        }
        if (tempoMapFile) {
          const rawTempo = await readJsonInput(tempoMapFile);
          if (!Array.isArray(rawTempo)) throw new Error('tempo-map-file must contain a JSON array');
          next.timing.tempoMap = rawTempo.map((s) => TempoSegmentSchema.parse(s));
        }
        updated = await writeProjectAtomic(next);
      }

      printOutput(
        asJson,
        { ok: true, id: updated.id, meta: updated.meta, timing: updated.timing },
        `Updated metadata for "${updated.id}" (${updated.meta.title}).`
      );
      return;
    }

    if (sub === 'validate') {
      const id = ProjectIdSchema.parse(arg1);
      const filePath = getScoreFilePath(id);
      const rawText = await fs.readFile(filePath, 'utf-8');
      const rawJson = JSON.parse(rawText);
      const result = validateScoreDetailed(rawJson);

      const payload = {
        valid: result.valid,
        id,
        errors: result.errors,
        warnings: result.warnings,
      };

      const lines = [
        `Validation for "${id}": ${result.valid ? 'VALID' : 'INVALID'}`,
        ...result.errors.map((e) => `  [ERROR] ${e.path}: ${e.message}`),
        ...result.warnings.map((w) => `  [WARN]  ${w.path}: ${w.message}`),
      ];
      printOutput(asJson, payload, lines.join('\n'));
      if (!result.valid) process.exitCode = 1;
      return;
    }

    throw new Error(`Unknown score subcommand "${sub ?? ''}". Use summary | inspect | apply | update-meta | validate.`);
  }

  // 4. track ...
  if (cmd === 'track') {
    const id = ProjectIdSchema.parse(arg1);
    const score = await getProject(id);
    if (!score) throw new Error(`Project "${id}" not found`);

    if (sub === 'add') {
      const instrument = InstrumentIdSchema.parse(getStr(flags, 'instrument')) as InstrumentId;
      const spec = INSTRUMENT_BY_ID.get(instrument)!;
      const name = getStr(flags, 'name') ?? spec.name;
      const requestedTrackId = getStr(flags, 'track-id', 'track');

      let trackId = requestedTrackId ?? `track-${instrument}`;
      const usedIds = new Set(score.tracks.map((t) => t.id));
      let counter = 2;
      while (usedIds.has(trackId)) {
        trackId = `${requestedTrackId ?? `track-${instrument}`}-${counter++}`;
      }

      let notes: NoteEvent[] = [];
      let sustain: SustainEvent[] | undefined;
      let fileMix: Track['mix'];

      const fileFlag = getStr(flags, 'file', 'f');
      if (fileFlag || !process.stdin.isTTY) {
        const parsedInput = extractNotesAndControls(await readJsonInput(fileFlag));
        notes = parsedInput.notes;
        sustain = parsedInput.sustain;
        fileMix = parsedInput.mix;
      }

      const newTrack: Track = {
        id: trackId,
        instrument,
        name,
        mix: {
          volume: getNum(flags, 'volume') ?? fileMix?.volume ?? spec.defaultMix.volume,
          pan: getNum(flags, 'pan') ?? fileMix?.pan ?? spec.defaultMix.pan,
          reverbSend: getNum(flags, 'reverb', 'reverb-send') ?? fileMix?.reverbSend ?? spec.defaultMix.reverbSend,
        },
        notes,
        ...(sustain && sustain.length > 0 ? { controls: { sustain } } : {}),
      };

      const nextScore: Score = {
        ...score,
        tracks: [...score.tracks, newTrack],
      };

      const validation = validateScoreDetailed(nextScore);
      if (!validation.valid || !validation.score) {
        printOutput(
          asJson,
          { ok: false, errors: validation.errors },
          `Failed to add track:\n${validation.errors.map((e) => `  [ERROR] ${e.path}: ${e.message}`).join('\n')}`
        );
        process.exitCode = 1;
        return;
      }

      const saved = await writeProjectAtomic(validation.score);
      printOutput(
        asJson,
        { ok: true, id: saved.id, trackId, instrument, noteCount: notes.length, warnings: validation.warnings },
        `Added track "${trackId}" (${instrument}, ${notes.length} notes) to "${saved.id}".`
      );
      return;
    }

    if (sub === 'remove') {
      const trackId = getStr(flags, 'track', 'track-id');
      if (!trackId) throw new Error('--track <trackId> is required for `track remove`');
      const idx = score.tracks.findIndex((t) => t.id === trackId);
      if (idx === -1) throw new Error(`Track "${trackId}" not found in project "${id}"`);

      const nextScore: Score = {
        ...score,
        tracks: score.tracks.filter((t) => t.id !== trackId),
      };
      const saved = await writeProjectAtomic(nextScore);
      printOutput(
        asJson,
        { ok: true, id: saved.id, removedTrackId: trackId, remainingTracks: saved.tracks.length },
        `Removed track "${trackId}" from "${saved.id}".`
      );
      return;
    }

    if (sub === 'patch') {
      const trackId = getStr(flags, 'track', 'track-id');
      if (!trackId) throw new Error('--track <trackId> is required for `track patch`');
      const mode = getStr(flags, 'mode') ?? 'replace';
      if (!['replace', 'replace-bars', 'append', 'remove-bars'].includes(mode)) {
        throw new Error(`Invalid --mode "${mode}". Use replace | replace-bars | append | remove-bars`);
      }

      const trackIdx = score.tracks.findIndex((t) => t.id === trackId);
      if (trackIdx === -1) throw new Error(`Track "${trackId}" not found in project "${id}"`);

      const currentTrack = structuredClone(score.tracks[trackIdx]);
      const tl = compileTimeline(score);
      const barsFlag = getStr(flags, 'bars');

      let incomingNotes: NoteEvent[] = [];
      let incomingSustain: SustainEvent[] | undefined;
      let incomingMix: Track['mix'];

      if (mode !== 'remove-bars') {
        const fileFlag = getStr(flags, 'file', 'f');
        const extracted = extractNotesAndControls(await readJsonInput(fileFlag));
        incomingNotes = extracted.notes;
        incomingSustain = extracted.sustain;
        incomingMix = extracted.mix;
      }

      if (mode === 'replace') {
        currentTrack.notes = incomingNotes;
        if (incomingSustain !== undefined) {
          currentTrack.controls = incomingSustain.length > 0 ? { sustain: incomingSustain } : undefined;
        }
      } else if (mode === 'append') {
        currentTrack.notes = [...currentTrack.notes, ...incomingNotes];
        if (incomingSustain && incomingSustain.length > 0) {
          currentTrack.controls = {
            sustain: [...(currentTrack.controls?.sustain ?? []), ...incomingSustain],
          };
        }
      } else if (mode === 'replace-bars' || mode === 'remove-bars') {
        if (!barsFlag) throw new Error(`--bars <start-end> is required for --mode ${mode}`);
        const range = parseBarsRange(barsFlag, tl.beatsPerBar);
        const outside = (beat: number) => beat < range.startBeat - 1e-4 || beat >= range.endBeat - 1e-4;
        if (incomingNotes.some(n => outside(n.startBeat)) ||
            incomingSustain?.some(s => outside(s.beat) && !(s.beat === range.endBeat && !s.down))) {
          throw new Error('Patch starts outside --bars. Use absolute beat positions within the selected bars.');
        }
        const keptNotes = currentTrack.notes.filter(
          (n) => n.startBeat < range.startBeat - 1e-4 || n.startBeat >= range.endBeat - 1e-4
        );
        currentTrack.notes = mode === 'replace-bars' ? [...keptNotes, ...incomingNotes] : keptNotes;

        if (currentTrack.controls?.sustain || incomingSustain) {
          const keptSustain = (currentTrack.controls?.sustain ?? []).filter(
            (s) => s.beat < range.startBeat - 1e-4 || s.beat >= range.endBeat - 1e-4
          );
          const mergedSustain =
            mode === 'replace-bars' && incomingSustain
              ? [...keptSustain, ...incomingSustain]
              : keptSustain;
          currentTrack.controls = mergedSustain.length > 0 ? { sustain: mergedSustain } : undefined;
        }
      }

      // Optional track metadata / mix overrides
      const newName = getStr(flags, 'name');
      if (newName) currentTrack.name = newName;
      const spec = INSTRUMENT_BY_ID.get(currentTrack.instrument)!;
      const baseMix = currentTrack.mix ?? spec.defaultMix;
      currentTrack.mix = {
        volume: getNum(flags, 'volume') ?? incomingMix?.volume ?? baseMix.volume,
        pan: getNum(flags, 'pan') ?? incomingMix?.pan ?? baseMix.pan,
        reverbSend: getNum(flags, 'reverb', 'reverb-send') ?? incomingMix?.reverbSend ?? baseMix.reverbSend,
      };

      const nextTracks = [...score.tracks];
      nextTracks[trackIdx] = currentTrack;
      const validation = validateScoreDetailed({ ...score, tracks: nextTracks });
      if (!validation.valid || !validation.score) {
        printOutput(
          asJson,
          { ok: false, errors: validation.errors },
          `Patch validation failed:\n${validation.errors.map((e) => `  [ERROR] ${e.path}: ${e.message}`).join('\n')}`
        );
        process.exitCode = 1;
        return;
      }

      const saved = await writeProjectAtomic(validation.score);
      const updatedTrack = saved.tracks[trackIdx];
      printOutput(
        asJson,
        {
          ok: true,
          id: saved.id,
          trackId: updatedTrack.id,
          mode,
          bars: barsFlag ?? null,
          noteCount: updatedTrack.notes.length,
          warnings: validation.warnings,
        },
        `Patched track "${updatedTrack.id}" in "${saved.id}" (mode=${mode}${barsFlag ? `, bars=${barsFlag}` : ''}, total ${updatedTrack.notes.length} notes).`
      );
      return;
    }

    throw new Error(`Unknown track subcommand "${sub ?? ''}". Use add | remove | patch.`);
  }

  throw new Error(`Unknown command "${cmd}". Run \`npm run band-zero -- --help\` for usage.`);
}

run().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  if (process.argv.includes('--json')) {
    console.error(JSON.stringify({ ok: false, error: message }));
  } else {
    console.error(`Error: ${message}`);
  }
  process.exit(1);
});
