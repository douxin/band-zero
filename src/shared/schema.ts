import { z } from 'zod';
import {
  DRUM_IDS,
  INSTRUMENT_BY_ID,
  INSTRUMENT_IDS,
  type DrumId,
  type InstrumentId,
} from './instruments';
import { isValidPitch, midiToNoteName, parsePitchToMidi } from './musicTheory';

export const ProjectIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'Project ID must be kebab-case (lowercase letters, digits, hyphens, max 64 chars)');

export const InstrumentIdSchema = z.enum(INSTRUMENT_IDS);
export const DrumIdSchema = z.enum(DRUM_IDS);
export const ArticulationSchema = z.enum(['normal', 'legato', 'staccato', 'accent',
  'tremolo', 'spiccato', 'pizzicato', 'marcato', 'glissando', 'portamento',
  'vibrato', 'tremolo-picking', 'roll', 'harmonics']);

export const MixSchema = z.object({
  volume: z.number().min(0).max(1).default(0.85),
  pan: z.number().min(-1).max(1).default(0),
  reverbSend: z.number().min(0).max(1).default(0.22),
});

export const NoteEventSchema = z.object({
  startBeat: z.number().min(0),
  durationBeats: z.number().positive(),
  pitch: z.union([z.string(), z.number().int().min(0).max(127)]).optional(),
  drum: DrumIdSchema.optional(),
  velocity: z.number().min(0.05).max(1).default(0.8),
  articulation: ArticulationSchema.optional(),
  targetPitch: z.union([z.string(), z.number()]).refine(isValidPitch).optional(),
  microOffsetSec: z.number().min(-0.15).max(0.15).optional(),
});

export const SustainEventSchema = z.object({
  beat: z.number().min(0),
  down: z.boolean(),
});

export const CURVES = ['expression', 'volume', 'pan', 'reverbSend', 'pitchBend', 'vibratoDepth', 'vibratoRate'] as const;
export type CurveKey = typeof CURVES[number];
export type CurvePoint = { beat: number; value: number };

function curve(min = 0, max = 1) {
  return z.array(z.object({ beat: z.number().min(0), value: z.number().min(min).max(max) }))
    .transform(points => points.sort((a, b) => a.beat - b.beat))
    .refine(points => points.every((p, i) => !i || p.beat > points[i - 1].beat), 'Duplicate automation beat')
    .optional();
}

export const TrackControlsSchema = z.object({
  expression: curve(), volume: curve(), pan: curve(-1), reverbSend: curve(),
  pitchBend: curve(-12, 12), vibratoDepth: curve(0, 100), vibratoRate: curve(1, 12),
  sustain: z.array(SustainEventSchema).optional(),
});

export const TrackSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Track ID may only contain letters, digits, hyphens, and underscores'),
  instrument: InstrumentIdSchema,
  name: z.string().min(1).max(80),
  mix: MixSchema.optional(),
  notes: z.array(NoteEventSchema),
  controls: TrackControlsSchema.optional(),
});

export const TempoSegmentSchema = z
  .object({
    startBeat: z.number().min(0),
    endBeat: z.number().positive(),
    startBpm: z.number().min(20).max(320),
    endBpm: z.number().min(20).max(320),
    curve: z.enum(['step', 'linear']).default('step'),
  })
  .refine((seg) => seg.endBeat > seg.startBeat, {
    message: 'tempoMap segment endBeat must be greater than startBeat',
  });

export const TimeSignatureSchema = z.object({
  numerator: z.number().int().min(1).max(16).default(4),
  denominator: z
    .number()
    .int()
    .refine((d) => d === 2 || d === 4 || d === 8 || d === 16, {
      message: 'timeSignature.denominator must be 2, 4, 8, or 16',
    })
    .default(4),
});

export const TimingSchema = z.object({
  bpm: z.number().min(20).max(320).default(120),
  timeSignature: TimeSignatureSchema.default({ numerator: 4, denominator: 4 }),
  keySignature: z.string().min(1).max(40).default('C major'),
  tempoMap: z.array(TempoSegmentSchema).optional(),
});

