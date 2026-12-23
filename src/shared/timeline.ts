import { DRUM_BY_ID, INSTRUMENT_BY_ID, type DrumId, type InstrumentId } from './instruments';
import { parsePitchToMidi } from './musicTheory';
import type { NoteEvent, ProjectSummary, Score, Section, TempoSegment, Track } from './schema';

interface ResolvedTempoSpan {
  startBeat: number;
  endBeat: number;
  startBpm: number;
  endBpm: number;
  curve: 'step' | 'linear';
  startSec: number;
  endSec: number;
}

export interface CompiledNoteEvent {
  trackId: string;
  instrument: InstrumentId;
  noteIndex: number;
  startBeat: number;
  durationBeats: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  midi: number;
  pitchName: string;
  drum?: DrumId;
  velocity: number;
  articulation: NonNullable<NoteEvent['articulation']>;
  targetMidi?: number;
  customVibrato?: boolean;
}

export interface CompiledSustainEvent {
  trackId: string;
  beat: number;
  timeSec: number;
  down: boolean;
}

export interface CompiledTrack {
  track: Track;
  notes: CompiledNoteEvent[];
  sustain: CompiledSustainEvent[];
  minMidi: number;
  maxMidi: number;
  usedDrums: DrumId[];
}

export interface CompiledTimeline {
  beatsPerBar: number;
  totalBeats: number;
  totalBars: number;
  totalSeconds: number;
  bpmRange: [number, number];
  beatToSec: (beat: number) => number;
  secToBeat: (sec: number) => number;
  bpmAtBeat: (beat: number) => number;
  sectionAtBeat: (beat: number) => Section | undefined;
  tracks: CompiledTrack[];
}

function integrateSpanDuration(
  beats: number,
  startBpm: number,
  endBpm: number,
  curve: 'step' | 'linear'
): number {
  if (beats <= 0) return 0;
  if (curve === 'step' || Math.abs(endBpm - startBpm) < 1e-6) {
    return (beats * 60) / startBpm;
  }
  return ((60 * beats) / (endBpm - startBpm)) * Math.log(endBpm / startBpm);
}

function invertSpanOffset(
  dt: number,
  spanBeats: number,
  startBpm: number,
  endBpm: number,
  curve: 'step' | 'linear'
): number {
  if (dt <= 0) return 0;
  if (curve === 'step' || Math.abs(endBpm - startBpm) < 1e-6) {
    return (dt * startBpm) / 60;
  }
  const slope = (endBpm - startBpm) / spanBeats;
  const bpmAtT = startBpm * Math.exp((dt * slope) / 60);
  return (bpmAtT - startBpm) / slope;
}

function buildTempoSpans(defaultBpm: number, tempoMap?: TempoSegment[]): ResolvedTempoSpan[] {
  if (!tempoMap || tempoMap.length === 0) {
    return [
      {
        startBeat: 0,
        endBeat: Number.POSITIVE_INFINITY,
        startBpm: defaultBpm,
        endBpm: defaultBpm,
        curve: 'step',
        startSec: 0,
        endSec: Number.POSITIVE_INFINITY,
      },
    ];
  }

  const sorted = [...tempoMap].sort((a, b) => a.startBeat - b.startBeat);
  const spans: ResolvedTempoSpan[] = [];
  let cursorBeat = 0;
  let cursorSec = 0;
  let currentBpm = defaultBpm;

  for (const seg of sorted) {
    if (seg.startBeat > cursorBeat + 1e-6) {
      const gapBeats = seg.startBeat - cursorBeat;
      const gapSec = integrateSpanDuration(gapBeats, currentBpm, currentBpm, 'step');
      spans.push({
        startBeat: cursorBeat,
        endBeat: seg.startBeat,
        startBpm: currentBpm,
        endBpm: currentBpm,
        curve: 'step',
        startSec: cursorSec,
        endSec: cursorSec + gapSec,
      });
      cursorBeat = seg.startBeat;
      cursorSec += gapSec;
    }

    const segBeats = seg.endBeat - seg.startBeat;
    const segSec = integrateSpanDuration(segBeats, seg.startBpm, seg.endBpm, seg.curve);
    spans.push({
      startBeat: seg.startBeat,
      endBeat: seg.endBeat,
      startBpm: seg.startBpm,
      endBpm: seg.endBpm,
      curve: seg.curve,
      startSec: cursorSec,
      endSec: cursorSec + segSec,
    });
    cursorBeat = seg.endBeat;
    cursorSec += segSec;
    currentBpm = seg.endBpm;
  }

  spans.push({
    startBeat: cursorBeat,
    endBeat: Number.POSITIVE_INFINITY,
    startBpm: currentBpm,
    endBpm: currentBpm,
    curve: 'step',
    startSec: cursorSec,
    endSec: Number.POSITIVE_INFINITY,
  });

  return spans;
}

