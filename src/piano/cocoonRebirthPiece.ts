import type { DemoNoteEvent, DemoPedalEvent, DemoPiece } from './demoPieces';

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

function n(name: string): number {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Invalid note: ${name}`);
  return (Number(m[2]) + 1) * 12 + NOTE_SEMITONES[m[1]];
}

interface TempoSegment {
  startBeat: number;
  endBeat: number;
  startBpm: number;
  endBpm: number;
}

/**
 * Original Film & Drama Solo Piano Score:
 *   《破茧 · 破晓之时》 (Cocoon & First Light)
 *
 * Scored specifically for a dramatic screen scene where the protagonist endures deep adversity
 * and rises to shatter the cocoon into rebirth:
 *   Cue I.   尘埃与伤痕 (In the Dark Cocoon) — Fragile C# minor solitude & hollow shadows
 *   Cue II.  心跳与微光 (First Heartbeat) — Stubborn heartbeat pulse & tender Rebirth Leitmotif
 *   Cue III. 裂纹蔓延 (Cracks of Light) — Surging cinematic ostinato & struggle against doubt
 *   Cue IV.  破茧前夜 (Breaking the Shell) — Unstoppable scale-climbing buildup & breathless suspended silence
 *   Cue V.   破茧 · 重生 (Rebirth — First Light) — Radiant E Major cathartic eruption across 6 octaves
 *   Cue VI.  新生 · 晨光 (First Morning) — Serene tear-stained sunlit dawn with graceful ritardando
 */
export function buildCocoonRebirthPiece(): DemoPiece {
  const notes: DemoNoteEvent[] = [];
  const sustain: DemoPedalEvent[] = [];

  // Expressive cinematic tempo arc tailored to dramatic visual pacing
  const tempoMap: TempoSegment[] = [
    { startBeat: 0, endBeat: 32, startBpm: 56, endBpm: 60 }, // I. Solitude in the dark
    { startBeat: 32, endBeat: 64, startBpm: 66, endBpm: 72 }, // II. Heartbeat awakens
    { startBeat: 64, endBeat: 128, startBpm: 76, endBpm: 84 }, // III. Cracks of light & struggle
    { startBeat: 128, endBeat: 172, startBpm: 86, endBpm: 96 }, // IV. Unstoppable rising cocoon break!
    { startBeat: 172, endBeat: 176, startBpm: 70, endBpm: 54 }, // Breathless cinematic suspension before burst!
    { startBeat: 176, endBeat: 240, startBpm: 74, endBpm: 78 }, // V. Radiant E-Major Rebirth Climax!
    { startBeat: 240, endBeat: 272, startBpm: 62, endBpm: 44 }, // VI. Peaceful sunlit morning (rit.)
  ];

  const STEP = 0.125;
  const MAX_BEAT = 280;
  const timeTable = new Float64Array(Math.ceil(MAX_BEAT / STEP) + 2);
  for (let i = 1; i < timeTable.length; i++) {
    const bMid = (i - 0.5) * STEP;
    let bpm = 60;
    for (const seg of tempoMap) {
      if (bMid >= seg.startBeat && bMid <= seg.endBeat) {
        const t = (bMid - seg.startBeat) / Math.max(1e-6, seg.endBeat - seg.startBeat);
        bpm = seg.startBpm + (seg.endBpm - seg.startBpm) * t;
        break;
      }
      if (bMid > seg.endBeat) bpm = seg.endBpm;
    }
    timeTable[i] = timeTable[i - 1] + STEP * (60 / bpm);
  }

  const beatToSec = (beat: number): number => {
    const clamped = Math.max(0, Math.min(MAX_BEAT, beat));
    const exactIdx = clamped / STEP;
    const i0 = Math.floor(exactIdx);
    const frac = exactIdx - i0;
    const t0 = timeTable[i0] ?? 0;
    const t1 = timeTable[i0 + 1] ?? t0;
    return t0 + (t1 - t0) * frac;
  };

  let seed = 88421;
  const jitter = (amount: number): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return ((seed / 4294967296) * 2 - 1) * amount;
  };

  const addNote = (
    beat: number,
    pitch: string | number,
    durBeats: number,
    vel: number,
    microOffsetSec = 0
  ) => {
    const midi = typeof pitch === 'string' ? n(pitch) : pitch;
    if (midi < 21 || midi > 108) return;
    const startSec = Math.max(0, beatToSec(beat) + microOffsetSec + jitter(0.006));
    const endSec = beatToSec(beat + durBeats);
    const durSec = Math.max(0.08, endSec - startSec);
    notes.push({
      time: startSec,
      midi,
      duration: durSec,
      velocity: Math.max(0.22, Math.min(0.97, vel + jitter(0.022))),
    });
  };

  const pedalSpan = (startBeat: number, durBeats: number) => {
    const tStart = beatToSec(startBeat);
    const tEnd = beatToSec(startBeat + durBeats);
    if (tStart > 0.06) {
      sustain.push({ time: Math.max(0, tStart - 0.042), down: false });
    }
    sustain.push({ time: tStart + 0.02, down: true });
    sustain.push({ time: Math.max(tStart + 0.08, tEnd - 0.045), down: false });
  };

  const playSweep = (
    beat: number,
    pitches: string[],
    stepBeats: number,
    holdBeats: number,
    startVel: number,
    endVel: number
  ) => {
    const count = pitches.length;
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0;
      const v = startVel + (endVel - startVel) * t;
      addNote(beat + i * stepBeats, pitches[i], Math.max(0.4, holdBeats - i * stepBeats * 0.45), v);
    }
  };

  // Poignant C# Minor / Radiant E Major film-score voicing library
  const CHORDS: Record<string, string[]> = {
    'C#m': ['C#2', 'G#2', 'C#3', 'E3', 'G#3', 'C#4'],
    'C#m/B': ['B1', 'G#2', 'C#3', 'E3', 'G#3', 'C#4'],
    'C#m7': ['C#2', 'G#2', 'B2', 'E3', 'G#3', 'C#4'],
    'C#m7/B': ['B1', 'G#2', 'C#3', 'E3', 'G#3', 'B3'],
    'C#m/E': ['E2', 'C#3', 'G#3', 'C#4', 'E4', 'G#4'],
    A: ['A1', 'E2', 'A2', 'C#3', 'E3', 'A3'],
    Amaj7: ['A1', 'E2', 'A2', 'C#3', 'G#3', 'B3'],
    Amaj9: ['A1', 'E2', 'B2', 'C#3', 'G#3', 'B3'],
    Am6: ['A1', 'E2', 'A2', 'C3', 'F#3', 'A3'],
    E: ['E2', 'B2', 'E3', 'G#3', 'B3', 'E4'],
    E_deep: ['E1', 'B1', 'E2', 'B2', 'G#3', 'B3'],
    Emaj9: ['E1', 'B1', 'E2', 'F#2', 'G#3', 'B3', 'D#4'],
    'E/G#': ['G#1', 'E2', 'B2', 'E3', 'G#3', 'B3'],
    B: ['B1', 'F#2', 'B2', 'D#3', 'F#3', 'B3'],
    'B/D#': ['D#2', 'B2', 'F#3', 'B3', 'D#4', 'F#4'],
    B7sus4: ['B1', 'F#2', 'A2', 'E3', 'F#3', 'B3'],
    B7: ['B1', 'F#2', 'A2', 'D#3', 'F#3', 'B3'],
    'F#m7': ['F#1', 'C#2', 'F#2', 'A2', 'E3', 'A3'],
    'G#m7': ['G#1', 'D#2', 'G#2', 'B2', 'F#3', 'B3'],
    'G#7sus4': ['G#1', 'D#2', 'G#2', 'C#3', 'F#3', 'G#3'],
    'G#7': ['G#1', 'D#2', 'G#2', 'C3', 'F#3', 'G#3'],
    'D#m7b5': ['D#2', 'A2', 'C#3', 'F#3', 'A3', 'C#4'],
  };

  type LHStyle = 'fragile' | 'heartbeat' | 'surge' | 'climb' | 'rebirth' | 'dawn';

  const playLH = (
    beat: number,
    chord: string,
    durBeats: number,
    style: LHStyle,
    baseVel = 0.54
  ) => {
    const v = CHORDS[chord];
    if (!v) return;
    pedalSpan(beat, durBeats);

    if (style === 'fragile') {
      // Sparse hollow emotional stillness — camera slowly moving in darkness
      addNote(beat, v[0], durBeats, baseVel * 0.88);
      addNote(beat + 0.05, v[1], durBeats - 0.05, baseVel * 0.76);
      if (durBeats >= 4) {
        addNote(beat + 1.5, v[2], durBeats - 1.5, baseVel * 0.70);
        addNote(beat + 2.5, v[3], durBeats - 2.5, baseVel * 0.66);
      }
      return;
    }

    if (style === 'dawn') {
      v.slice(0, 5).forEach((p, idx) => {
        addNote(beat + idx * 0.5, p, Math.max(1.0, durBeats - idx * 0.5), baseVel * (0.88 - idx * 0.06));
      });
      return;
    }

    if (durBeats <= 2) {
      if (style === 'climb' || style === 'rebirth') {
        const sub = n(v[0]) - 12 >= 21 ? n(v[0]) - 12 : n(v[0]);
        addNote(beat, sub, 1.9, baseVel + 0.14);
        addNote(beat, v[0], 1.9, baseVel + 0.10);
        addNote(beat + 0.5, v[1], 1.2, baseVel * 0.88);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.96);
        addNote(beat + 1.0, v[3], 0.95, baseVel * 0.92);
        addNote(beat + 1.5, v[4], 0.48, baseVel * 0.86);
      } else {
        addNote(beat, v[0], 1.9, baseVel + 0.04);
        addNote(beat + 0.5, v[1], 1.3, baseVel * 0.82);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.88);
        addNote(beat + 1.5, v[3], 0.48, baseVel * 0.80);
      }
      return;
    }

    // 4-beat full-bar cinematic accompaniments
    if (style === 'heartbeat') {
      // Quiet, determined double-throb heartbeat pulse (Max Richter / Hans Zimmer intimacy)
      addNote(beat + 0.0, v[0], 3.8, baseVel + 0.04);
      addNote(beat + 0.5, v[2], 0.45, baseVel * 0.72);
      addNote(beat + 1.0, v[1], 1.6, baseVel * 0.80);
      addNote(beat + 1.5, v[3], 0.45, baseVel * 0.76);
      addNote(beat + 2.0, v[2], 1.4, baseVel * 0.82);
      addNote(beat + 2.5, v[3], 0.45, baseVel * 0.74);
      addNote(beat + 3.0, v[4], 0.9, baseVel * 0.80);
      addNote(beat + 3.5, v[2], 0.45, baseVel * 0.72);
    } else if (style === 'surge') {
      // Flowing cinematic 8th-note momentum — protagonist rising through pain
      addNote(beat + 0.0, v[0], 3.8, baseVel + 0.08);
      addNote(beat + 0.5, v[1], 1.6, baseVel * 0.84);
      addNote(beat + 1.0, v[2], 1.4, baseVel * 0.90);
      addNote(beat + 1.5, v[3], 1.2, baseVel * 0.86);
      addNote(beat + 2.0, v[4], 1.4, baseVel * 0.92);
      addNote(beat + 2.0, v[0], 1.8, baseVel * 0.84);
      addNote(beat + 2.5, v[3], 1.0, baseVel * 0.84);
      addNote(beat + 3.0, v[4], 0.95, baseVel * 0.90);
      addNote(beat + 3.5, v[5], 0.48, baseVel * 0.86);
    } else if (style === 'climb') {
      // Relentless pounding heartbeat octaves pushing upward to shatter the shell!
      const sub = n(v[0]) - 12 >= 21 ? n(v[0]) - 12 : n(v[0]);
      for (let i = 0; i < 8; i++) {
        const strong = i % 2 === 0;
        if (strong) {
          addNote(beat + i * 0.5, sub, 0.48, baseVel + 0.14);
          addNote(beat + i * 0.5, v[0], 0.48, baseVel + 0.10);
        } else {
          addNote(beat + i * 0.5, v[1], 0.44, baseVel * 0.86);
          addNote(beat + i * 0.5, v[2], 0.44, baseVel * 0.90);
        }
      }
    } else {
      // REBIRTH: Sweeping luminous concert grand orchestral catharsis!
      const sub = n(v[0]) - 12 >= 21 ? n(v[0]) - 12 : n(v[0]);
      addNote(beat + 0.0, sub, 3.8, baseVel + 0.16);
      addNote(beat + 0.0, v[0], 3.8, baseVel + 0.12);
      addNote(beat + 0.5, v[1], 2.5, baseVel * 0.88);
      addNote(beat + 1.0, v[2], 2.0, baseVel * 0.94);
      addNote(beat + 1.5, v[3], 1.8, baseVel * 0.90);
      addNote(beat + 2.0, v[4], 1.8, baseVel * 0.96);
      addNote(beat + 2.0, v[0], 1.8, baseVel * 0.88);
      addNote(beat + 2.5, v[5], 1.4, baseVel * 0.92);
      addNote(beat + 3.0, v[3], 0.95, baseVel * 0.94);
      addNote(beat + 3.0, v[4], 0.95, baseVel * 0.90);
      addNote(beat + 3.5, v[2], 0.48, baseVel * 0.84);
    }
  };

  type MelNote = [off: number, pitch: string, dur: number, vel?: number, inner?: string];
  const playRH = (
    baseBeat: number,
    items: MelNote[],
    defaultVel: number,
    octaveUp = false,
    octaveDown = false
  ) => {
    for (const [off, pitch, dur, v, inner] of items) {
      const vel = v ?? defaultVel;
      addNote(baseBeat + off, pitch, dur, vel);
      if (inner) {
        addNote(baseBeat + off, inner, dur * 0.94, vel * 0.76, 0.008);
      }
      if (octaveDown) {
        const lo = n(pitch) - 12;
        if (lo >= 45) addNote(baseBeat + off, lo, dur * 0.94, vel * 0.80, 0.006);
      }
      if (octaveUp) {
        const hi = n(pitch) + 12;
        if (hi <= 104) addNote(baseBeat + off, hi, dur * 0.94, vel * 0.86, 0.006);
      }
    }
  };

  // ============================================================================
  // CUE I: 尘埃与伤痕 (In the Dark Cocoon — Bars 1–8, Beats 0..32)
  // Lonely aching raindrops in C# minor; vulnerability before the turn
  // ============================================================================
  let c = 0;
  playLH(c + 0, 'C#m', 4, 'fragile', 0.40);
  playLH(c + 4, 'C#m/B', 4, 'fragile', 0.38);
  playLH(c + 8, 'Amaj7', 4, 'fragile', 0.42);
  playLH(c + 12, 'G#7sus4', 2, 'fragile', 0.40);
  playLH(c + 14, 'G#7', 2, 'fragile', 0.42);
  playLH(c + 16, 'C#m', 4, 'fragile', 0.42);
  playLH(c + 20, 'Amaj7', 4, 'fragile', 0.44);
  playLH(c + 24, 'F#m7', 4, 'fragile', 0.44);
  playLH(c + 28, 'G#7sus4', 2, 'fragile', 0.44);
  playLH(c + 30, 'G#7', 2, 'fragile', 0.46);

  playRH(
    c,
    [
      // Sparse crystalline tear-like notes hanging in silence
      [1.0, 'G#4', 2.2, 0.46],
      [3.5, 'F#4', 0.5, 0.42],
      [4.0, 'E4', 2.5, 0.46],
      [7.0, 'D#4', 1.0, 0.42],
      [8.0, 'C#4', 2.5, 0.48],
      [10.5, 'E4', 1.5, 0.46],
      [12.0, 'D#4', 2.0, 0.48],
      [14.0, 'C4', 1.8, 0.46], // B#4 enharmonic leading tone tension

      // A faint, trembling upward glance
      [16.0, 'G#4', 1.5, 0.52],
      [17.5, 'A4', 0.5, 0.50],
      [18.0, 'B4', 1.5, 0.54],
      [19.5, 'G#4', 0.5, 0.48],
      [20.0, 'C#5', 2.0, 0.56, 'E4'],
      [22.0, 'B4', 1.5, 0.52],
      [24.0, 'A4', 1.5, 0.54, 'C#4'],
      [25.5, 'B4', 0.5, 0.52],
      [26.0, 'C#5', 1.5, 0.56],
      [27.5, 'A4', 0.5, 0.50],
      [28.0, 'G#4', 2.0, 0.54, 'C#4'],
      [30.0, 'G#4', 1.8, 0.52, 'C4'],
    ],
    0.50
  );
  c += 32;

  // ============================================================================
  // CUE II: 心跳与微光 (First Heartbeat — Bars 9–16, Beats 32..64)
  // Quiet stubborn heartbeat begins; Rebirth Leitmotif rises through the cracks
  // ============================================================================
  playLH(c + 0, 'C#m', 4, 'heartbeat', 0.52);
  playLH(c + 4, 'Amaj7', 4, 'heartbeat', 0.52);
  playLH(c + 8, 'F#m7', 4, 'heartbeat', 0.54);
  playLH(c + 12, 'G#7sus4', 2, 'heartbeat', 0.54);
  playLH(c + 14, 'G#7', 2, 'heartbeat', 0.56);
  playLH(c + 16, 'C#m', 4, 'heartbeat', 0.56);
  playLH(c + 20, 'A', 4, 'heartbeat', 0.58);
  playLH(c + 24, 'F#m7', 2, 'heartbeat', 0.58);
  playLH(c + 26, 'B', 2, 'heartbeat', 0.60);
  playLH(c + 28, 'E', 4, 'heartbeat', 0.60);

  playRH(
    c,
    [
      // Rebirth Leitmotif — Phrase A (intimate, yearning, refusing to surrender)
      [0.0, 'G#4', 1.5, 0.66, 'E4'],
      [1.5, 'A4', 0.5, 0.64],
      [2.0, 'B4', 1.0, 0.68],
      [3.0, 'E5', 1.0, 0.74, 'G#4'],
      [4.0, 'D#5', 1.0, 0.72, 'A4'],
      [5.0, 'C#5', 1.0, 0.70],
      [6.0, 'B4', 2.0, 0.68, 'E4'],
      [8.0, 'A4', 1.5, 0.68, 'C#4'],
      [9.5, 'B4', 0.5, 0.66],
      [10.0, 'C#5', 1.0, 0.72, 'F#4'],
      [11.0, 'E5', 1.0, 0.76, 'A4'],
      [12.0, 'D#5', 2.0, 0.74, 'G#4'],
      [14.0, 'C#5', 1.0, 0.72],
      [15.0, 'C5', 1.0, 0.74, 'F#4'],

      // Phrase B — First shaft of radiant E Major light!
      [16.0, 'G#4', 1.5, 0.70, 'E4'],
      [17.5, 'A4', 0.5, 0.68],
      [18.0, 'B4', 1.0, 0.74],
      [19.0, 'E5', 1.0, 0.78, 'G#4'],
      [20.0, 'F#5', 1.5, 0.80, 'A4'],
      [21.5, 'E5', 0.5, 0.74],
      [22.0, 'C#5', 2.0, 0.74, 'A4'],
      [24.0, 'D#5', 1.5, 0.76, 'A4'],
      [25.5, 'E5', 0.5, 0.76],
      [26.0, 'F#5', 1.0, 0.80, 'B4'],
      [27.0, 'D#5', 1.0, 0.76],
      [28.0, 'E5', 3.5, 0.80, 'G#4'],
    ],
    0.72
  );
  c += 32;

  // ============================================================================
  // CUE III: 裂纹蔓延 (Cracks of Light — Bars 17–32, Beats 64..128)
  // Part A: Driving momentum as the protagonist stands up; Leitmotif soars higher
  // Part B: Final dark trial (F#m -> D#m7b5 -> G#7) where adversity pushes back hard!
  // ============================================================================
  // III-A (beats 64..96)
  playLH(c + 0, 'C#m', 4, 'surge', 0.64);
  playLH(c + 4, 'A', 4, 'surge', 0.64);
  playLH(c + 8, 'E', 4, 'surge', 0.66);
  playLH(c + 12, 'B/D#', 4, 'surge', 0.66);
  playLH(c + 16, 'C#m', 4, 'surge', 0.68);
  playLH(c + 20, 'A', 4, 'surge', 0.68);
  playLH(c + 24, 'F#m7', 2, 'surge', 0.70);
  playLH(c + 26, 'B', 2, 'surge', 0.72);
  playLH(c + 28, 'E', 4, 'surge', 0.70);

  playRH(
    c,
    [
      [0.0, 'G#5', 1.5, 0.80, 'C#5'],
      [1.5, 'A5', 0.5, 0.78],
      [2.0, 'B5', 1.0, 0.84, 'E5'],
      [3.0, 'E6', 1.0, 0.88, 'G#5'],
      [4.0, 'D#6', 1.0, 0.84, 'A5'],
      [5.0, 'C#6', 1.0, 0.82],
      [6.0, 'B5', 2.0, 0.80, 'E5'],
      [8.0, 'G#5', 1.5, 0.80, 'B4'],
      [9.5, 'A5', 0.5, 0.78],
      [10.0, 'B5', 1.0, 0.84, 'E5'],
      [11.0, 'E6', 1.0, 0.86, 'G#5'],
      [12.0, 'D#6', 2.0, 0.84, 'F#5'],
      [14.0, 'B5', 2.0, 0.80, 'F#5'],

      [16.0, 'G#5', 1.5, 0.82, 'C#5'],
      [17.5, 'A5', 0.5, 0.80],
      [18.0, 'B5', 1.0, 0.86, 'E5'],
      [19.0, 'E6', 1.0, 0.90, 'G#5'],
      [20.0, 'F#6', 1.5, 0.90, 'A5'],
      [21.5, 'E6', 0.5, 0.84],
      [22.0, 'C#6', 2.0, 0.84, 'A5'],
      [24.0, 'D#6', 1.5, 0.86, 'A5'],
      [25.5, 'E6', 0.5, 0.84],
      [26.0, 'F#6', 1.0, 0.88, 'B5'],
      [27.0, 'D#6', 1.0, 0.84],
      [28.0, 'E6', 2.5, 0.86, 'G#5'],
    ],
    0.82
  );
  playSweep(c + 30.0, ['E4', 'G#4', 'B4', 'E5', 'G#5', 'B5', 'E6'], 0.25, 1.8, 0.64, 0.82);
  c += 32;

  // III-B: Adversity's final grip — intense minor shadow before the unstoppable climb (beats 96..128)
  playLH(c + 0, 'F#m7', 4, 'surge', 0.70);
  playLH(c + 4, 'C#m/E', 4, 'surge', 0.70);
  playLH(c + 8, 'D#m7b5', 4, 'surge', 0.74);
  playLH(c + 12, 'G#7', 4, 'surge', 0.76);
  playLH(c + 16, 'F#m7', 4, 'surge', 0.74);
  playLH(c + 20, 'C#m', 4, 'surge', 0.74);
  playLH(c + 24, 'D#m7b5', 4, 'surge', 0.78);
  playLH(c + 28, 'G#7sus4', 2, 'surge', 0.78);
  playLH(c + 30, 'G#7', 2, 'surge', 0.82);

  playRH(
    c,
    [
      [0.0, 'A5', 1.5, 0.82, 'C#5'],
      [1.5, 'G#5', 0.5, 0.78],
      [2.0, 'F#5', 1.0, 0.80, 'A4'],
      [3.0, 'C#5', 1.0, 0.76],
      [4.0, 'G#5', 1.5, 0.82, 'E5'],
      [5.5, 'F#5', 0.5, 0.78],
      [6.0, 'E5', 2.0, 0.78, 'C#5'],
      [8.0, 'F#5', 1.5, 0.84, 'A4'],
      [9.5, 'E5', 0.5, 0.80],
      [10.0, 'D#5', 1.0, 0.82, 'A4'],
      [11.0, 'C#5', 1.0, 0.78],
      [12.0, 'D#5', 2.0, 0.84, 'G#4'],
      [14.0, 'C5', 2.0, 0.84, 'F#4'],

      [16.0, 'C#6', 1.5, 0.86, 'F#5'],
      [17.5, 'B5', 0.5, 0.82],
      [18.0, 'A5', 1.0, 0.84, 'C#5'],
      [19.0, 'F#5', 1.0, 0.80],
      [20.0, 'G#5', 1.5, 0.86, 'C#5'],
      [21.5, 'A5', 0.5, 0.84],
      [22.0, 'B5', 1.0, 0.88, 'E5'],
      [23.0, 'G#5', 1.0, 0.84],
      [24.0, 'A5', 1.5, 0.88, 'D#5'],
      [25.5, 'G#5', 0.5, 0.84],
      [26.0, 'F#5', 1.0, 0.86, 'C#5'],
      [27.0, 'D#5', 1.0, 0.84],
      [28.0, 'G#5', 2.0, 0.88, 'C#5'],
      [30.0, 'G#5', 2.0, 0.90, 'C5'],
    ],
    0.84,
    false,
    true
  );
  c += 32;

  // ============================================================================
  // CUE IV: 破茧前夜 (Breaking the Shell — Bars 33–44, Beats 128..176)
  // THE FILM-SCORE TRANSFORMATION ENGINE:
  // Step-by-step climbing bassline (A -> B -> C# -> D# -> E -> F# -> G# -> A -> B!)
  // with racing 16th-note flames of light & pounding heartbeat bass, culminating in
  // 1 breathtaking suspended bar of trembling stillness right before REBIRTH!!
  // ============================================================================
  const climbChords: Array<{ chord: string; arp: string[]; vel: number }> = [
    { chord: 'Amaj7', arp: ['A4', 'C#5', 'E5', 'G#5', 'A5', 'G#5', 'E5', 'C#5'], vel: 0.72 },
    { chord: 'B', arp: ['B4', 'D#5', 'F#5', 'B5', 'D#6', 'B5', 'F#5', 'D#5'], vel: 0.75 },
    { chord: 'C#m', arp: ['C#5', 'E5', 'G#5', 'C#6', 'E6', 'C#6', 'G#5', 'E5'], vel: 0.78 },
    { chord: 'B/D#', arp: ['B4', 'D#5', 'F#5', 'B5', 'D#6', 'B5', 'F#5', 'D#5'], vel: 0.81 },
    { chord: 'E', arp: ['B4', 'E5', 'G#5', 'B5', 'E6', 'B5', 'G#5', 'E5'], vel: 0.84 },
    { chord: 'F#m7', arp: ['C#5', 'F#5', 'A5', 'C#6', 'F#6', 'C#6', 'A5', 'F#5'], vel: 0.87 },
    { chord: 'E/G#', arp: ['B4', 'E5', 'G#5', 'B5', 'E6', 'G#6', 'E6', 'B5'], vel: 0.90 },
    { chord: 'A', arp: ['C#5', 'E5', 'A5', 'C#6', 'E6', 'A6', 'E6', 'C#6'], vel: 0.92 },
    { chord: 'B7sus4', arp: ['B4', 'E5', 'F#5', 'B5', 'E6', 'F#6', 'E6', 'B5'], vel: 0.94 },
    { chord: 'B7', arp: ['B4', 'D#5', 'F#5', 'B5', 'D#6', 'F#6', 'D#6', 'B5'], vel: 0.96 },
  ];

  climbChords.forEach((step, idx) => {
    const sb = c + idx * 4;
    playLH(sb, step.chord, 4, 'climb', 0.66 + idx * 0.025);
    // Unstoppable 16th-note luminous cocoon-cracking flames in right hand!
    for (let k = 0; k < 16; k++) {
      const p = step.arp[k % step.arp.length];
      const accent = k % 4 === 0 ? 0.07 : 0;
      addNote(sb + k * 0.25, p, 0.34, step.vel + accent);
    }
  });
  c += 40; // Beats 128..168

  // Bars 43–44 (Beats 168..176): FINAL SHATTERING DOMINANT & BREATHLESS VACUUM!
  // Thunderous B0-B1 bass strike -> massive upward B7 blaze -> 2 beats of hushed trembling B5!
  pedalSpan(c, 8);
  addNote(c, 'B0', 4.5, 0.96);
  addNote(c, 'B1', 4.5, 0.94);
  playSweep(c, ['B2', 'F#3', 'B3', 'D#4', 'F#4', 'B4', 'D#5', 'F#5', 'B5', 'D#6', 'F#6'], 0.2, 4.0, 0.80, 0.97);
  // Breathless cinematic pause (beats 172..176): a single gleaming B5 hangs in the air before sunrise!
  addNote(c + 4.5, 'B5', 1.5, 0.64);
  addNote(c + 6.0, 'C#6', 1.0, 0.72);
  addNote(c + 7.0, 'D#6', 1.0, 0.84);
  c += 8; // Now at Beat 176!

  // ============================================================================
  // CUE V: 破茧 · 重生 (Rebirth — Blazing E Major! — Bars 45–60, Beats 176..240)
  // Sunlight pours across the screen! The Rebirth Leitmotif erupts in full radiant
  // E Major octaves over roaring E1–E2 concert bass and sweeping golden arpeggios!
  // ============================================================================
  // V-A: First Cathartic E Major Eruption (beats 176..208)
  playLH(c + 0, 'E_deep', 4, 'rebirth', 0.82);
  playLH(c + 4, 'B/D#', 4, 'rebirth', 0.80);
  playLH(c + 8, 'C#m7', 4, 'rebirth', 0.82);
  playLH(c + 12, 'C#m7/B', 4, 'rebirth', 0.80);
  playLH(c + 16, 'Amaj7', 4, 'rebirth', 0.82);
  playLH(c + 20, 'E/G#', 4, 'rebirth', 0.82);
  playLH(c + 24, 'F#m7', 4, 'rebirth', 0.84);
  playLH(c + 28, 'B7sus4', 2, 'rebirth', 0.84);
  playLH(c + 30, 'B7', 2, 'rebirth', 0.88);

  playRH(
    c,
    [
      // Soaring tears-of-liberation E Major theme!
      [0.0, 'E5', 2.0, 0.96, 'G#4'],
      [2.0, 'B5', 1.0, 0.94, 'E5'],
      [3.0, 'G#5', 1.0, 0.92, 'B4'],
      [4.0, 'F#5', 1.5, 0.92, 'B4'],
      [5.5, 'G#5', 0.5, 0.88],
      [6.0, 'F#5', 1.0, 0.90, 'B4'],
      [7.0, 'D#5', 1.0, 0.88],
      [8.0, 'E5', 1.5, 0.94, 'G#4'],
      [9.5, 'F#5', 0.5, 0.90],
      [10.0, 'G#5', 1.0, 0.94, 'C#5'],
      [11.0, 'B5', 1.0, 0.96, 'E5'],
      [12.0, 'G#5', 2.0, 0.92, 'C#5'],
      [14.0, 'E5', 2.0, 0.88, 'B4'],

      // Lifting wings — soaring higher!
      [16.0, 'A5', 1.5, 0.94, 'C#5'],
      [17.5, 'G#5', 0.5, 0.90],
      [18.0, 'F#5', 1.0, 0.92, 'C#5'],
      [19.0, 'E5', 1.0, 0.90],
      [20.0, 'G#5', 1.5, 0.94, 'B4'],
      [21.5, 'A5', 0.5, 0.92],
      [22.0, 'B5', 1.0, 0.96, 'E5'],
      [23.0, 'G#5', 1.0, 0.92],
      [24.0, 'A5', 1.5, 0.94, 'C#5'],
      [25.5, 'B5', 0.5, 0.92],
      [26.0, 'C#6', 1.0, 0.96, 'F#5'],
      [27.0, 'A5', 1.0, 0.92],
      [28.0, 'B5', 2.0, 0.96, 'E5'],
      [30.0, 'B5', 2.0, 0.96, 'D#5'],
    ],
    0.92,
    true,
    false
  );
  c += 32;

  // V-B: Transcendent Rebirth Finale — Leitmotif Crowned in Sunlight (beats 208..240)
  playLH(c + 0, 'A', 4, 'rebirth', 0.84);
  playLH(c + 4, 'B', 4, 'rebirth', 0.84);
  playLH(c + 8, 'G#m7', 4, 'rebirth', 0.84);
  playLH(c + 12, 'C#m7', 4, 'rebirth', 0.84);
  playLH(c + 16, 'A', 4, 'rebirth', 0.86);
  playLH(c + 20, 'B', 4, 'rebirth', 0.88);
  playLH(c + 24, 'E_deep', 4, 'rebirth', 0.86);
  playLH(c + 28, 'E_deep', 4, 'fragile', 0.72);

  playRH(
    c,
    [
      // Glorious flight above the clouds!
      [0.0, 'G#5', 1.5, 0.95, 'C#5'],
      [1.5, 'A5', 0.5, 0.92],
      [2.0, 'B5', 1.0, 0.96, 'E5'],
      [3.0, 'E6', 1.0, 0.97, 'A5'],
      [4.0, 'D#6', 1.5, 0.96, 'F#5'],
      [5.5, 'C#6', 0.5, 0.92],
      [6.0, 'B5', 2.0, 0.94, 'F#5'],
      [8.0, 'B5', 1.5, 0.96, 'D#5'],
      [9.5, 'C#6', 0.5, 0.92],
      [10.0, 'D#6', 1.0, 0.96, 'G#5'],
      [11.0, 'B5', 1.0, 0.94],
      [12.0, 'G#5', 1.5, 0.94, 'E5'],
      [13.5, 'F#5', 0.5, 0.90],
      [14.0, 'E5', 2.0, 0.92, 'C#5'],

      // Radiant summit hitting crystalline G#6 -> E6!
      [16.0, 'C#6', 1.5, 0.96, 'A5'],
      [17.5, 'D#6', 0.5, 0.94],
      [18.0, 'E6', 1.0, 0.97, 'A5'],
      [19.0, 'C#6', 1.0, 0.94],
      [20.0, 'D#6', 1.5, 0.96, 'B5'],
      [21.5, 'E6', 0.5, 0.94],
      [22.0, 'F#6', 1.0, 0.97, 'B5'],
      [23.0, 'G#6', 1.0, 0.97, 'B5'],
      [24.0, 'E6', 4.0, 0.97, 'G#5'],
    ],
    0.94,
    true,
    false
  );
  // Shimmering sunlight ribbon floating softly down from E7 into the peaceful morning epilogue!
  playSweep(c + 28.0, ['E7', 'B6', 'G#6', 'E6', 'B5', 'G#5', 'E5', 'B4'], 0.45, 3.6, 0.76, 0.50);
  c += 32;

  // ============================================================================
  // CUE VI: 新生 · 晨光 (First Morning — Bars 61–68, Beats 240..272, rit.)
  // Protagonist smiles into the warm morning sun; quiet, unbreakable peace
  // ============================================================================
  playLH(c + 0, 'Amaj9', 4, 'dawn', 0.50);
  playLH(c + 4, 'E/G#', 4, 'dawn', 0.48);
  playLH(c + 8, 'F#m7', 4, 'dawn', 0.46);
  playLH(c + 12, 'E', 4, 'dawn', 0.46);
  playLH(c + 16, 'Amaj9', 4, 'dawn', 0.44);
  playLH(c + 20, 'Am6', 4, 'dawn', 0.42); // Poignant grateful memory of the scars
  // Final luminous 6-octave sunlit Emaj9 chord fading gently into the credits!
  pedalSpan(c + 24, 10);
  playSweep(
    c + 24,
    ['E1', 'B1', 'E2', 'B2', 'G#3', 'D#4', 'F#4', 'B4', 'G#5', 'E6'],
    0.18,
    8.5,
    0.56,
    0.42
  );

  playRH(
    c,
    [
      // Tender high-register rebirth motif in pure morning light
      [0.0, 'G#5', 1.5, 0.60, 'E5'],
      [1.5, 'A5', 0.5, 0.56],
      [2.0, 'B5', 1.0, 0.62, 'E5'],
      [3.0, 'E6', 1.0, 0.64],
      [4.0, 'D#6', 1.5, 0.60, 'B5'],
      [5.5, 'C#6', 0.5, 0.56],
      [6.0, 'B5', 2.0, 0.58, 'G#5'],

      [8.0, 'A5', 1.5, 0.56, 'C#5'],
      [9.5, 'B5', 0.5, 0.54],
      [10.0, 'C#6', 1.0, 0.58],
      [11.0, 'A5', 1.0, 0.52],
      [12.0, 'G#5', 3.5, 0.56, 'E5'],

      // Warm grateful sigh over Amaj9 -> Am6
      [16.0, 'G#5', 1.5, 0.52, 'C#5'],
      [17.5, 'F#5', 0.5, 0.48],
      [18.0, 'E5', 2.0, 0.50, 'B4'],
      [20.0, 'F#5', 1.5, 0.50, 'C5'],
      [21.5, 'E5', 0.5, 0.46],
      [22.0, 'C5', 2.0, 0.46, 'A4'],
      // Final sunbeam sparkles
      [27.5, 'G#6', 4.5, 0.40],
      [29.0, 'B6', 4.0, 0.38],
      [30.5, 'E7', 4.5, 0.38],
    ],
    0.52
  );
  c += 32;

  sustain.push({ time: beatToSec(c) + 4.0, down: false });

  notes.sort((a, b) => a.time - b.time);
  sustain.sort((a, b) => a.time - b.time);

  return {
    id: 'cocoon-rebirth',
    title: '破茧 · 破晓之时（原创）',
    subtitle: '影视配乐 · 逆境破茧重生 (c#小调转E大调)',
    notes,
    sustain,
  };
}
