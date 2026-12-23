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
 * Original 6-Movement Epic Narrative Solo Concert Grand Piano Piece:
 *   《星穹纪元》 (Chronicles of the Astral Horizon)
 *
 * Composed specifically for full 88-key concert grand resonance (A0 – A7):
 *   I.   序幕 · 黎明之前 (Before the Dawn) — D Minor, sparse cathedral fifths & lone theme
 *   II.  启程 · 群山与长风 (Across the Mountains) — Flowing cinematic ostinato & Heroic Main Theme
 *   III. 远征 · 铁骑与星海 (Sea of Stars) — Surging arpeggios & soaring panoramic counter-theme
 *   IV.  风暴 · 陨落与觉醒 (The Tempest) — Dramatic G-minor storm, crashing bass octaves & chromatic ascent
 *   V.   加冕 · 宏伟终章 (Apotheosis) — Colossal D-Major transfiguration of the Main Theme across 6 octaves
 *   VI.  回响 · 星穹永昼 (Eternal Horizon) — Celestial high-register farewell with graceful ritardando
 */
export function buildAstralChroniclePiece(): DemoPiece {
  const notes: DemoNoteEvent[] = [];
  const sustain: DemoPedalEvent[] = [];

  // Expressive multi-movement tempo map (beats -> seconds via smooth piecewise integration)
  const tempoMap: TempoSegment[] = [
    { startBeat: 0, endBeat: 32, startBpm: 62, endBpm: 68 }, // I. Prelude (vast, solemn)
    { startBeat: 32, endBeat: 64, startBpm: 74, endBpm: 78 }, // II. Departure (noble stride)
    { startBeat: 64, endBeat: 128, startBpm: 82, endBpm: 88 }, // III. March & Sea of Stars (sweeping)
    { startBeat: 128, endBeat: 192, startBpm: 92, endBpm: 98 }, // IV. The Tempest (turbulent surge)
    { startBeat: 192, endBeat: 200, startBpm: 88, endBpm: 72 }, // Dramatic breath before Apotheosis
    { startBeat: 200, endBeat: 264, startBpm: 72, endBpm: 76 }, // V. Apotheosis in D Major (Maestoso!)
    { startBeat: 264, endBeat: 296, startBpm: 64, endBpm: 46 }, // VI. Epilogue (celestial ritardando)
  ];

  // Precompute cumulative seconds at each 0.125-beat step for fast, continuous tempo-curve lookup
  const STEP = 0.125;
  const MAX_BEAT = 304;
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

  // Subtle deterministic concert-pianist timing & velocity nuance
  let seed = 42019;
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
      velocity: Math.max(0.24, Math.min(0.97, vel + jitter(0.02))),
    });
  };

  const pedalSpan = (startBeat: number, durBeats: number) => {
    const tStart = beatToSec(startBeat);
    const tEnd = beatToSec(startBeat + durBeats);
    if (tStart > 0.06) {
      sustain.push({ time: Math.max(0, tStart - 0.04), down: false });
    }
    sustain.push({ time: tStart + 0.02, down: true });
    sustain.push({ time: Math.max(tStart + 0.08, tEnd - 0.045), down: false });
  };

  /**
   * Sweep an orchestral concert-harp arpeggio across arbitrary octaves.
   */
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
      addNote(beat + i * stepBeats, pitches[i], Math.max(0.4, holdBeats - i * stepBeats * 0.5), v);
    }
  };

  // Symphonic chord voicing library (both D Minor epic & D Major transfiguration)
  const VOICINGS: Record<string, string[]> = {
    // D minor / Aeolian / Dorian palette
    Dm: ['D2', 'A2', 'D3', 'F3', 'A3', 'D4'],
    Dm_deep: ['D1', 'A1', 'D2', 'A2', 'D3', 'F3'],
    'Dm/F': ['F2', 'A2', 'D3', 'F3', 'A3', 'D4'],
    Bb: ['Bb1', 'F2', 'Bb2', 'D3', 'F3', 'Bb3'],
    Bbmaj7: ['Bb1', 'F2', 'Bb2', 'D3', 'A3', 'D4'],
    F: ['F2', 'C3', 'F3', 'A3', 'C4', 'F4'],
    'F/A': ['A1', 'F2', 'C3', 'F3', 'A3', 'C4'],
    C: ['C2', 'G2', 'C3', 'E3', 'G3', 'C4'],
    'C/E': ['E2', 'C3', 'G3', 'C4', 'E4', 'G4'],
    Gm: ['G1', 'D2', 'G2', 'Bb2', 'D3', 'G3'],
    Gm7: ['G1', 'D2', 'G2', 'Bb2', 'F3', 'G3'],
    Eb: ['Eb2', 'Bb2', 'Eb3', 'G3', 'Bb3', 'Eb4'],
    Cm: ['C2', 'G2', 'C3', 'Eb3', 'G3', 'C4'],
    Edim: ['E2', 'Bb2', 'E3', 'G3', 'Bb3', 'E4'],
    A7: ['A1', 'E2', 'A2', 'C#3', 'G3', 'A3'],
    'A7/C#': ['C#2', 'A2', 'E3', 'G3', 'A3', 'C#4'],
    A7sus4: ['A1', 'E2', 'A2', 'D3', 'G3', 'A3'],
    Bdim7: ['B1', 'F2', 'B2', 'D3', 'Ab3', 'B3'],
    'C#dim7': ['C#2', 'G2', 'C#3', 'E3', 'Bb3', 'C#4'],

    // D Major radiant apotheosis palette
    D: ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'],
    D_epic: ['D1', 'A1', 'D2', 'A2', 'F#3', 'A3'],
    Dmaj9: ['D2', 'A2', 'E3', 'F#3', 'A3', 'C#4'],
    'D/F#': ['F#1', 'D2', 'A2', 'D3', 'F#3', 'A3'],
    'D/A': ['A1', 'D2', 'A2', 'D3', 'F#3', 'A3'],
    'A/C#': ['C#2', 'A2', 'E3', 'A3', 'C#4', 'E4'],
    A: ['A1', 'E2', 'A2', 'C#3', 'E3', 'A3'],
    Bm7: ['B1', 'F#2', 'B2', 'D3', 'A3', 'D4'],
    'Bm7/A': ['A1', 'F#2', 'B2', 'D3', 'F#3', 'A3'],
    'F#m7': ['F#1', 'C#2', 'F#2', 'A2', 'E3', 'A3'],
    G: ['G1', 'D2', 'G2', 'B2', 'D3', 'G3'],
    Gmaj7: ['G1', 'D2', 'G2', 'B2', 'F#3', 'A3'],
    Em7: ['E1', 'B1', 'E2', 'G2', 'D3', 'G3'],
  };

  type LHMode = 'cathedral' | 'ostinato' | 'march' | 'storm' | 'maestoso' | 'celestial';

  const playLH = (
    beat: number,
    chord: string,
    durBeats: number,
    mode: LHMode,
    baseVel = 0.58
  ) => {
    const v = VOICINGS[chord];
    if (!v) return;
    pedalSpan(beat, durBeats);

    if (mode === 'cathedral') {
      // Vast resonant low fifths & rolled cathedral chord
      addNote(beat, v[0], durBeats, baseVel * 0.94);
      addNote(beat + 0.04, v[1], durBeats - 0.04, baseVel * 0.84);
      addNote(beat + 0.08, v[2], durBeats - 0.08, baseVel * 0.80);
      if (durBeats >= 4) {
        addNote(beat + 1.5, v[3], durBeats - 1.5, baseVel * 0.72);
        addNote(beat + 2.5, v[4], durBeats - 2.5, baseVel * 0.68);
      }
      return;
    }

    if (mode === 'celestial') {
      // Slow luminous harp roll
      v.slice(0, 5).forEach((p, idx) => {
        addNote(beat + idx * 0.5, p, Math.max(1.0, durBeats - idx * 0.5), baseVel * (0.9 - idx * 0.06));
      });
      return;
    }

    if (durBeats <= 2) {
      // Half-bar dramatic drive
      if (mode === 'storm' || mode === 'maestoso') {
        const sub = n(v[0]) - 12 >= 21 ? n(v[0]) - 12 : n(v[0]);
        addNote(beat, sub, 1.9, baseVel + 0.14);
        addNote(beat, v[0], 1.9, baseVel + 0.10);
        addNote(beat + 0.5, v[1], 1.2, baseVel * 0.88);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.96);
        addNote(beat + 1.0, v[3], 0.95, baseVel * 0.92);
        addNote(beat + 1.5, v[4], 0.48, baseVel * 0.86);
      } else {
        addNote(beat, v[0], 1.9, baseVel + 0.04);
        addNote(beat + 0.5, v[1], 1.3, baseVel * 0.84);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.90);
        addNote(beat + 1.5, v[3], 0.48, baseVel * 0.82);
      }
      return;
    }

    // Full 4-beat symphonic left-hand patterns
    if (mode === 'ostinato') {
      // Undulating Hans Zimmer / Hisaishi cinematic 8th-note horizon pulse
      addNote(beat + 0.0, v[0], 3.8, baseVel + 0.06);
      addNote(beat + 0.5, v[1], 1.4, baseVel * 0.80);
      addNote(beat + 1.0, v[2], 1.4, baseVel * 0.88);
      addNote(beat + 1.5, v[3], 1.2, baseVel * 0.82);
      addNote(beat + 2.0, v[4], 1.4, baseVel * 0.88);
      addNote(beat + 2.5, v[3], 1.1, baseVel * 0.80);
      addNote(beat + 3.0, v[2], 0.9, baseVel * 0.84);
      addNote(beat + 3.5, v[1], 0.48, baseVel * 0.78);
    } else if (mode === 'march') {
      // Driving heroic expedition pulse with wide sweeping tenths
      addNote(beat + 0.0, v[0], 2.0, baseVel + 0.10);
      addNote(beat + 0.5, v[1], 1.2, baseVel * 0.84);
      addNote(beat + 1.0, v[2], 1.0, baseVel * 0.94);
      addNote(beat + 1.0, v[4], 1.0, baseVel * 0.88);
      addNote(beat + 1.5, v[3], 0.5, baseVel * 0.82);
      addNote(beat + 2.0, v[0], 1.8, baseVel + 0.06);
      addNote(beat + 2.5, v[2], 1.0, baseVel * 0.86);
      addNote(beat + 3.0, v[3], 0.95, baseVel * 0.92);
      addNote(beat + 3.0, v[5], 0.95, baseVel * 0.86);
      addNote(beat + 3.5, v[4], 0.48, baseVel * 0.84);
    } else if (mode === 'storm') {
      // Relentless Rachmaninoff tempestuous 16th/8th surging octaves
      const sub = n(v[0]) - 12 >= 21 ? n(v[0]) - 12 : n(v[0]);
      addNote(beat + 0.0, sub, 1.9, baseVel + 0.16);
      addNote(beat + 0.0, v[0], 1.9, baseVel + 0.12);
      addNote(beat + 0.5, v[1], 0.6, baseVel * 0.88);
      addNote(beat + 0.75, v[2], 0.5, baseVel * 0.90);
      addNote(beat + 1.0, v[3], 0.95, baseVel * 0.98);
      addNote(beat + 1.0, v[4], 0.95, baseVel * 0.92);
      addNote(beat + 1.5, v[2], 0.5, baseVel * 0.86);
      addNote(beat + 2.0, sub, 1.8, baseVel + 0.12);
      addNote(beat + 2.0, v[0], 1.8, baseVel + 0.08);
      addNote(beat + 2.5, v[2], 0.6, baseVel * 0.90);
      addNote(beat + 2.75, v[3], 0.5, baseVel * 0.92);
      addNote(beat + 3.0, v[4], 0.95, baseVel * 0.98);
      addNote(beat + 3.0, v[5], 0.95, baseVel * 0.92);
      addNote(beat + 3.5, v[3], 0.48, baseVel * 0.88);
    } else {
      // MAESTOSO: Colossal concert-hall orchestral grand piano sweep!
      const sub = n(v[0]) - 12 >= 21 ? n(v[0]) - 12 : n(v[0]);
      addNote(beat + 0.0, sub, 3.8, baseVel + 0.16);
      addNote(beat + 0.0, v[0], 3.8, baseVel + 0.12);
      addNote(beat + 0.5, v[1], 2.5, baseVel * 0.90);
      addNote(beat + 1.0, v[2], 2.0, baseVel * 0.96);
      addNote(beat + 1.5, v[3], 1.8, baseVel * 0.92);
      addNote(beat + 2.0, v[4], 1.8, baseVel * 0.96);
      addNote(beat + 2.0, v[0], 1.8, baseVel * 0.90);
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
        addNote(baseBeat + off, inner, dur * 0.94, vel * 0.78, 0.008);
      }
      if (octaveDown) {
        const lo = n(pitch) - 12;
        if (lo >= 45) addNote(baseBeat + off, lo, dur * 0.94, vel * 0.82, 0.006);
      }
      if (octaveUp) {
        const hi = n(pitch) + 12;
        if (hi <= 104) addNote(baseBeat + off, hi, dur * 0.94, vel * 0.86, 0.006);
      }
    }
  };

  // ============================================================================
  // MOVEMENT I: 序幕 · 黎明之前 (Before the Dawn — Bars 1–8, Beats 0..32)
  // Vast stillness in D Minor: deep cathedral fifths + lonely singing horn theme
  // ============================================================================
  let c = 0;
  playLH(c + 0, 'Dm_deep', 4, 'cathedral', 0.46);
  playLH(c + 4, 'Dm_deep', 4, 'cathedral', 0.44);
  playLH(c + 8, 'Bb', 4, 'cathedral', 0.48);
  playLH(c + 12, 'C', 4, 'cathedral', 0.48);
  playLH(c + 16, 'Dm', 4, 'cathedral', 0.50);
  playLH(c + 20, 'Bb', 4, 'cathedral', 0.50);
  playLH(c + 24, 'Gm7', 4, 'cathedral', 0.52);
  playLH(c + 28, 'A7sus4', 2, 'cathedral', 0.52);
  playLH(c + 30, 'A7', 2, 'cathedral', 0.54);

  playRH(
    c,
    [
      // Distant solitary bell pulse in the dark sky
      [1.0, 'A4', 2.5, 0.44],
      [5.0, 'F4', 1.5, 0.42],
      [6.5, 'E4', 1.5, 0.44],
      // First whisper of the Main Theme in warm baritone/alto register
      [8.0, 'D4', 1.5, 0.54],
      [9.5, 'E4', 0.5, 0.52],
      [10.0, 'F4', 1.0, 0.56],
      [11.0, 'A4', 1.0, 0.60],
      [12.0, 'G4', 1.5, 0.58],
      [13.5, 'F4', 0.5, 0.54],
      [14.0, 'E4', 2.0, 0.54],
      // Rising horizon answer
      [16.0, 'D4', 1.5, 0.58, 'A3'],
      [17.5, 'E4', 0.5, 0.56],
      [18.0, 'F4', 1.0, 0.60],
      [19.0, 'A4', 1.0, 0.64],
      [20.0, 'Bb4', 1.5, 0.66, 'D4'],
      [21.5, 'A4', 0.5, 0.62],
      [22.0, 'F4', 2.0, 0.60],
      [24.0, 'G4', 1.5, 0.62, 'Bb3'],
      [25.5, 'A4', 0.5, 0.60],
      [26.0, 'Bb4', 1.0, 0.64],
      [27.0, 'G4', 1.0, 0.60],
      [28.0, 'A4', 2.0, 0.64, 'D4'],
      [30.0, 'A4', 1.8, 0.62, 'C#4'],
    ],
    0.58
  );
  c += 32;

  // ============================================================================
  // MOVEMENT II: 启程 · 群山与长风 (Across the Mountains — Bars 9–16, Beats 32..64)
  // Full statement of the Heroic Main Theme over undulating cinematic ostinato
  // ============================================================================
  playLH(c + 0, 'Dm', 4, 'ostinato', 0.58);
  playLH(c + 4, 'Bb', 4, 'ostinato', 0.58);
  playLH(c + 8, 'F', 4, 'ostinato', 0.60);
  playLH(c + 12, 'C', 2, 'ostinato', 0.58);
  playLH(c + 14, 'A7/C#', 2, 'ostinato', 0.60);
  playLH(c + 16, 'Dm', 4, 'ostinato', 0.62);
  playLH(c + 20, 'Gm', 4, 'ostinato', 0.62);
  playLH(c + 24, 'Bb', 2, 'ostinato', 0.62);
  playLH(c + 26, 'C', 2, 'ostinato', 0.64);
  playLH(c + 28, 'A7sus4', 2, 'ostinato', 0.62);
  playLH(c + 30, 'A7', 2, 'ostinato', 0.66);

  playRH(
    c,
    [
      // Phrase A (heroic rising 5th + warm valley answer)
      [0.0, 'D5', 1.5, 0.74, 'F4'],
      [1.5, 'E5', 0.5, 0.72],
      [2.0, 'F5', 1.0, 0.78, 'A4'],
      [3.0, 'A5', 1.0, 0.82, 'D5'],
      [4.0, 'G5', 1.5, 0.80, 'Bb4'],
      [5.5, 'F5', 0.5, 0.74],
      [6.0, 'D5', 2.0, 0.76, 'F4'],
      [8.0, 'C5', 1.5, 0.76, 'F4'],
      [9.5, 'D5', 0.5, 0.74],
      [10.0, 'E5', 1.0, 0.78, 'G4'],
      [11.0, 'G5', 1.0, 0.82, 'C5'],
      [12.0, 'F5', 1.0, 0.80, 'A4'],
      [13.0, 'E5', 1.0, 0.78, 'G4'],
      [14.0, 'D5', 1.0, 0.78, 'G4'],
      [15.0, 'C#5', 1.0, 0.80, 'E4'],
      // Phrase B (soaring peak to Bb5!)
      [16.0, 'D5', 1.5, 0.78, 'F4'],
      [17.5, 'E5', 0.5, 0.76],
      [18.0, 'F5', 1.0, 0.82, 'A4'],
      [19.0, 'A5', 1.0, 0.86, 'D5'],
      [20.0, 'Bb5', 1.5, 0.88, 'D5'],
      [21.5, 'A5', 0.5, 0.82],
      [22.0, 'G5', 1.0, 0.80, 'Bb4'],
      [23.0, 'D5', 1.0, 0.76],
      [24.0, 'F5', 1.5, 0.82, 'Bb4'],
      [25.5, 'G5', 0.5, 0.80],
      [26.0, 'A5', 1.0, 0.84, 'C5'],
      [27.0, 'G5', 1.0, 0.80],
      [28.0, 'E5', 2.0, 0.82, 'A4'],
      [30.0, 'C#5', 1.8, 0.78, 'G4'],
    ],
    0.78
  );
  c += 32;

  // ============================================================================
  // MOVEMENT III: 远征 · 铁骑与星海 (Sea of Stars — Bars 17–32, Beats 64..128)
  // Part A: Driving heroic march restatement with bold octaves
  // Part B: Panoramic lyrical secondary theme in F Major / Bb Major with harp sweeps
  // ============================================================================
  // III-A (beats 64..96)
  playLH(c + 0, 'Dm_deep', 4, 'march', 0.68);
  playLH(c + 4, 'Bb', 4, 'march', 0.68);
  playLH(c + 8, 'F', 4, 'march', 0.70);
  playLH(c + 12, 'C', 2, 'march', 0.68);
  playLH(c + 14, 'A7/C#', 2, 'march', 0.70);
  playLH(c + 16, 'Dm_deep', 4, 'march', 0.72);
  playLH(c + 20, 'Gm', 4, 'march', 0.72);
  playLH(c + 24, 'Bb', 2, 'march', 0.72);
  playLH(c + 26, 'C', 2, 'march', 0.74);
  playLH(c + 28, 'Dm', 4, 'march', 0.72);

  playRH(
    c,
    [
      [0.0, 'D5', 1.5, 0.84, 'A4'],
      [1.5, 'E5', 0.5, 0.80],
      [2.0, 'F5', 1.0, 0.86, 'A4'],
      [3.0, 'A5', 1.0, 0.90, 'D5'],
      [4.0, 'G5', 1.5, 0.88, 'D5'],
      [5.5, 'F5', 0.5, 0.82],
      [6.0, 'D5', 2.0, 0.84, 'Bb4'],
      [8.0, 'C5', 1.5, 0.84, 'A4'],
      [9.5, 'D5', 0.5, 0.80],
      [10.0, 'E5', 1.0, 0.86, 'C5'],
      [11.0, 'G5', 1.0, 0.90, 'C5'],
      [12.0, 'F5', 1.0, 0.88, 'C5'],
      [13.0, 'E5', 1.0, 0.84, 'C5'],
      [14.0, 'D5', 1.0, 0.84, 'A4'],
      [15.0, 'C#5', 1.0, 0.86, 'A4'],

      [16.0, 'D5', 1.5, 0.86, 'A4'],
      [17.5, 'E5', 0.5, 0.82],
      [18.0, 'F5', 1.0, 0.88, 'A4'],
      [19.0, 'A5', 1.0, 0.92, 'D5'],
      [20.0, 'Bb5', 1.5, 0.94, 'D5'],
      [21.5, 'A5', 0.5, 0.86],
      [22.0, 'G5', 1.0, 0.86, 'D5'],
      [23.0, 'D5', 1.0, 0.82],
      [24.0, 'F5', 1.0, 0.88, 'Bb4'],
      [25.0, 'G5', 1.0, 0.88, 'D5'],
      [26.0, 'A5', 1.0, 0.90, 'E5'],
      [27.0, 'G5', 1.0, 0.88, 'E5'],
      [28.0, 'D5', 2.5, 0.86, 'A4'],
    ],
    0.86,
    false,
    true
  );
  // Sweeping starlight arpeggio transition into III-B
  playSweep(c + 30.0, ['D4', 'F4', 'A4', 'D5', 'F5', 'A5', 'D6', 'F6'], 0.25, 2.2, 0.62, 0.82);
  c += 32;

  // III-B: Vast sunlit horizon episode in F Major / Bb Major (beats 96..128)
  playLH(c + 0, 'Bbmaj7', 4, 'ostinato', 0.62);
  playLH(c + 4, 'C', 4, 'ostinato', 0.62);
  playLH(c + 8, 'F', 4, 'ostinato', 0.64);
  playLH(c + 12, 'Dm', 4, 'ostinato', 0.62);
  playLH(c + 16, 'Bbmaj7', 4, 'ostinato', 0.64);
  playLH(c + 20, 'C/E', 4, 'ostinato', 0.66);
  playLH(c + 24, 'Dm', 2, 'march', 0.68);
  playLH(c + 26, 'C', 2, 'march', 0.70);
  playLH(c + 28, 'Bb', 2, 'march', 0.72);
  playLH(c + 30, 'A7', 2, 'march', 0.76);

  playRH(
    c,
    [
      // Luminous high horizon melody
      [0.0, 'A5', 1.5, 0.78, 'D5'],
      [1.5, 'G5', 0.5, 0.74],
      [2.0, 'F5', 1.0, 0.76, 'D5'],
      [3.0, 'D5', 1.0, 0.74],
      [4.0, 'E5', 1.5, 0.78, 'G4'],
      [5.5, 'F5', 0.5, 0.76],
      [6.0, 'G5', 1.0, 0.80, 'C5'],
      [7.0, 'C6', 1.0, 0.84, 'E5'],
      [8.0, 'A5', 2.0, 0.82, 'C5'],
      [10.0, 'G5', 1.0, 0.76],
      [11.0, 'F5', 1.0, 0.76],
      [12.0, 'F5', 1.5, 0.78, 'A4'],
      [13.5, 'E5', 0.5, 0.74],
      [14.0, 'D5', 2.0, 0.76, 'A4'],

      [16.0, 'D6', 1.5, 0.84, 'F5'],
      [17.5, 'C6', 0.5, 0.80],
      [18.0, 'Bb5', 1.0, 0.80, 'D5'],
      [19.0, 'A5', 1.0, 0.78],
      [20.0, 'G5', 1.5, 0.82, 'C5'],
      [21.5, 'A5', 0.5, 0.80],
      [22.0, 'C6', 1.0, 0.86, 'E5'],
      [23.0, 'G5', 1.0, 0.80],
      // Storm clouds gather!
      [24.0, 'A5', 1.5, 0.86, 'D5'],
      [25.5, 'G5', 0.5, 0.82],
      [26.0, 'G5', 1.5, 0.84, 'C5'],
      [27.5, 'F5', 0.5, 0.82],
      [28.0, 'F5', 1.5, 0.86, 'Bb4'],
      [29.5, 'E5', 0.5, 0.84],
      [30.0, 'E5', 1.0, 0.88, 'A4'],
      [31.0, 'C#5', 1.0, 0.88, 'G4'],
    ],
    0.80
  );
  c += 32;

  // ============================================================================
  // MOVEMENT IV: 风暴 · 陨落与觉醒 (The Tempest — Bars 33–50, Beats 128..200)
  // Turbulent storm in G Minor -> D Minor, cascading 16th-note runs, crashing A0/D1 bass,
  // culminating in a colossal rising chromatic ascent into D Major Apotheosis!
  // ============================================================================
  // IV-A: Storm eruption (beats 128..160)
  playLH(c + 0, 'Gm', 4, 'storm', 0.76);
  playLH(c + 4, 'Eb', 4, 'storm', 0.76);
  playLH(c + 8, 'Cm', 4, 'storm', 0.78);
  playLH(c + 12, 'A7', 2, 'storm', 0.78);
  playLH(c + 14, 'Edim', 2, 'storm', 0.80);
  playLH(c + 16, 'Dm_deep', 4, 'storm', 0.80);
  playLH(c + 20, 'Bb', 4, 'storm', 0.80);
  playLH(c + 24, 'Gm', 4, 'storm', 0.82);
  playLH(c + 28, 'A7', 4, 'storm', 0.84);

  // Thunderous deep A0-A1 pedal strike on storm climax
  addNote(c + 28.0, 'A0', 3.6, 0.94);

  playRH(
    c,
    [
      // Dramatic stormy motif with urgent rhythmic bite
      [0.0, 'G5', 1.0, 0.90, 'Bb4'],
      [1.0, 'A5', 0.5, 0.88],
      [1.5, 'Bb5', 0.5, 0.92],
      [2.0, 'D6', 1.5, 0.94, 'G5'],
      [3.5, 'C6', 0.5, 0.88],
      [4.0, 'Bb5', 1.5, 0.92, 'Eb5'],
      [5.5, 'A5', 0.5, 0.86],
      [6.0, 'G5', 1.0, 0.88, 'Eb5'],
      [7.0, 'Eb5', 1.0, 0.84],
      [8.0, 'G5', 1.0, 0.90, 'C5'],
      [9.0, 'F5', 0.5, 0.86],
      [9.5, 'Eb5', 0.5, 0.86],
      [10.0, 'D5', 1.0, 0.88, 'G4'],
      [11.0, 'C5', 1.0, 0.86],
      [12.0, 'C#5', 1.0, 0.90, 'G4'],
      [13.0, 'E5', 1.0, 0.90, 'A4'],
      [14.0, 'G5', 1.0, 0.92, 'Bb4'],
      [15.0, 'Bb5', 1.0, 0.94, 'E5'],

      // Cascading tempest descent in D minor
      [16.0, 'A5', 1.5, 0.94, 'D5'],
      [17.5, 'G5', 0.5, 0.88],
      [18.0, 'F5', 1.0, 0.90, 'A4'],
      [19.0, 'E5', 0.5, 0.88],
      [19.5, 'F5', 0.5, 0.90],
      [20.0, 'D5', 1.5, 0.92, 'F4'],
      [21.5, 'F5', 0.5, 0.88],
      [22.0, 'Bb5', 1.0, 0.94, 'D5'],
      [23.0, 'A5', 1.0, 0.90],
      [24.0, 'G5', 1.0, 0.92, 'Bb4'],
      [25.0, 'F5', 0.5, 0.88],
      [25.5, 'E5', 0.5, 0.88],
      [26.0, 'D5', 1.0, 0.90, 'G4'],
      [27.0, 'Bb4', 1.0, 0.88],
      [28.0, 'A5', 2.0, 0.96, 'C#5'],
    ],
    0.90,
    false,
    true
  );
  // Rapid fiery 16th-note A7 arpeggio storm surge into IV-B!
  playSweep(c + 30.0, ['A3', 'C#4', 'E4', 'G4', 'A4', 'C#5', 'E5', 'G5'], 0.25, 1.5, 0.78, 0.94);
  c += 32;

  // IV-B: Relentless chromatic awakening & monumental buildup (beats 160..200)
  playLH(c + 0, 'Dm_deep', 4, 'storm', 0.82);
  playLH(c + 4, 'Bb', 4, 'storm', 0.82);
  playLH(c + 8, 'Gm', 4, 'storm', 0.84);
  playLH(c + 12, 'A7', 4, 'storm', 0.86);
  // Heroic chromatic climbing bassline: Bb -> Bdim7 -> C -> C#dim7 -> A7sus4 -> A7 (colossal dominant!)
  playLH(c + 16, 'Bb', 4, 'storm', 0.86);
  playLH(c + 20, 'Bdim7', 4, 'storm', 0.88);
  playLH(c + 24, 'C', 4, 'storm', 0.90);
  playLH(c + 28, 'C#dim7', 4, 'storm', 0.92);
  // 2-bar grand suspension & dramatic pause before D Major sunrise (beats 192..200)
  playLH(c + 32, 'A7sus4', 4, 'maestoso', 0.88);
  playLH(c + 36, 'A7', 4, 'maestoso', 0.92);
  addNote(c + 36.0, 'A0', 3.8, 0.96);

  // Fiery 16th-note toccata waves over Dm -> Bb -> Gm -> A7
  const stormWave = (start: number, chordTones: string[], vel: number) => {
    for (let i = 0; i < 16; i++) {
      const p = chordTones[i % chordTones.length];
      const accent = i % 4 === 0 ? 0.08 : 0;
      addNote(start + i * 0.25, p, 0.35, vel + accent);
    }
  };
  stormWave(c + 0, ['D5', 'A5', 'F5', 'A5', 'D6', 'A5', 'F5', 'D5'], 0.82);
  stormWave(c + 4, ['D5', 'Bb5', 'F5', 'Bb5', 'D6', 'Bb5', 'F5', 'D5'], 0.84);
  stormWave(c + 8, ['D5', 'Bb5', 'G5', 'Bb5', 'D6', 'Bb5', 'G5', 'D5'], 0.86);
  stormWave(c + 12, ['C#5', 'A5', 'E5', 'A5', 'C#6', 'A5', 'G5', 'E5'], 0.88);

  // Colossal rising octave fanfare climbing chromatically toward the D-Major dawn!
  playRH(
    c + 16,
    [
      [0.0, 'D5', 1.5, 0.88, 'F4'],
      [1.5, 'E5', 0.5, 0.86],
      [2.0, 'F5', 1.0, 0.90, 'Bb4'],
      [3.0, 'Bb5', 1.0, 0.92, 'D5'],
      [4.0, 'B5', 1.5, 0.94, 'F5'],
      [5.5, 'A5', 0.5, 0.88],
      [6.0, 'Ab5', 1.0, 0.90, 'D5'],
      [7.0, 'F5', 1.0, 0.88],
      [8.0, 'G5', 1.5, 0.94, 'C5'],
      [9.5, 'A5', 0.5, 0.90],
      [10.0, 'C6', 1.0, 0.96, 'E5'],
      [11.0, 'G5', 1.0, 0.92],
      [12.0, 'Bb5', 1.5, 0.96, 'E5'],
      [13.5, 'A5', 0.5, 0.92],
      [14.0, 'G5', 1.0, 0.94, 'C#5'],
      [15.0, 'E5', 1.0, 0.94],
      // Grand Maestoso suspension chords
      [16.0, 'D6', 3.5, 0.94, 'G5'],
      [20.0, 'C#6', 2.0, 0.96, 'G5'],
    ],
    0.92,
    false,
    true
  );
  // Sweeping golden ascent directly into the D-Major Apotheosis!
  playSweep(c + 38.0, ['A3', 'C#4', 'E4', 'G4', 'A4', 'C#5', 'E5', 'A5'], 0.25, 2.0, 0.78, 0.96);
  c += 40;

  // ============================================================================
  // MOVEMENT V: 加冕 · 宏伟终章 (Apotheosis in Radiant D Major! — Bars 51–66, Beats 200..264)
  // The Heroic Main Theme returns TRANSFIGURED in blindingly glorious D Major,
  // spanning 6 full octaves (D1 bass thunder -> A6/D7 starlight) with orchestral majesty!
  // ============================================================================
  // V-A: First radiant D Major Maestoso statement (beats 200..232)
  playLH(c + 0, 'D_epic', 4, 'maestoso', 0.80);
  playLH(c + 4, 'Bm7', 4, 'maestoso', 0.78);
  playLH(c + 8, 'Gmaj7', 4, 'maestoso', 0.80);
  playLH(c + 12, 'A', 4, 'maestoso', 0.80);
  playLH(c + 16, 'D/F#', 4, 'maestoso', 0.82);
  playLH(c + 20, 'G', 2, 'maestoso', 0.82);
  playLH(c + 22, 'Em7', 2, 'maestoso', 0.82);
  playLH(c + 24, 'D/A', 2, 'maestoso', 0.84);
  playLH(c + 26, 'A7', 2, 'maestoso', 0.86);
  playLH(c + 28, 'D_epic', 4, 'maestoso', 0.84);

  playRH(
    c,
    [
      // Transfigured Heroic Theme in D Major! (F# shines like sunrise!)
      [0.0, 'D5', 1.5, 0.92, 'A4'],
      [1.5, 'E5', 0.5, 0.88],
      [2.0, 'F#5', 1.0, 0.94, 'A4'],
      [3.0, 'A5', 1.0, 0.96, 'D5'],
      [4.0, 'G5', 1.5, 0.94, 'D5'],
      [5.5, 'F#5', 0.5, 0.88],
      [6.0, 'D5', 2.0, 0.90, 'B4'],
      [8.0, 'B4', 1.5, 0.88, 'G4'],
      [9.5, 'D5', 0.5, 0.86],
      [10.0, 'F#5', 1.0, 0.92, 'B4'],
      [11.0, 'A5', 1.0, 0.94, 'D5'],
      [12.0, 'G5', 1.0, 0.92, 'C#5'],
      [13.0, 'F#5', 1.0, 0.90, 'C#5'],
      [14.0, 'E5', 2.0, 0.90, 'A4'],

      // Second phrase climbing to triumphant B5 summit!
      [16.0, 'D5', 1.5, 0.92, 'A4'],
      [17.5, 'E5', 0.5, 0.88],
      [18.0, 'F#5', 1.0, 0.94, 'A4'],
      [19.0, 'A5', 1.0, 0.96, 'D5'],
      [20.0, 'B5', 1.5, 0.97, 'D5'],
      [21.5, 'A5', 0.5, 0.90],
      [22.0, 'G5', 1.0, 0.92, 'B4'],
      [23.0, 'E5', 1.0, 0.88],
      [24.0, 'F#5', 1.5, 0.94, 'A4'],
      [25.5, 'G5', 0.5, 0.90],
      [26.0, 'A5', 1.0, 0.96, 'C#5'],
      [27.0, 'E5', 1.0, 0.92],
      [28.0, 'D5', 2.5, 0.94, 'A4'],
    ],
    0.92,
    true,
    false
  );
  // Glorious golden harp cascade spanning 4 octaves into the Grand Summit V-B!
  playSweep(c + 30.0, ['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6', 'F#6'], 0.25, 2.5, 0.72, 0.94);
  c += 32;

  // V-B: Grand Celestial Summit (beats 232..264) — Canon/High Octave Coronation!
  playLH(c + 0, 'G', 4, 'maestoso', 0.84);
  playLH(c + 4, 'A', 4, 'maestoso', 0.84);
  playLH(c + 8, 'F#m7', 4, 'maestoso', 0.84);
  playLH(c + 12, 'Bm7', 4, 'maestoso', 0.84);
  playLH(c + 16, 'G', 4, 'maestoso', 0.86);
  playLH(c + 20, 'A', 4, 'maestoso', 0.88);
  playLH(c + 24, 'D_epic', 4, 'maestoso', 0.86);
  playLH(c + 28, 'D_epic', 4, 'cathedral', 0.76);

  playRH(
    c,
    [
      // Soaring high-altitude orchestral coronation
      [0.0, 'B5', 1.5, 0.95, 'D5'],
      [1.5, 'A5', 0.5, 0.90],
      [2.0, 'G5', 1.0, 0.92, 'D5'],
      [3.0, 'B5', 1.0, 0.94, 'G5'],
      [4.0, 'A5', 1.5, 0.96, 'E5'],
      [5.5, 'G5', 0.5, 0.90],
      [6.0, 'F#5', 1.0, 0.92, 'C#5'],
      [7.0, 'E5', 1.0, 0.90],
      [8.0, 'A5', 1.5, 0.96, 'C#5'],
      [9.5, 'B5', 0.5, 0.92],
      [10.0, 'C#6', 1.0, 0.96, 'F#5'],
      [11.0, 'A5', 1.0, 0.92],
      [12.0, 'F#5', 1.5, 0.94, 'D5'],
      [13.5, 'E5', 0.5, 0.88],
      [14.0, 'D5', 2.0, 0.92, 'B4'],

      // Final heroic crest climbing to crystalline D7!
      [16.0, 'B5', 1.5, 0.96, 'G5'],
      [17.5, 'C#6', 0.5, 0.94],
      [18.0, 'D6', 1.0, 0.97, 'G5'],
      [19.0, 'B5', 1.0, 0.94],
      [20.0, 'A5', 1.5, 0.96, 'E5'],
      [21.5, 'B5', 0.5, 0.94],
      [22.0, 'C#6', 1.0, 0.97, 'A5'],
      [23.0, 'E6', 1.0, 0.97, 'A5'],
      [24.0, 'D6', 4.0, 0.97, 'F#5'],
    ],
    0.94,
    true,
    false
  );
  // Starry high shimmer cascading gently downward from D7 into the peaceful Epilogue!
  playSweep(c + 28.0, ['D7', 'A6', 'F#6', 'D6', 'A5', 'F#5', 'D5', 'A4'], 0.45, 3.6, 0.78, 0.52);
  c += 32;

  // ============================================================================
  // MOVEMENT VI: 回响 · 星穹永昼 (Eternal Horizon — Bars 67–74, Beats 264..296, rit.)
  // Serene starry high-register farewell echoing the opening theme in peaceful D Major
  // ============================================================================
  playLH(c + 0, 'Gmaj7', 4, 'celestial', 0.52);
  playLH(c + 4, 'D/F#', 4, 'celestial', 0.50);
  playLH(c + 8, 'Em7', 4, 'celestial', 0.48);
  playLH(c + 12, 'Dmaj9', 4, 'celestial', 0.48);
  playLH(c + 16, 'Gmaj7', 4, 'celestial', 0.44);
  playLH(c + 20, 'A7sus4', 2, 'celestial', 0.42);
  playLH(c + 22, 'A', 2, 'celestial', 0.40);
  // Colossal peaceful 6-octave final D Major cathedral chord!
  pedalSpan(c + 24, 10);
  playSweep(
    c + 24,
    ['D1', 'A1', 'D2', 'A2', 'F#3', 'D4', 'A4', 'F#5', 'A5', 'D6'],
    0.16,
    8.5,
    0.58,
    0.44
  );

  playRH(
    c,
    [
      // Whispered starry echo of the Main Theme
      [0.0, 'D6', 1.5, 0.62, 'B5'],
      [1.5, 'E6', 0.5, 0.58],
      [2.0, 'F#6', 1.0, 0.64, 'A5'],
      [3.0, 'A6', 1.0, 0.66],
      [4.0, 'G6', 1.5, 0.62, 'D6'],
      [5.5, 'F#6', 0.5, 0.56],
      [6.0, 'D6', 2.0, 0.58, 'A5'],

      [8.0, 'B5', 1.5, 0.56, 'G5'],
      [9.5, 'D6', 0.5, 0.54],
      [10.0, 'F#6', 1.0, 0.58],
      [11.0, 'E6', 1.0, 0.54],
      [12.0, 'D6', 3.5, 0.56, 'F#5'],

      // Distant glowing embers
      [16.0, 'B5', 1.5, 0.52, 'D5'],
      [17.5, 'A5', 0.5, 0.48],
      [18.0, 'G5', 1.0, 0.48],
      [19.0, 'F#5', 1.0, 0.46],
      [20.0, 'E5', 2.0, 0.48, 'A4'],
      [22.0, 'F#5', 1.8, 0.44, 'A4'],
      // Final starlight diamond high above the cathedral chord
      [27.5, 'F#6', 4.5, 0.42],
      [29.0, 'A6', 4.0, 0.38],
      [30.5, 'D7', 4.5, 0.40],
    ],
    0.54
  );
  c += 32;

  // Lift sustain gently after long cathedral hall ring-out
  sustain.push({ time: beatToSec(c) + 4.0, down: false });

  notes.sort((a, b) => a.time - b.time);
  sustain.sort((a, b) => a.time - b.time);

  return {
    id: 'astral-chronicle',
    title: '星穹纪元（原创）',
    subtitle: '原创宏大叙事交响钢琴曲 · d小调转D大调',
    notes,
    sustain,
  };
}