export function compileTimeline(score: Score): CompiledTimeline {
  const { numerator, denominator } = score.timing.timeSignature;
  const beatsPerBar = numerator * (4 / denominator);
  const spans = buildTempoSpans(score.timing.bpm, score.timing.tempoMap);

  const beatToSec = (beat: number): number => {
    const b = Math.max(0, beat);
    for (const span of spans) {
      if (b <= span.endBeat || !Number.isFinite(span.endBeat)) {
        const localBeats = b - span.startBeat;
        if (!Number.isFinite(span.endBeat) || span.curve === 'step') {
          return span.startSec + (localBeats * 60) / span.startBpm;
        }
        const spanLen = span.endBeat - span.startBeat;
        const frac = Math.min(1, localBeats / spanLen);
        const targetBpm = span.startBpm + (span.endBpm - span.startBpm) * frac;
        return span.startSec + integrateSpanDuration(localBeats, span.startBpm, targetBpm, 'linear');
      }
    }
    const last = spans[spans.length - 1];
    return last.startSec + ((b - last.startBeat) * 60) / last.startBpm;
  };

  const secToBeat = (sec: number): number => {
    const t = Math.max(0, sec);
    for (const span of spans) {
      if (t <= span.endSec || !Number.isFinite(span.endSec)) {
        const dt = t - span.startSec;
        if (!Number.isFinite(span.endBeat)) {
          return span.startBeat + (dt * span.startBpm) / 60;
        }
        return (
          span.startBeat +
          invertSpanOffset(dt, span.endBeat - span.startBeat, span.startBpm, span.endBpm, span.curve)
        );
      }
    }
    const last = spans[spans.length - 1];
    return last.startBeat + ((t - last.startSec) * last.startBpm) / 60;
  };

  const bpmAtBeat = (beat: number): number => {
    const b = Math.max(0, beat);
    for (const span of spans) {
      if (b <= span.endBeat || !Number.isFinite(span.endBeat)) {
        if (!Number.isFinite(span.endBeat) || span.curve === 'step') {
          return span.startBpm;
        }
        const frac = (b - span.startBeat) / Math.max(1e-6, span.endBeat - span.startBeat);
        return span.startBpm + (span.endBpm - span.startBpm) * frac;
      }
    }
    return score.timing.bpm;
  };

  const sections = score.sections ?? [];
  const sectionAtBeat = (beat: number): Section | undefined =>
    sections.find((s) => beat >= s.startBeat && beat < s.endBeat);

  let maxBeat = 0;
  let maxSec = 0;

  for (const sec of sections) {
    maxBeat = Math.max(maxBeat, sec.endBeat);
  }

  const compiledTracks: CompiledTrack[] = score.tracks.map((track) => {
    const inst = INSTRUMENT_BY_ID.get(track.instrument)!;
    let minMidi = 127;
    let maxMidi = 0;
    const drumSet = new Set<DrumId>();

    const compiledNotes: CompiledNoteEvent[] = track.notes.map((note, noteIndex) => {
      const articulation = note.articulation ?? 'normal';
      const rawStartSec = Math.max(0, beatToSec(note.startBeat) + (note.microOffsetSec ?? 0));
      const rawEndSec = beatToSec(note.startBeat + note.durationBeats);
      let durSec = Math.max(0.03, rawEndSec - rawStartSec);

      if (articulation === 'spiccato') {
        durSec = Math.max(.035, Math.min(.18, durSec * .4));
      } else if (articulation === 'pizzicato') {
        durSec = Math.min(.36, durSec);
      } else if (articulation === 'marcato') {
        durSec *= .8;
      } else if (articulation === 'staccato') {
        durSec = Math.max(0.03, durSec * 0.55);
      } else if (articulation === 'legato') {
        durSec = durSec * 1.06;
      }

      const velBoost = articulation === 'marcato' ? Math.min(1, note.velocity * 1.28) : articulation === 'accent' ? Math.min(1, note.velocity * 1.18) : note.velocity;

      let midi = 60;
      let pitchName = 'C4';
      let drum: DrumId | undefined;

      if (inst.isPercussion && note.drum) {
        drum = note.drum;
        drumSet.add(drum);
        const drumSpec = DRUM_BY_ID.get(drum);
        midi = drumSpec?.midi ?? 36;
        pitchName = drumSpec?.shortLabel ?? drum;
      } else if (note.pitch !== undefined) {
        midi = parsePitchToMidi(note.pitch);
        pitchName = typeof note.pitch === 'string' ? note.pitch : String(midi);
      }

      minMidi = Math.min(minMidi, midi);
      maxMidi = Math.max(maxMidi, midi);
      maxBeat = Math.max(maxBeat, note.startBeat + note.durationBeats);
      maxSec = Math.max(maxSec, rawStartSec + durSec);

      return {
        trackId: track.id,
        instrument: track.instrument,
        noteIndex,
        startBeat: note.startBeat,
        durationBeats: note.durationBeats,
        startSec: rawStartSec,
        endSec: rawStartSec + durSec,
        durationSec: durSec,
        midi,
        pitchName,
        drum,
        velocity: velBoost,
        articulation,
        ...(track.controls?.vibratoDepth?.length && { customVibrato: true }),
        ...(note.targetPitch !== undefined && { targetMidi: parsePitchToMidi(note.targetPitch) }),
      };
    });

    const compiledSustain: CompiledSustainEvent[] = (track.controls?.sustain ?? []).map((ev) => {
      const timeSec = beatToSec(ev.beat);
      maxBeat = Math.max(maxBeat, ev.beat);
      maxSec = Math.max(maxSec, timeSec);
      return {
        trackId: track.id,
        beat: ev.beat,
        timeSec,
        down: ev.down,
      };
    });

    const usedDrums = Array.from(drumSet).sort(
      (a, b) => (DRUM_BY_ID.get(a)?.laneOrder ?? 99) - (DRUM_BY_ID.get(b)?.laneOrder ?? 99)
    );

    return {
      track,
      notes: compiledNotes,
      sustain: compiledSustain,
      minMidi: compiledNotes.length > 0 ? minMidi : inst.minMidi,
      maxMidi: compiledNotes.length > 0 ? maxMidi : inst.maxMidi,
      usedDrums,
    };
  });

  const totalBeats = Math.max(beatsPerBar * 4, Math.ceil(maxBeat / beatsPerBar) * beatsPerBar);
  const totalBars = Math.max(1, Math.ceil(totalBeats / beatsPerBar));
  const totalSeconds = Math.max(maxSec, beatToSec(maxBeat));

  let minBpm = score.timing.bpm;
  let maxBpm = score.timing.bpm;
  if (score.timing.tempoMap && score.timing.tempoMap.length > 0) {
    minBpm = Math.min(...score.timing.tempoMap.flatMap((s) => [s.startBpm, s.endBpm]));
    maxBpm = Math.max(...score.timing.tempoMap.flatMap((s) => [s.startBpm, s.endBpm]));
  }

  return {
    beatsPerBar,
    totalBeats,
    totalBars,
    totalSeconds,
    bpmRange: [Math.round(minBpm), Math.round(maxBpm)],
    beatToSec,
    secToBeat,
    bpmAtBeat,
    sectionAtBeat,
    tracks: compiledTracks,
  };
}