export const SectionSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().min(1).max(80),
    startBeat: z.number().min(0),
    endBeat: z.number().positive(),
    color: z.string().optional(),
  })
  .refine((s) => s.endBeat > s.startBeat, {
    message: 'section endBeat must be greater than startBeat',
  });

export const ScoreMetaSchema = z.object({
  title: z.string().min(1).max(120),
  subtitle: z.string().max(200).optional(),
  composer: z.string().max(80).default('Band Zero'),
  genre: z.string().max(60).optional(),
  description: z.string().max(600).optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const ScoreSchema = z
  .object({
    schemaVersion: z.literal(2).default(2),
    id: ProjectIdSchema,
    meta: ScoreMetaSchema,
    timing: TimingSchema,
    sections: z.array(SectionSchema).optional(),
    tracks: z.array(TrackSchema),
  })
  .superRefine((score, ctx) => {
    const seenTrackIds = new Set<string>();
    score.tracks.forEach((track, tIdx) => {
      if (seenTrackIds.has(track.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tracks', tIdx, 'id'],
          message: `Duplicate track id "${track.id}"`,
        });
      }
      seenTrackIds.add(track.id);

      const instSpec = INSTRUMENT_BY_ID.get(track.instrument);
      if (!instSpec) return;

      track.notes.forEach((note, nIdx) => {
        const slide = note.articulation === 'glissando' || note.articulation === 'portamento';
        if (slide !== (note.targetPitch !== undefined) || (slide && instSpec.isPercussion)) {
          ctx.addIssue({ code: 'custom', path: ['tracks', tIdx, 'notes', nIdx, 'targetPitch'],
            message: 'Only pitched glissando and portamento require targetPitch.' });
        }
        if (instSpec.isPercussion && ['harmonics','vibrato','pizzicato','spiccato'].includes(note.articulation ?? '')) {
          ctx.addIssue({ code: 'custom', path: ['tracks', tIdx, 'notes', nIdx], message: 'Technique requires a pitched instrument.' });
        }
        if (instSpec.isPercussion) {
          if (!note.drum || !instSpec.drumIds?.includes(note.drum)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['tracks', tIdx, 'notes', nIdx, 'drum'],
              message: `Percussion track "${track.id}" note #${nIdx} must specify "drum" from: ${instSpec.drumIds?.join(', ')}`,
            });
          }
          if (note.pitch !== undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['tracks', tIdx, 'notes', nIdx, 'pitch'],
              message: `Percussion track "${track.id}" note #${nIdx} must not specify "pitch"`,
            });
          }
        } else {
          if (note.pitch === undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['tracks', tIdx, 'notes', nIdx, 'pitch'],
              message: `Melodic track "${track.id}" note #${nIdx} must specify "pitch"`,
            });
          } else if (!isValidPitch(note.pitch)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['tracks', tIdx, 'notes', nIdx, 'pitch'],
              message: `Invalid pitch "${String(note.pitch)}" in track "${track.id}" note #${nIdx}`,
            });
          }
          if (note.drum !== undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['tracks', tIdx, 'notes', nIdx, 'drum'],
              message: `Melodic track "${track.id}" note #${nIdx} must not specify "drum"`,
            });
          }
        }
      });
    });

    if (score.timing.tempoMap && score.timing.tempoMap.length > 1) {
      const sorted = [...score.timing.tempoMap].sort((a, b) => a.startBeat - b.startBeat);
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].startBeat < sorted[i - 1].endBeat - 1e-6) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['timing', 'tempoMap'],
            message: `Overlapping tempoMap segments around beat ${sorted[i].startBeat}`,
          });
          break;
        }
      }
    }
  });

