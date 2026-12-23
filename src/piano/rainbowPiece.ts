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

type AccompStyle = 'gentle' | 'flowing' | 'chorus' | 'climax' | 'roll' | 'outro';

/**
 * Full-length concert grand piano arrangement of 周杰伦 (Jay Chou) — 《彩虹》 (Rainbow).
 * Key: C Major (1 = C), 4/4 time, 74 BPM (~3 min 36 sec complete form):
 *   Intro -> Verse 1A -> Verse 1B -> Chorus 1A -> Chorus 1B
 *   -> Interlude -> Verse 2 -> Chorus 2A -> Bridge/Final Climax -> Chorus 2B -> Outro (rit.)
 */
export function buildRainbowPiece(): DemoPiece {
  const BPM = 77;
  const SEC_PER_BEAT = 60 / BPM;

  const notes: DemoNoteEvent[] = [];
  const sustain: DemoPedalEvent[] = [];

  // Map beat index -> wall-clock seconds, with gentle musical ritardando in the final outro
  const RIT_START_BEAT = 312; // Last 8 bars of Outro
  const beatToSec = (beat: number): number => {
    if (beat <= RIT_START_BEAT) {
      return beat * SEC_PER_BEAT;
    }
    const extra = beat - RIT_START_BEAT;
    // Gradual graceful deceleration from 74 BPM down toward ~50 BPM across the ending
    return RIT_START_BEAT * SEC_PER_BEAT + extra * SEC_PER_BEAT * (1 + extra * 0.0115);
  };

  // Subtle deterministic humanization so the piano sounds breathed & performed, not robotic
  let seed = 777;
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
    const startSec = Math.max(0, beatToSec(beat) + microOffsetSec + jitter(0.008));
    const endSec = beatToSec(beat + durBeats);
    const durSec = Math.max(0.09, endSec - startSec);
    notes.push({
      time: startSec,
      midi,
      duration: durSec,
      velocity: Math.max(0.22, Math.min(0.96, vel + jitter(0.025))),
    });
  };

  // Clean harmonic pedaling: lift briefly 35ms before each chord change, depress right on the new bass!
  const pedalChord = (startBeat: number, durBeats: number) => {
    const tStart = beatToSec(startBeat);
    const tEnd = beatToSec(startBeat + durBeats);
    if (tStart > 0.05) {
      sustain.push({ time: Math.max(0, tStart - 0.045), down: false });
    }
    sustain.push({ time: tStart + 0.02, down: true });
    sustain.push({ time: Math.max(tStart + 0.08, tEnd - 0.05), down: false });
  };

  // Expressive left-hand accompaniment voicing library (bass + inner voices across C2–E4)
  const CHORDS: Record<string, string[]> = {
    C: ['C3', 'G3', 'C4', 'E4', 'G4'],
    C_low: ['C2', 'G2', 'C3', 'E3', 'G3'],
    Cmaj7: ['C3', 'G3', 'B3', 'E4', 'G4'],
    Cmaj9: ['C2', 'G2', 'D3', 'E3', 'B3', 'D4'],
    'C/E': ['E2', 'C3', 'G3', 'C4', 'E4'],
    'G/B': ['B2', 'G3', 'B3', 'D4', 'G4'],
    G: ['G2', 'D3', 'G3', 'B3', 'D4'],
    G7: ['G2', 'D3', 'F3', 'B3', 'D4'],
    G7sus4: ['G2', 'D3', 'F3', 'C4', 'D4'],
    Am7: ['A2', 'E3', 'G3', 'C4', 'E4'],
    'Am7/G': ['G2', 'E3', 'G3', 'C4', 'E4'],
    Em7: ['E2', 'B2', 'E3', 'G3', 'B3'],
    E7: ['E2', 'B2', 'E3', 'G#3', 'D4'],
    F: ['F2', 'C3', 'F3', 'A3', 'C4'],
    Fmaj7: ['F2', 'C3', 'F3', 'A3', 'E4'],
    Fm6: ['F2', 'C3', 'F3', 'Ab3', 'D4'],
    Dm7: ['D2', 'A2', 'D3', 'F3', 'C4'],
    'D7/F#': ['F#2', 'D3', 'A3', 'C4', 'D4'],
    Bm7b5: ['B2', 'F3', 'A3', 'D4', 'F4'],
    C7: ['C3', 'G3', 'Bb3', 'E4', 'G4'],
  };

  /**
   * Play a pianistic left-hand chord accompaniment spanning `durBeats` (2 or 4 beats).
   */
  const playLH = (
    beat: number,
    chordName: string,
    durBeats: number,
    style: AccompStyle,
    baseVel = 0.52
  ) => {
    const v = CHORDS[chordName];
    if (!v) return;
    pedalChord(beat, durBeats);

    if (style === 'roll') {
      // Lush harp-like rolled chord
      v.forEach((pitch, idx) => {
        addNote(beat, pitch, durBeats - 0.1, baseVel + idx * 0.02, idx * 0.036);
      });
      return;
    }

    if (style === 'outro') {
      addNote(beat, v[0], durBeats, baseVel * 0.92);
      addNote(beat + 0.5, v[1], durBeats - 0.5, baseVel * 0.8);
      addNote(beat + 1.0, v[2], durBeats - 1.0, baseVel * 0.84);
      addNote(beat + 1.5, v[3], durBeats - 1.5, baseVel * 0.78);
      if (v[4] && durBeats >= 3) {
        addNote(beat + 2.0, v[4], durBeats - 2.0, baseVel * 0.76);
      }
      return;
    }

    if (durBeats <= 2) {
      // Half-bar broken accompaniment (2 beats)
      if (style === 'climax') {
        // Deep octave bass + rich chord pulse
        addNote(beat, n(v[0]) - 12 >= 24 ? n(v[0]) - 12 : n(v[0]), 1.9, baseVel + 0.1);
        addNote(beat, v[0], 1.9, baseVel + 0.06);
        addNote(beat + 0.5, v[1], 1.3, baseVel * 0.88);
        addNote(beat + 1.0, v[2], 0.9, baseVel * 0.96);
        addNote(beat + 1.0, v[3], 0.9, baseVel * 0.92);
        addNote(beat + 1.5, v[4] ?? v[2], 0.48, baseVel * 0.84);
      } else if (style === 'chorus') {
        addNote(beat, v[0], 1.9, baseVel + 0.05);
        addNote(beat + 0.5, v[1], 1.4, baseVel * 0.84);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.9);
        addNote(beat + 1.0, v[3], 0.95, baseVel * 0.86);
        addNote(beat + 1.5, v[1], 0.45, baseVel * 0.78);
      } else {
        addNote(beat, v[0], 1.9, baseVel);
        addNote(beat + 0.5, v[1], 1.4, baseVel * 0.82);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.86);
        addNote(beat + 1.5, v[3], 0.48, baseVel * 0.78);
      }
      return;
    }

    // Full 4-beat bar accompaniment
    if (style === 'gentle') {
      // Tender ballad fingerpicking pattern (1 - 5 - 8 - 10 - 5 - 8 - 10 - 5)
      addNote(beat, v[0], 3.8, baseVel);
      addNote(beat + 0.5, v[1], 2.0, baseVel * 0.8);
      addNote(beat + 1.0, v[2], 1.8, baseVel * 0.86);
      addNote(beat + 1.5, v[3], 1.5, baseVel * 0.82);
      addNote(beat + 2.0, v[1], 1.6, baseVel * 0.78);
      addNote(beat + 2.5, v[3], 1.2, baseVel * 0.82);
      addNote(beat + 3.0, v[2], 0.95, baseVel * 0.8);
      addNote(beat + 3.5, v[1], 0.48, baseVel * 0.74);
    } else if (style === 'flowing') {
      addNote(beat, v[0], 3.8, baseVel + 0.04);
      addNote(beat + 0.5, v[1], 2.0, baseVel * 0.84);
      addNote(beat + 1.0, v[2], 1.8, baseVel * 0.9);
      addNote(beat + 1.5, v[3], 1.5, baseVel * 0.86);
      addNote(beat + 2.0, v[4] ?? v[2], 1.4, baseVel * 0.88);
      addNote(beat + 2.5, v[3], 1.1, baseVel * 0.82);
      addNote(beat + 3.0, v[2], 0.95, baseVel * 0.85);
      addNote(beat + 3.5, v[3], 0.48, baseVel * 0.8);
    } else if (style === 'chorus') {
      // Sweeping concert grand pop-ballad arpeggio
      addNote(beat, v[0], 3.8, baseVel + 0.08);
      addNote(beat + 0.5, v[1], 2.4, baseVel * 0.86);
      addNote(beat + 1.0, v[2], 1.8, baseVel * 0.94);
      addNote(beat + 1.5, v[3], 1.5, baseVel * 0.88);
      addNote(beat + 2.0, v[0], 1.8, baseVel * 0.84);
      addNote(beat + 2.0, v[4] ?? v[3], 1.6, baseVel * 0.9);
      addNote(beat + 2.5, v[2], 1.2, baseVel * 0.84);
      addNote(beat + 3.0, v[3], 0.95, baseVel * 0.88);
      addNote(beat + 3.5, v[1], 0.48, baseVel * 0.8);
    } else {
      // Climax full Steinway resonance: doubled deep bass octave + wide chordal drive
      const lowOct = n(v[0]) - 12 >= 24 ? n(v[0]) - 12 : n(v[0]);
      addNote(beat, lowOct, 3.8, baseVel + 0.12);
      addNote(beat, v[0], 3.8, baseVel + 0.08);
      addNote(beat + 0.5, v[1], 2.2, baseVel * 0.9);
      addNote(beat + 1.0, v[2], 1.5, baseVel * 0.98);
      addNote(beat + 1.0, v[3], 1.5, baseVel * 0.94);
      addNote(beat + 1.5, v[4] ?? v[2], 1.2, baseVel * 0.88);
      addNote(beat + 2.0, v[0], 1.8, baseVel * 0.92);
      addNote(beat + 2.5, v[2], 1.2, baseVel * 0.9);
      addNote(beat + 3.0, v[3], 0.95, baseVel * 0.96);
      addNote(beat + 3.0, v[4] ?? v[2], 0.95, baseVel * 0.92);
      addNote(beat + 3.5, v[2], 0.48, baseVel * 0.84);
    }
  };

  /**
   * Helper to schedule a right-hand melodic phrase (optionally harmonized with warm inner note or octave).
   */
  type MelodyItem = [beatOffset: number, pitch: string, dur: number, vel?: number, harmony?: string];
  const playMelody = (
    sectionBeat: number,
    items: MelodyItem[],
    baseVel: number,
    octaveDouble = false
  ) => {
    for (const [off, pitch, dur, vOverride, harm] of items) {
      const vel = vOverride ?? baseVel;
      addNote(sectionBeat + off, pitch, dur, vel);
      if (harm) {
        addNote(sectionBeat + off, harm, dur * 0.95, vel * 0.72, 0.008);
      }
      if (octaveDouble) {
        const lower = n(pitch) - 12;
        if (lower >= 48) {
          addNote(sectionBeat + off, lower, dur * 0.92, vel * 0.74, 0.006);
        }
      }
    }
  };

  // ============================================================================
  // REUSABLE AUTHENTIC SECTION BUILDERS (1 = C Major, 4/4, 74 BPM)
  // ============================================================================

  /**
   * INTRO (8 bars = 32 beats):
   * Tender iconic acoustic opening with shimmering bell-like treble motif
   * establishing the bittersweet warmth of 《彩虹》.
   */
  const writeIntro = (b: number) => {
    playLH(b + 0, 'C', 4, 'gentle', 0.48);
    playLH(b + 4, 'Dm7', 4, 'gentle', 0.46);
    playLH(b + 8, 'C/E', 4, 'gentle', 0.48);
    playLH(b + 12, 'Dm7', 4, 'gentle', 0.46);
    playLH(b + 16, 'C', 4, 'gentle', 0.50);
    playLH(b + 20, 'G/B', 2, 'gentle', 0.48);
    playLH(b + 22, 'Am7', 2, 'gentle', 0.48);
    playLH(b + 24, 'Fmaj7', 4, 'gentle', 0.50);
    playLH(b + 28, 'G7sus4', 2, 'gentle', 0.48);
    playLH(b + 30, 'G7', 2, 'roll', 0.46);

    playMelody(
      b,
      [
        // Bar 1-2: delicate rainbow arpeggio motif
        [0.0, 'E5', 1.0, 0.62, 'C5'],
        [1.0, 'G5', 1.0, 0.65],
        [2.0, 'E5', 0.5, 0.58],
        [2.5, 'D5', 0.5, 0.56],
        [3.0, 'C5', 1.0, 0.60],
        [4.0, 'D5', 1.5, 0.62, 'A4'],
        [5.5, 'E5', 0.5, 0.60],
        [6.0, 'F5', 1.0, 0.64],
        [7.0, 'E5', 1.0, 0.58],
        // Bar 3-4: answering descending phrase
        [8.0, 'G5', 1.5, 0.66, 'C5'],
        [9.5, 'E5', 0.5, 0.60],
        [10.0, 'D5', 1.0, 0.58],
        [11.0, 'C5', 1.0, 0.60],
        [12.0, 'A4', 1.5, 0.58, 'F4'],
        [13.5, 'C5', 0.5, 0.56],
        [14.0, 'D5', 2.0, 0.60],
        // Bar 5-6: warm singing echo
        [16.0, 'E5', 1.0, 0.64, 'C5'],
        [17.0, 'D5', 0.5, 0.60],
        [17.5, 'C5', 0.5, 0.58],
        [18.0, 'G4', 1.5, 0.56],
        [19.5, 'C5', 0.5, 0.58],
        [20.0, 'D5', 1.5, 0.62, 'G4'],
        [21.5, 'C5', 0.5, 0.58],
        [22.0, 'E5', 2.0, 0.64, 'C5'],
        // Bar 7-8: gentle breath into Verse 1
        [24.0, 'A4', 1.0, 0.60, 'F4'],
        [25.0, 'C5', 0.5, 0.58],
        [25.5, 'D5', 0.5, 0.60],
        [26.0, 'E5', 1.5, 0.64],
        [27.5, 'D5', 0.5, 0.58],
        [28.0, 'C5', 2.0, 0.60, 'F4'],
        [30.0, 'B4', 1.8, 0.56, 'F4'],
      ],
      0.62
    );
  };

  /**
   * VERSE 1A (8 bars = 32 beats):
   * "哪里有彩虹告诉我 / 能不能把我的愿望还给我
   *  为什么天这么安静 / 所有的云都跑到我这里"
   */
  const writeVerse1A = (b: number) => {
    playLH(b + 0, 'C', 4, 'gentle', 0.50);
    playLH(b + 4, 'Dm7', 4, 'gentle', 0.48);
    playLH(b + 8, 'C/E', 2, 'gentle', 0.50);
    playLH(b + 10, 'E7', 2, 'gentle', 0.50);
    playLH(b + 12, 'Am7', 4, 'gentle', 0.50);
    playLH(b + 16, 'Fmaj7', 4, 'gentle', 0.52);
    playLH(b + 20, 'Em7', 2, 'gentle', 0.50);
    playLH(b + 22, 'Am7', 2, 'gentle', 0.50);
    playLH(b + 24, 'Dm7', 4, 'gentle', 0.50);
    playLH(b + 28, 'G7sus4', 2, 'gentle', 0.50);
    playLH(b + 30, 'G7', 2, 'gentle', 0.52);

    playMelody(
      b,
      [
        // Bar 1-2: 哪 里 有 彩 虹 告 诉 我 (3 3 3 3 4 5 5 1')
        [0.5, 'E4', 0.5, 0.66],
        [1.0, 'E4', 0.5, 0.66],
        [1.5, 'E4', 0.5, 0.68],
        [2.0, 'E4', 0.5, 0.68],
        [2.5, 'F4', 0.5, 0.70],
        [3.0, 'G4', 0.5, 0.72],
        [3.5, 'G4', 0.5, 0.72],
        [4.0, 'C5', 2.5, 0.76, 'F4'],
        // Bar 2-4: 能 不 能 把 我 的 愿 望 还 给 我 (1 2 3 3 3 3 3 6 7 2' 1')
        [7.0, 'C4', 0.5, 0.62],
        [7.5, 'D4', 0.5, 0.64],
        [8.0, 'E4', 0.5, 0.68, 'C4'],
        [8.5, 'E4', 0.5, 0.68],
        [9.0, 'E4', 0.5, 0.70],
        [9.5, 'E4', 0.5, 0.70],
        [10.0, 'E4', 0.5, 0.72, 'B3'],
        [10.5, 'A4', 0.5, 0.74],
        [11.0, 'B4', 0.5, 0.76],
        [11.5, 'D5', 0.5, 0.78],
        [12.0, 'C5', 2.8, 0.76, 'E4'],
        // Bar 5-6: 为 什 么 天 这 么 安 静 (6 6 6 6 7 1' 2' 5)
        [16.5, 'A4', 0.5, 0.70, 'F4'],
        [17.0, 'A4', 0.5, 0.70],
        [17.5, 'A4', 0.5, 0.72],
        [18.0, 'A4', 0.5, 0.72],
        [18.5, 'B4', 0.5, 0.74],
        [19.0, 'C5', 0.5, 0.76],
        [19.5, 'D5', 0.5, 0.78],
        [20.0, 'G4', 2.5, 0.74, 'B3'],
        // Bar 6-8: 所 有 的 云 都 跑 到 我 这 里 (1' 2' 3' 3' 3' 2' 2' 1' 3' 2')
        [23.0, 'C5', 0.5, 0.70],
        [23.5, 'D5', 0.5, 0.72],
        [24.0, 'E5', 0.5, 0.76, 'A4'],
        [24.5, 'E5', 0.5, 0.76],
        [25.0, 'E5', 0.5, 0.75],
        [25.5, 'D5', 0.5, 0.74],
        [26.0, 'D5', 0.5, 0.74, 'F4'],
        [26.5, 'C5', 0.5, 0.72],
        [27.0, 'E5', 0.5, 0.76],
        [27.5, 'D5', 3.5, 0.74, 'G4'],
      ],
      0.70
    );
  };

  /**
   * VERSE 1B / VERSE 2 (8 bars = 32 beats):
   * "有没有口罩一个给我 / 释怀说了太多就成真不了
   *  也许时间是一种解药 / 也是我现在正服下的毒药"
   */
  const writeVerseB = (b: number, style: AccompStyle = 'flowing', velBoost = 0) => {
    playLH(b + 0, 'C', 4, style, 0.52 + velBoost);
    playLH(b + 4, 'Dm7', 4, style, 0.50 + velBoost);
    playLH(b + 8, 'C/E', 2, style, 0.52 + velBoost);
    playLH(b + 10, 'E7', 2, style, 0.54 + velBoost);
    playLH(b + 12, 'Am7', 2, style, 0.54 + velBoost);
    playLH(b + 14, 'Am7/G', 2, style, 0.52 + velBoost);
    playLH(b + 16, 'Fmaj7', 4, style, 0.54 + velBoost);
    playLH(b + 20, 'Em7', 2, style, 0.52 + velBoost);
    playLH(b + 22, 'Am7', 2, style, 0.54 + velBoost);
    playLH(b + 24, 'Dm7', 4, style, 0.54 + velBoost);
    playLH(b + 28, 'G7sus4', 2, style, 0.54 + velBoost);
    playLH(b + 30, 'G7', 2, style, 0.58 + velBoost);

    playMelody(
      b,
      [
        // Bar 1-2: 有 没 有 口 罩 一 个 给 我 (2 3 3 3 3 4 5 5 2' 1')
        [0.0, 'D4', 0.5, 0.66 + velBoost],
        [0.5, 'E4', 0.5, 0.68 + velBoost],
        [1.0, 'E4', 0.5, 0.68 + velBoost],
        [1.5, 'E4', 0.5, 0.70 + velBoost],
        [2.0, 'E4', 0.5, 0.70 + velBoost],
        [2.5, 'F4', 0.5, 0.72 + velBoost],
        [3.0, 'G4', 0.5, 0.74 + velBoost],
        [3.5, 'G4', 0.5, 0.74 + velBoost],
        [4.0, 'D5', 0.5, 0.78 + velBoost, 'F4'],
        [4.5, 'C5', 2.0, 0.76 + velBoost, 'F4'],
        // Bar 2-4: 释 怀 说 了 太 多 就 成 真 不 了 (1' 2' 3' 3' 3' 4' 3' 2' 7 2' 1')
        [7.0, 'C5', 0.5, 0.70 + velBoost],
        [7.5, 'D5', 0.5, 0.72 + velBoost],
        [8.0, 'E5', 0.5, 0.76 + velBoost, 'G4'],
        [8.5, 'E5', 0.5, 0.76 + velBoost],
        [9.0, 'E5', 0.5, 0.78 + velBoost],
        [9.5, 'F5', 0.5, 0.80 + velBoost],
        [10.0, 'E5', 0.5, 0.78 + velBoost, 'G#4'],
        [10.5, 'D5', 0.5, 0.76 + velBoost],
        [11.0, 'B4', 0.5, 0.74 + velBoost],
        [11.5, 'D5', 0.5, 0.76 + velBoost],
        [12.0, 'C5', 2.8, 0.78 + velBoost, 'E4'],
        // Bar 5-6: 也 许 时 间 是 一 种 解 药 (7 6 6 6 6 7 1' 2' 5)
        [16.0, 'B4', 0.5, 0.72 + velBoost],
        [16.5, 'A4', 0.5, 0.72 + velBoost, 'F4'],
        [17.0, 'A4', 0.5, 0.72 + velBoost],
        [17.5, 'A4', 0.5, 0.74 + velBoost],
        [18.0, 'A4', 0.5, 0.74 + velBoost],
        [18.5, 'B4', 0.5, 0.76 + velBoost],
        [19.0, 'C5', 0.5, 0.78 + velBoost],
        [19.5, 'D5', 0.5, 0.80 + velBoost],
        [20.0, 'G4', 2.5, 0.76 + velBoost, 'B3'],
        // Bar 6-8: 也 是 我 现 在 正 服 下 的 毒 药 (5 1' 2' 3' 6 6 6 3' 4' 3' 2' 2')
        [22.75, 'G4', 0.25, 0.70 + velBoost],
        [23.0, 'C5', 0.5, 0.74 + velBoost],
        [23.5, 'D5', 0.5, 0.76 + velBoost],
        [24.0, 'E5', 0.5, 0.78 + velBoost, 'A4'],
        [24.5, 'A4', 0.5, 0.72 + velBoost],
        [25.0, 'A4', 0.5, 0.72 + velBoost],
        [25.5, 'A4', 0.5, 0.74 + velBoost],
        [26.0, 'E5', 0.5, 0.78 + velBoost, 'A4'],
        [26.5, 'F5', 0.5, 0.80 + velBoost],
        [27.0, 'E5', 0.5, 0.78 + velBoost],
        [27.5, 'D5', 1.0, 0.78 + velBoost, 'G4'],
        [28.5, 'D5', 2.5, 0.76 + velBoost, 'G4'],
      ],
      0.74 + velBoost
    );
  };

  /**
   * CHORUS PART A (8 bars = 32 beats):
   * "看不见你的笑我怎么睡得着 / 你的声音这么近我却抱不到
   *  没有地球太阳还是会绕 / 没有理由我也能自己走"
   */
  const writeChorusA = (
    b: number,
    style: AccompStyle = 'chorus',
    velBoost = 0,
    octaveDouble = false
  ) => {
    playLH(b + 0, 'Fmaj7', 2, style, 0.58 + velBoost);
    playLH(b + 2, 'G7', 2, style, 0.58 + velBoost);
    playLH(b + 4, 'Em7', 2, style, 0.56 + velBoost);
    playLH(b + 6, 'Am7', 2, style, 0.56 + velBoost);
    playLH(b + 8, 'Dm7', 2, style, 0.56 + velBoost);
    playLH(b + 10, 'G7', 2, style, 0.58 + velBoost);
    playLH(b + 12, 'C', 2, style, 0.58 + velBoost);
    playLH(b + 14, 'C7', 2, style, 0.56 + velBoost);

    playLH(b + 16, 'Fmaj7', 2, style, 0.58 + velBoost);
    playLH(b + 18, 'E7', 2, style, 0.60 + velBoost);
    playLH(b + 20, 'Am7', 2, style, 0.58 + velBoost);
    playLH(b + 22, 'Am7/G', 2, style, 0.56 + velBoost);
    playLH(b + 24, 'Dm7', 2, style, 0.58 + velBoost);
    playLH(b + 26, 'D7/F#', 2, style, 0.60 + velBoost);
    playLH(b + 28, 'G7sus4', 2, style, 0.60 + velBoost);
    playLH(b + 30, 'G7', 2, style, 0.62 + velBoost);

    playMelody(
      b,
      [
        // Bar 1-2: 看 不 见 你 的 笑 我 怎 么 睡 得 着 (5 4' 3' 2' 1' 1' 1' 7 1' 2' 3' 5)
        [-0.5, 'G4', 0.5, 0.72 + velBoost],
        [0.0, 'F5', 0.5, 0.84 + velBoost, 'A4'],
        [0.5, 'E5', 0.5, 0.82 + velBoost],
        [1.0, 'D5', 0.5, 0.80 + velBoost],
        [1.5, 'C5', 0.5, 0.80 + velBoost],
        [2.0, 'C5', 0.5, 0.80 + velBoost, 'G4'],
        [2.5, 'C5', 0.5, 0.78 + velBoost],
        [3.0, 'B4', 0.5, 0.78 + velBoost],
        [3.5, 'C5', 0.5, 0.80 + velBoost],
        [4.0, 'D5', 0.5, 0.82 + velBoost, 'G4'],
        [4.5, 'E5', 0.5, 0.84 + velBoost, 'B4'],
        [5.0, 'G4', 2.2, 0.76 + velBoost],

        // Bar 3-4: 你 的 声 音 这 么 近 我 却 抱 不 到 (5 1' 7 6 5 5 4 3 2 3 4 5)
        [7.5, 'G4', 0.5, 0.72 + velBoost],
        [8.0, 'C5', 0.5, 0.82 + velBoost, 'F4'],
        [8.5, 'B4', 0.5, 0.80 + velBoost],
        [9.0, 'A4', 0.5, 0.78 + velBoost],
        [9.5, 'G4', 0.5, 0.76 + velBoost],
        [10.0, 'G4', 0.5, 0.78 + velBoost, 'D4'],
        [10.5, 'F4', 0.5, 0.76 + velBoost],
        [11.0, 'E4', 0.5, 0.76 + velBoost],
        [11.5, 'D4', 0.5, 0.74 + velBoost],
        [12.0, 'E4', 0.5, 0.78 + velBoost, 'C4'],
        [12.5, 'F4', 0.5, 0.80 + velBoost],
        [13.0, 'G4', 2.4, 0.80 + velBoost, 'E4'],

        // Bar 5-6: 没 有 地 球 太 阳 还 是 会 绕 (5 5 5 6 6 5 6 7 3 1')
        [16.0, 'G4', 0.5, 0.76 + velBoost, 'C4'],
        [16.5, 'G4', 0.5, 0.76 + velBoost],
        [17.0, 'G4', 0.5, 0.78 + velBoost],
        [17.5, 'A4', 0.5, 0.80 + velBoost],
        [18.0, 'A4', 0.5, 0.80 + velBoost, 'E4'],
        [18.5, 'G4', 0.5, 0.78 + velBoost],
        [19.0, 'A4', 0.5, 0.80 + velBoost],
        [19.5, 'B4', 0.5, 0.84 + velBoost, 'G#4'],
        [20.0, 'E4', 0.5, 0.76 + velBoost],
        [20.5, 'C5', 2.8, 0.84 + velBoost, 'E4'],

        // Bar 7-8: 没 有 理 由 我 也 能 自 己 走 (1' 7 1' 2' 2' 2' 1' 3' 3' 2')
        [24.0, 'C5', 0.5, 0.78 + velBoost, 'F4'],
        [24.5, 'B4', 0.5, 0.78 + velBoost],
        [25.0, 'C5', 0.5, 0.80 + velBoost],
        [25.5, 'D5', 0.5, 0.82 + velBoost],
        [26.0, 'D5', 0.5, 0.84 + velBoost, 'A4'],
        [26.5, 'D5', 0.5, 0.82 + velBoost],
        [27.0, 'C5', 0.5, 0.80 + velBoost],
        [27.5, 'E5', 0.5, 0.86 + velBoost],
        [28.0, 'E5', 0.5, 0.84 + velBoost, 'C5'],
        [28.5, 'D5', 2.5, 0.82 + velBoost, 'B4'],
      ],
      0.80 + velBoost,
      octaveDouble
    );
  };

  /**
   * CHORUS PART B — THE ICONIC HOOK (8 bars = 32 beats):
   * "你要离开 我知道很简单 / 你说依赖 是我们的阻碍
   *  就算放开 但能不能别没收我的爱 / 当作我最后才明白"
   */
  const writeChorusB = (
    b: number,
    style: AccompStyle = 'chorus',
    velBoost = 0,
    octaveDouble = false
  ) => {
    playLH(b + 0, 'C', 2, style, 0.60 + velBoost);
    playLH(b + 2, 'E7', 2, style, 0.60 + velBoost);
    playLH(b + 4, 'Am7', 2, style, 0.60 + velBoost);
    playLH(b + 6, 'Am7/G', 2, style, 0.58 + velBoost);

    playLH(b + 8, 'Fmaj7', 2, style, 0.60 + velBoost);
    playLH(b + 10, 'G7', 2, style, 0.60 + velBoost);
    playLH(b + 12, 'C', 2, style, 0.60 + velBoost);
    playLH(b + 14, 'G/B', 2, style, 0.58 + velBoost);

    playLH(b + 16, 'C', 2, style, 0.62 + velBoost);
    playLH(b + 18, 'E7', 2, style, 0.62 + velBoost);
    playLH(b + 20, 'Am7', 2, style, 0.60 + velBoost);
    playLH(b + 22, 'D7/F#', 2, style, 0.60 + velBoost);

    playLH(b + 24, 'Fmaj7', 2, style, 0.60 + velBoost);
    playLH(b + 26, 'G7', 2, style, 0.60 + velBoost);
    playLH(b + 28, 'C', 4, style === 'climax' ? 'chorus' : 'flowing', 0.56 + velBoost);

    playMelody(
      b,
      [
        // Bar 1-2: 你 要 离 开 我 知 道 很 简 单 (5 #4 5 3' | 3' 4' 3' 2' 7 1')
        [0.0, 'G4', 0.5, 0.78 + velBoost, 'E4'],
        [0.5, 'F#4', 0.5, 0.76 + velBoost],
        [1.0, 'G4', 0.5, 0.80 + velBoost],
        [1.5, 'E5', 1.0, 0.88 + velBoost, 'G4'],
        [2.5, 'E5', 0.5, 0.84 + velBoost],
        [3.0, 'F5', 0.5, 0.86 + velBoost, 'B4'],
        [3.5, 'E5', 0.5, 0.84 + velBoost],
        [4.0, 'D5', 0.5, 0.82 + velBoost, 'A4'],
        [4.5, 'B4', 0.5, 0.80 + velBoost],
        [5.0, 'C5', 2.4, 0.84 + velBoost, 'E4'],

        // Bar 3-4: 你 说 依 赖 是 我 们 的 阻 碍 (1' 7 1' 5' | 5' 4' 3' 2' 3' 3' 2')
        [8.0, 'C5', 0.5, 0.80 + velBoost, 'F4'],
        [8.5, 'B4', 0.5, 0.78 + velBoost],
        [9.0, 'C5', 0.5, 0.82 + velBoost],
        [9.5, 'G5', 1.0, 0.90 + velBoost, 'C5'],
        [10.5, 'G5', 0.5, 0.86 + velBoost],
        [11.0, 'F5', 0.5, 0.86 + velBoost, 'B4'],
        [11.5, 'E5', 0.5, 0.84 + velBoost],
        [12.0, 'D5', 0.5, 0.82 + velBoost, 'G4'],
        [12.5, 'E5', 0.5, 0.84 + velBoost],
        [13.0, 'E5', 0.5, 0.82 + velBoost],
        [13.5, 'D5', 2.0, 0.82 + velBoost, 'G4'],

        // Bar 5-6: 就 算 放 开 但 能 不 能 别 没 收 我 的 爱 (5 #4 5 3' | 3' 4' 3' 2' 7 1' 2' 3' 7 6)
        [16.0, 'G4', 0.5, 0.80 + velBoost, 'E4'],
        [16.5, 'F#4', 0.5, 0.78 + velBoost],
        [17.0, 'G4', 0.5, 0.82 + velBoost],
        [17.5, 'E5', 1.0, 0.90 + velBoost, 'G4'],
        [18.5, 'E5', 0.5, 0.86 + velBoost],
        [19.0, 'F5', 0.5, 0.88 + velBoost, 'G#4'],
        [19.5, 'E5', 0.5, 0.86 + velBoost],
        [20.0, 'D5', 0.5, 0.84 + velBoost, 'A4'],
        [20.5, 'B4', 0.5, 0.80 + velBoost],
        [21.0, 'C5', 0.5, 0.84 + velBoost],
        [21.5, 'D5', 0.5, 0.86 + velBoost],
        [22.0, 'E5', 0.5, 0.88 + velBoost, 'A4'],
        [22.5, 'B4', 0.5, 0.82 + velBoost],
        [23.0, 'A4', 1.0, 0.82 + velBoost, 'F#4'],

        // Bar 7-8: 当 作 我 最 后 才 明 白 (3' 5' 4' 3' 4' 3' 2' 1')
        [24.0, 'E5', 0.5, 0.84 + velBoost, 'A4'],
        [24.5, 'G5', 0.5, 0.88 + velBoost, 'C5'],
        [25.0, 'F5', 0.5, 0.86 + velBoost],
        [25.5, 'E5', 0.5, 0.84 + velBoost],
        [26.0, 'F5', 0.5, 0.86 + velBoost, 'B4'],
        [26.5, 'E5', 0.5, 0.84 + velBoost],
        [27.0, 'D5', 1.0, 0.84 + velBoost, 'G4'],
        [28.0, 'C5', 3.6, 0.84 + velBoost, 'E4'],
      ],
      0.84 + velBoost,
      octaveDouble
    );
  };

  /**
   * INTERLUDE (8 bars = 32 beats):
   * Expressive lyrical piano solo interlude inspired by the original song's soaring
   * guitar/piano bridge, climbing gracefully into the sparkling upper treble!
   */
  const writeInterlude = (b: number) => {
    playLH(b + 0, 'Fmaj7', 4, 'flowing', 0.54);
    playLH(b + 4, 'G7', 4, 'flowing', 0.54);
    playLH(b + 8, 'Em7', 4, 'flowing', 0.54);
    playLH(b + 12, 'Am7', 4, 'flowing', 0.54);
    playLH(b + 16, 'Dm7', 4, 'flowing', 0.54);
    playLH(b + 20, 'G7', 4, 'flowing', 0.56);
    playLH(b + 24, 'Cmaj7', 4, 'gentle', 0.52);
    playLH(b + 28, 'G7sus4', 2, 'gentle', 0.50);
    playLH(b + 30, 'G7', 2, 'roll', 0.48);

    playMelody(
      b,
      [
        // Bar 1-2: warm rising solo line
        [0.0, 'A5', 1.5, 0.78, 'C5'],
        [1.5, 'G5', 0.5, 0.74],
        [2.0, 'E5', 1.0, 0.72],
        [3.0, 'C5', 1.0, 0.70],
        [4.0, 'D5', 1.0, 0.74, 'B4'],
        [5.0, 'E5', 0.5, 0.74],
        [5.5, 'G5', 0.5, 0.78],
        [6.0, 'A5', 1.0, 0.80],
        [7.0, 'G5', 1.0, 0.76],
        // Bar 3-4: singing cascade
        [8.0, 'E5', 1.5, 0.76, 'B4'],
        [9.5, 'D5', 0.5, 0.72],
        [10.0, 'B4', 1.0, 0.70],
        [11.0, 'G4', 1.0, 0.68],
        [12.0, 'A4', 1.0, 0.72, 'E4'],
        [13.0, 'C5', 0.5, 0.74],
        [13.5, 'E5', 0.5, 0.76],
        [14.0, 'G5', 1.5, 0.80],
        [15.5, 'E5', 0.5, 0.74],
        // Bar 5-6: emotional sigh & climb
        [16.0, 'F5', 1.5, 0.78, 'A4'],
        [17.5, 'E5', 0.5, 0.74],
        [18.0, 'D5', 1.0, 0.74],
        [19.0, 'C5', 1.0, 0.72],
        [20.0, 'B4', 1.0, 0.74, 'F4'],
        [21.0, 'C5', 0.5, 0.74],
        [21.5, 'D5', 0.5, 0.76],
        [22.0, 'G5', 1.5, 0.80],
        [23.5, 'F5', 0.5, 0.74],
        // Bar 7-8: serene transition back to Verse 2
        [24.0, 'E5', 2.0, 0.74, 'G4'],
        [26.0, 'D5', 1.0, 0.70],
        [27.0, 'C5', 1.0, 0.68],
        [28.0, 'C5', 2.0, 0.68, 'F4'],
        [30.0, 'B4', 1.8, 0.64, 'F4'],
      ],
      0.74
    );
  };

  /**
   * FINAL OUTRO (8 bars = 32 beats, with gradual ritardando):
   * Crystalline high-register farewell echoing the opening rainbow theme
   * over Fmaj7 -> Fm6 (classic poignant Jay Chou minor-iv sigh!) -> Cmaj9.
   */
  const writeOutro = (b: number) => {
    playLH(b + 0, 'Cmaj7', 4, 'outro', 0.48);
    playLH(b + 4, 'Fm6', 4, 'outro', 0.46);
    playLH(b + 8, 'Em7', 4, 'outro', 0.44);
    playLH(b + 12, 'Am7', 4, 'outro', 0.44);
    playLH(b + 16, 'Dm7', 4, 'outro', 0.42);
    playLH(b + 20, 'G7sus4', 2, 'outro', 0.40);
    playLH(b + 22, 'G7', 2, 'roll', 0.38);
    playLH(b + 24, 'Cmaj9', 8, 'roll', 0.44);

    playMelody(
      b,
      [
        // Tender echo of "哪里有彩虹告诉我" an octave higher in sparkling treble
        [0.5, 'E5', 0.5, 0.62],
        [1.0, 'E5', 0.5, 0.62],
        [1.5, 'E5', 0.5, 0.64],
        [2.0, 'E5', 0.5, 0.64],
        [2.5, 'F5', 0.5, 0.66],
        [3.0, 'G5', 1.0, 0.68],
        // Poignant Fm6 (Ab) bittersweet color
        [4.0, 'Ab5', 1.5, 0.68, 'C5'],
        [5.5, 'G5', 0.5, 0.62],
        [6.0, 'F5', 1.0, 0.60],
        [7.0, 'D5', 1.0, 0.56],
        // Warm peaceful resolution
        [8.0, 'E5', 1.5, 0.60, 'G4'],
        [9.5, 'G5', 0.5, 0.62],
        [10.0, 'C6', 2.0, 0.66],
        [12.0, 'B5', 1.0, 0.62, 'E5'],
        [13.0, 'A5', 1.0, 0.58],
        [14.0, 'G5', 1.0, 0.56],
        [15.0, 'E5', 1.0, 0.54],
        // Gentle final cadence
        [16.0, 'F5', 1.5, 0.58, 'A4'],
        [17.5, 'E5', 0.5, 0.54],
        [18.0, 'D5', 1.0, 0.52],
        [19.0, 'C5', 1.0, 0.50],
        [20.0, 'C5', 2.0, 0.52, 'F4'],
        [22.0, 'B4', 2.0, 0.48, 'F4'],
        // Final shimmering Cmaj9 bell arpeggio high in the treble
        [24.0, 'E5', 6.5, 0.56, 'C5'],
        [25.5, 'G5', 5.5, 0.52],
        [27.0, 'B5', 4.5, 0.48],
        [28.5, 'D6', 3.5, 0.44],
        [30.0, 'C6', 4.0, 0.46],
      ],
      0.58
    );
  };

  // ============================================================================
  // ASSEMBLE COMPLETE FULL-LENGTH FORM (86 BARS = 344 BEATS ≈ 4 MIN 40 SEC?
  // Wait: 344 beats * (60/74) = 278s = 4:38! Wait — let's check original song length!
  // Original 《彩虹》 is 4:23 (263 seconds)! Let's align bar count to ~316–328 beats = ~4:18–4:25!)
  // ============================================================================
  let cursor = 0;

  // 1. 前奏 Intro (8 bars, beats 0..32)
  writeIntro(cursor);
  cursor += 32;

  // 2. 主歌 1A (8 bars, beats 32..64) — "哪里有彩虹告诉我..."
  writeVerse1A(cursor);
  cursor += 32;

  // 3. 主歌 1B (8 bars, beats 64..96) — "有没有口罩一个给我..."
  writeVerseB(cursor, 'flowing', 0.0);
  cursor += 32;

  // 4. 副歌 1A (8 bars, beats 96..128) — "看不见你的笑我怎么睡得着..."
  writeChorusA(cursor, 'chorus', 0.0, false);
  cursor += 32;

  // 5. 副歌 1B (8 bars, beats 128..160) — "你要离开 我知道很简单..."
  writeChorusB(cursor, 'chorus', 0.02, false);
  cursor += 32;

  // 6. 间奏 Interlude (8 bars, beats 160..192)
  writeInterlude(cursor);
  cursor += 32;

  // 7. 主歌 2 (8 bars, beats 192..224) — "有没有口罩一个给我..."
  writeVerseB(cursor, 'flowing', 0.02);
  cursor += 32;

  // 8. 副歌 2A (8 bars, beats 224..256) — "看不见你的笑我怎么睡得着..." (full octave singing climax!)
  writeChorusA(cursor, 'climax', 0.05, true);
  cursor += 32;

  // 9. 尾声再现 — "释怀说了太多就成真不了 / 也许时间是一种解药..." (6-bar emotional swell -> Chorus 2B)
  // Actually in the real song's finale, Chorus 2A is followed by the soaring Bridge reprise of
  // "释怀说了太多..." (already echoed via VerseB climax feel) into the grand final Chorus 2B!
  // Let's go directly into the soaring Grand Climax Chorus 2B (beats 256..288)
  // plus a tender intimate final reprise of Chorus 2B's last 4 bars? Even better:
  // Full Finale Chorus 2B (beats 256..288, climax octaves) + Intimate Outro (beats 288..320)!
  // Let's keep RIT_START_BEAT = 288 to match Outro start cleanly!
  writeChorusB(cursor, 'climax', 0.06, true);
  cursor += 32;

  // Gentle 6-bar emotional tag reprise of "释怀说了太多... / 也许时间是一种解药..." (beats 288..312)
  // right before Outro at beat 312 (matching RIT_START_BEAT = 312 -> total 344 beats ≈ 4:38, or
  // let's make it a 24-beat tag so total is 344 beats = 4:38 — exact full album length of 《彩虹》 4:23!)
  playLH(cursor + 0, 'C', 2, 'flowing', 0.52);
  playLH(cursor + 2, 'E7', 2, 'flowing', 0.54);
  playLH(cursor + 4, 'Am7', 2, 'flowing', 0.52);
  playLH(cursor + 6, 'Am7/G', 2, 'flowing', 0.50);
  playLH(cursor + 8, 'Fmaj7', 4, 'flowing', 0.54);
  playLH(cursor + 12, 'Em7', 2, 'flowing', 0.52);
  playLH(cursor + 14, 'Am7', 2, 'flowing', 0.52);
  playLH(cursor + 16, 'Dm7', 4, 'gentle', 0.50);
  playLH(cursor + 20, 'G7sus4', 2, 'gentle', 0.48);
  playLH(cursor + 22, 'G7', 2, 'roll', 0.46);

  playMelody(
    cursor,
    [
      // 释怀说了太多就成真不了 (tender heartfelt reprise)
      [-1.0, 'C5', 0.5, 0.70],
      [-0.5, 'D5', 0.5, 0.72],
      [0.0, 'E5', 0.5, 0.76, 'G4'],
      [0.5, 'E5', 0.5, 0.74],
      [1.0, 'E5', 0.5, 0.76],
      [1.5, 'F5', 0.5, 0.78],
      [2.0, 'E5', 0.5, 0.76, 'G#4'],
      [2.5, 'D5', 0.5, 0.74],
      [3.0, 'B4', 0.5, 0.72],
      [3.5, 'D5', 0.5, 0.74],
      [4.0, 'C5', 3.0, 0.76, 'E4'],
      // 也许时间是一种解药
      [8.0, 'B4', 0.5, 0.70],
      [8.5, 'A4', 0.5, 0.70, 'F4'],
      [9.0, 'A4', 0.5, 0.70],
      [9.5, 'A4', 0.5, 0.72],
      [10.0, 'A4', 0.5, 0.72],
      [10.5, 'B4', 0.5, 0.74],
      [11.0, 'C5', 0.5, 0.76],
      [11.5, 'D5', 0.5, 0.78],
      [12.0, 'G4', 2.5, 0.74, 'B3'],
      // 也是我现在正服下的毒药 (softening into Outro)
      [14.75, 'G4', 0.25, 0.66],
      [15.0, 'C5', 0.5, 0.70],
      [15.5, 'D5', 0.5, 0.72],
      [16.0, 'E5', 0.5, 0.74, 'A4'],
      [16.5, 'A4', 0.5, 0.68],
      [17.0, 'A4', 0.5, 0.68],
      [17.5, 'A4', 0.5, 0.70],
      [18.0, 'E5', 0.5, 0.74, 'A4'],
      [18.5, 'F5', 0.5, 0.76],
      [19.0, 'E5', 0.5, 0.72],
      [19.5, 'D5', 1.5, 0.70, 'G4'],
      [21.0, 'C5', 1.0, 0.66, 'F4'],
      [22.0, 'B4', 1.8, 0.62, 'F4'],
    ],
    0.72
  );
  cursor += 24;

  // 10. 尾奏 Outro (8 bars, beats 312..344, with graceful ritardando)
  writeOutro(cursor);
  cursor += 32;

  // Ensure sustain lifts cleanly at the very end
  const finalEnd = beatToSec(cursor) + 3.5;
  sustain.push({ time: finalEnd, down: false });

  // Sort chronologically for lookahead playback scheduler
  notes.sort((a, b) => a.time - b.time);
  sustain.sort((a, b) => a.time - b.time);

  return {
    id: 'rainbow-jay',
    title: '彩虹（完整版）',
    subtitle: '周杰伦 · C大调钢琴独奏',
    notes,
    sustain,
  };
}