// A time-binned view of score dynamics, not sampled PCM. Do not send note data to the library.
function dynamics(timeline: CompiledTimeline): number[] {
  const bins = new Float32Array(96);
  if (!timeline.totalSeconds) return [];
  const scale = bins.length / timeline.totalSeconds;
  for (const { notes } of timeline.tracks) {
    for (const note of notes) {
      const start = Math.floor(note.startSec * scale);
      const end = Math.min(bins.length, Math.ceil(note.endSec * scale));
      for (let i = start; i < end; i++) {
        bins[i] += note.velocity ** 2 * (i === start ? 1 : 0.32);
      }
    }
  }
  const peak = Math.max(...bins, 0.001);
  return Array.from(bins, v => Math.round(Math.sqrt(v / peak) * 100));
}

export function buildProjectSummary(score: Score, includeDynamics = false): ProjectSummary {
  const timeline = compileTimeline(score);
  const noteCount = score.tracks.reduce((sum, t) => sum + t.notes.length, 0);
  const instruments = Array.from(new Set(score.tracks.map((t) => t.instrument)));
  const nowIso = new Date().toISOString();

  return {
    ...(includeDynamics ? { dynamics: dynamics(timeline) } : {}),
    id: score.id,
    title: score.meta.title,
    subtitle: score.meta.subtitle,
    composer: score.meta.composer || 'Band Zero',
    genre: score.meta.genre,
    description: score.meta.description,
    bpm: score.timing.bpm,
    bpmRange: timeline.bpmRange[0] !== timeline.bpmRange[1] ? timeline.bpmRange : undefined,
    timeSignature: score.timing.timeSignature,
    keySignature: score.timing.keySignature,
    durationSec: timeline.totalSeconds,
    totalBeats: timeline.totalBeats,
    totalBars: timeline.totalBars,
    trackCount: score.tracks.length,
    noteCount,
    instruments,
    createdAt: score.meta.createdAt ?? nowIso,
    updatedAt: score.meta.updatedAt ?? nowIso,
  };
}