export type MixSettings = z.infer<typeof MixSchema>;
export type NoteEvent = z.infer<typeof NoteEventSchema>;
export type SustainEvent = z.infer<typeof SustainEventSchema>;
export type Track = z.infer<typeof TrackSchema>;
export type TempoSegment = z.infer<typeof TempoSegmentSchema>;
export type TimeSignature = z.infer<typeof TimeSignatureSchema>;
export type Section = z.infer<typeof SectionSchema>;
export type ScoreMeta = z.infer<typeof ScoreMetaSchema>;
export type Score = z.infer<typeof ScoreSchema>;

export interface ValidationIssue {
  severity: 'error' | 'warning';
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  score?: Score;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

export interface ProjectSummary {
  dynamics?: number[];
  coverVersion?: string;
  id: string;
  title: string;
  subtitle?: string;
  composer: string;
  genre?: string;
  description?: string;
  bpm: number;
  bpmRange?: [number, number];
  timeSignature: TimeSignature;
  keySignature: string;
  durationSec: number;
  totalBeats: number;
  totalBars: number;
  trackCount: number;
  noteCount: number;
  instruments: InstrumentId[];
  createdAt: string;
  updatedAt: string;
}

export function normalizeScore(input: Score): Score {
  const nowIso = new Date().toISOString();
  const normalizedTracks: Track[] = input.tracks.map((track) => {
    const inst = INSTRUMENT_BY_ID.get(track.instrument)!;
    const mix: MixSettings = {
      volume: track.mix?.volume ?? inst.defaultMix.volume,
      pan: track.mix?.pan ?? inst.defaultMix.pan,
      reverbSend: track.mix?.reverbSend ?? inst.defaultMix.reverbSend,
    };

    const sortedNotes = [...track.notes]
      .map((note) => {
        if (inst.isPercussion) {
          return {
            startBeat: roundBeat(note.startBeat),
            durationBeats: roundBeat(note.durationBeats),
            drum: note.drum as DrumId,
            velocity: roundVel(note.velocity),
            ...(note.articulation ? { articulation: note.articulation } : {}),
            ...(note.microOffsetSec !== undefined ? { microOffsetSec: roundSec(note.microOffsetSec) } : {}),
          };
        }
        const midi = parsePitchToMidi(note.pitch!);
        return {
          ...(note.targetPitch !== undefined && { targetPitch: midiToNoteName(parsePitchToMidi(note.targetPitch)) }),
          startBeat: roundBeat(note.startBeat),
          durationBeats: roundBeat(note.durationBeats),
          pitch: midiToNoteName(midi),
          velocity: roundVel(note.velocity),
          ...(note.articulation ? { articulation: note.articulation } : {}),
          ...(note.microOffsetSec !== undefined ? { microOffsetSec: roundSec(note.microOffsetSec) } : {}),
        };
      })
      .sort((a, b) => a.startBeat - b.startBeat);

    const sortedSustain = track.controls?.sustain
      ? [...track.controls.sustain]
          .map((s) => ({ beat: roundBeat(s.beat), down: s.down }))
          .sort((a, b) => a.beat - b.beat)
      : undefined;

    return {
      id: track.id,
      instrument: track.instrument,
      name: track.name,
      mix,
      notes: sortedNotes,
      ...(track.controls && { controls: { ...track.controls, ...(sortedSustain && { sustain: sortedSustain }) } }),
    };
  });

  const sortedTempoMap = input.timing.tempoMap
    ? [...input.timing.tempoMap].sort((a, b) => a.startBeat - b.startBeat)
    : undefined;

  const sortedSections = input.sections
    ? [...input.sections].sort((a, b) => a.startBeat - b.startBeat)
    : undefined;

  return {
    schemaVersion: 2,
    id: input.id,
    meta: {
      title: input.meta.title,
      ...(input.meta.subtitle ? { subtitle: input.meta.subtitle } : {}),
      composer: input.meta.composer || 'Band Zero',
      ...(input.meta.genre ? { genre: input.meta.genre } : {}),
      ...(input.meta.description ? { description: input.meta.description } : {}),
      createdAt: input.meta.createdAt ?? nowIso,
      updatedAt: input.meta.updatedAt ?? nowIso,
    },
    timing: {
      bpm: input.timing.bpm,
      timeSignature: input.timing.timeSignature,
      keySignature: input.timing.keySignature,
      ...(sortedTempoMap && sortedTempoMap.length > 0 ? { tempoMap: sortedTempoMap } : {}),
    },
    ...(sortedSections && sortedSections.length > 0 ? { sections: sortedSections } : {}),
    tracks: normalizedTracks,
  };
}

export function validateScoreDetailed(raw: unknown): ValidationResult {
  const parsed = ScoreSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: ValidationIssue[] = parsed.error.issues.map((issue) => ({
      severity: 'error',
      path: issue.path.join('.') || 'root',
      message: issue.message,
    }));
    return { valid: false, errors, warnings: [] };
  }

  const normalized = normalizeScore(parsed.data);
  const warnings: ValidationIssue[] = [];

  if (normalized.tracks.length === 0) {
    warnings.push({
      severity: 'warning',
      path: 'tracks',
      message: 'Score currently has no instrument tracks.',
    });
  }

  const trackEndBeats: Array<{ id: string; endBeat: number }> = [];

  for (const track of normalized.tracks) {
    const inst = INSTRUMENT_BY_ID.get(track.instrument)!;
    if (track.notes.length === 0) {
      warnings.push({
        severity: 'warning',
        path: `tracks.${track.id}.notes`,
        message: `Track "${track.name}" (${track.id}) has 0 notes.`,
      });
      continue;
    }

    let maxEnd = 0;
    let outOfRangeCount = 0;
    let dupCount = 0;
    const seenExact = new Set<string>();

    for (const note of track.notes) {
      maxEnd = Math.max(maxEnd, note.startBeat + note.durationBeats);
      if (!inst.isPercussion && note.pitch !== undefined) {
        const midi = parsePitchToMidi(note.pitch);
        const target = note.targetPitch === undefined ? midi : parsePitchToMidi(note.targetPitch);
        if (Math.min(midi, target) < inst.minMidi || Math.max(midi, target) > inst.maxMidi) {
          outOfRangeCount++;
        }
        const key = `${note.startBeat.toFixed(4)}:${midi}`;
        if (seenExact.has(key)) dupCount++;
        seenExact.add(key);
      } else if (inst.isPercussion && note.drum) {
        const key = `${note.startBeat.toFixed(4)}:${note.drum}`;
        if (seenExact.has(key)) dupCount++;
        seenExact.add(key);
      }
    }

    trackEndBeats.push({ id: track.id, endBeat: maxEnd });

    if (outOfRangeCount > 0) {
      warnings.push({
        severity: 'warning',
        path: `tracks.${track.id}.notes`,
        message: `Track "${track.name}" has ${outOfRangeCount} note(s) outside recommended ${inst.name} range (${inst.rangeLabel}).`,
      });
    }

    if (dupCount > 0) {
      warnings.push({
        severity: 'warning',
        path: `tracks.${track.id}.notes`,
        message: `Track "${track.name}" has ${dupCount} duplicate simultaneous identical note(s).`,
      });
    }

    if (!inst.supportsSustain && track.controls?.sustain && track.controls.sustain.length > 0) {
      warnings.push({
        severity: 'warning',
        path: `tracks.${track.id}.controls.sustain`,
        message: `Instrument "${inst.id}" does not typically use sustain pedal controls.`,
      });
    }
  }

  if (trackEndBeats.length > 1) {
    const longest = Math.max(...trackEndBeats.map((t) => t.endBeat));
    for (const t of trackEndBeats) {
      if (longest >= 32 && t.endBeat < longest * 0.15) {
        warnings.push({
          severity: 'warning',
          path: `tracks.${t.id}`,
          message: `Track "${t.id}" ends at beat ${t.endBeat.toFixed(1)}, much shorter than overall piece length (${longest.toFixed(1)} beats).`,
        });
      }
    }
  }

  return { valid: true, score: normalized, errors: [], warnings };
}

function roundBeat(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function roundVel(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function roundSec(v: number): number {
  return Math.round(v * 10000) / 10000;
}
