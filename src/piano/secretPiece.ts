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

type AccompStyle = 'raindrop' | 'gentle' | 'flowing' | 'chorus' | 'climax' | 'roll' | 'outro';

/**
 * Full-length concert grand piano arrangement of 周杰伦 (Jay Chou) — 《不能说的秘密》 (Secret).
 * Original Key: G Major (1 = G, F#), 4/4 time, 74 BPM (~4 min 50 sec complete form):
 *   Intro -> Verse 1A -> Verse 1B -> Chorus 1A -> Chorus 1B
 *   -> Interlude -> Verse 2A -> Verse 2B -> Chorus 2A (Climax) -> Chorus 2B (Finale) -> Outro (rit.)
 */
export function buildSecretPiece(): DemoPiece {
  const BPM = 74;
  const SEC_PER_BEAT = 60 / BPM;

  const notes: DemoNoteEvent[] = [];
  const sustain: DemoPedalEvent[] = [];

  // Last 8 bars (beats 320..352) decelerate organically like a live concert recital performance
  const RIT_START_BEAT = 320;
  const beatToSec = (beat: number): number => {
    if (beat <= RIT_START_BEAT) {
      return beat * SEC_PER_BEAT;
    }
    const extra = beat - RIT_START_BEAT;
    return RIT_START_BEAT * SEC_PER_BEAT + extra * SEC_PER_BEAT * (1 + extra * 0.012);
  };

  // Subtle deterministic human rubato & touch nuance
  let seed = 2007;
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
      velocity: Math.max(0.22, Math.min(0.96, vel + jitter(0.024))),
    });
  };

  // Authentic Steinway harmonic pedaling (clean brief lift before every chord change)
  const pedalChord = (startBeat: number, durBeats: number) => {
    const tStart = beatToSec(startBeat);
    const tEnd = beatToSec(startBeat + durBeats);
    if (tStart > 0.05) {
      sustain.push({ time: Math.max(0, tStart - 0.045), down: false });
    }
    sustain.push({ time: tStart + 0.02, down: true });
    sustain.push({ time: Math.max(tStart + 0.08, tEnd - 0.05), down: false });
  };

  // G-Major concert grand left-hand voicing library
  const CHORDS: Record<string, string[]> = {
    G: ['G2', 'D3', 'G3', 'B3', 'D4'],
    Gadd9: ['G2', 'D3', 'A3', 'B3', 'D4', 'G4'],
    Gmaj7: ['G2', 'D3', 'F#3', 'B3', 'D4'],
    'C/G': ['G2', 'E3', 'G3', 'C4', 'E4'],
    'G/F#': ['F#2', 'D3', 'G3', 'B3', 'D4'],
    'G/B': ['B2', 'G3', 'B3', 'D4', 'G4'],
    Bm7: ['B2', 'F#3', 'A3', 'D4', 'F#4'],
    Em7: ['E2', 'B2', 'E3', 'G3', 'D4'],
    'Em7/D': ['D2', 'B2', 'E3', 'G3', 'D4'],
    E7: ['E2', 'B2', 'E3', 'G#3', 'D4'],
    C: ['C2', 'G2', 'C3', 'E3', 'G3'],
    Cmaj7: ['C2', 'G2', 'C3', 'E3', 'B3'],
    Cadd9: ['C2', 'G2', 'D3', 'E3', 'G3'],
    Cm6: ['C2', 'G2', 'C3', 'Eb3', 'A3'],
    Am7: ['A2', 'E3', 'G3', 'C4', 'E4'],
    D: ['D2', 'A2', 'D3', 'F#3', 'A3'],
    D7: ['D2', 'A2', 'C3', 'F#3', 'A3'],
    D7sus4: ['D2', 'A2', 'C3', 'G3', 'A3'],
  };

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
      v.forEach((pitch, idx) => {
        addNote(beat, pitch, durBeats - 0.1, baseVel + idx * 0.02, idx * 0.038);
      });
      return;
    }

    if (style === 'raindrop') {
      // Fragile classical ostinato pulse for the iconic opening & outro
      addNote(beat, v[0], durBeats, baseVel * 0.92);
      addNote(beat + 0.5, v[1], durBeats - 0.5, baseVel * 0.78);
      addNote(beat + 1.0, v[2], durBeats - 1.0, baseVel * 0.82);
      addNote(beat + 1.5, v[3], durBeats - 1.5, baseVel * 0.76);
      if (durBeats >= 4) {
        addNote(beat + 2.0, v[4] ?? v[2], 1.8, baseVel * 0.78);
        addNote(beat + 2.5, v[3], 1.4, baseVel * 0.74);
        addNote(beat + 3.0, v[2], 0.95, baseVel * 0.76);
        addNote(beat + 3.5, v[1], 0.48, baseVel * 0.70);
      }
      return;
    }

    if (style === 'outro') {
      addNote(beat, v[0], durBeats, baseVel * 0.9);
      addNote(beat + 0.5, v[1], durBeats - 0.5, baseVel * 0.78);
      addNote(beat + 1.0, v[2], durBeats - 1.0, baseVel * 0.82);
      addNote(beat + 1.5, v[3], durBeats - 1.5, baseVel * 0.76);
      if (v[4] && durBeats >= 3) {
        addNote(beat + 2.0, v[4], durBeats - 2.0, baseVel * 0.74);
      }
      return;
    }

    if (durBeats <= 2) {
      if (style === 'climax') {
        const low = n(v[0]) - 12 >= 24 ? n(v[0]) - 12 : n(v[0]);
        addNote(beat, low, 1.9, baseVel + 0.12);
        addNote(beat, v[0], 1.9, baseVel + 0.08);
        addNote(beat + 0.5, v[1], 1.4, baseVel * 0.88);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.98);
        addNote(beat + 1.0, v[3], 0.95, baseVel * 0.94);
        addNote(beat + 1.5, v[4] ?? v[2], 0.48, baseVel * 0.86);
      } else if (style === 'chorus') {
        addNote(beat, v[0], 1.9, baseVel + 0.06);
        addNote(beat + 0.5, v[1], 1.4, baseVel * 0.84);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.92);
        addNote(beat + 1.0, v[3], 0.95, baseVel * 0.88);
        addNote(beat + 1.5, v[1], 0.45, baseVel * 0.80);
      } else {
        addNote(beat, v[0], 1.9, baseVel);
        addNote(beat + 0.5, v[1], 1.4, baseVel * 0.82);
        addNote(beat + 1.0, v[2], 0.95, baseVel * 0.86);
        addNote(beat + 1.5, v[3], 0.48, baseVel * 0.78);
      }
      return;
    }

    // 4-beat full bar accompaniments
    if (style === 'gentle') {
      addNote(beat, v[0], 3.8, baseVel);
      addNote(beat + 0.5, v[1], 2.2, baseVel * 0.80);
      addNote(beat + 1.0, v[2], 1.8, baseVel * 0.86);
      addNote(beat + 1.5, v[3], 1.5, baseVel * 0.82);
      addNote(beat + 2.0, v[1], 1.6, baseVel * 0.78);
      addNote(beat + 2.5, v[3], 1.2, baseVel * 0.82);
      addNote(beat + 3.0, v[2], 0.95, baseVel * 0.80);
      addNote(beat + 3.5, v[1], 0.48, baseVel * 0.74);
    } else if (style === 'flowing') {
      addNote(beat, v[0], 3.8, baseVel + 0.04);
      addNote(beat + 0.5, v[1], 2.2, baseVel * 0.84);
      addNote(beat + 1.0, v[2], 1.8, baseVel * 0.90);
      addNote(beat + 1.5, v[3], 1.5, baseVel * 0.86);
      addNote(beat + 2.0, v[4] ?? v[2], 1.5, baseVel * 0.88);
      addNote(beat + 2.5, v[3], 1.2, baseVel * 0.84);
      addNote(beat + 3.0, v[2], 0.95, baseVel * 0.86);
      addNote(beat + 3.5, v[3], 0.48, baseVel * 0.80);
    } else if (style === 'chorus') {
      // Broad sweeping pop-rock grand piano arpeggio
      addNote(beat, v[0], 3.8, baseVel + 0.08);
      addNote(beat + 0.5, v[1], 2.4, baseVel * 0.88);
      addNote(beat + 1.0, v[2], 1.8, baseVel * 0.94);
      addNote(beat + 1.5, v[3], 1.5, baseVel * 0.90);
      addNote(beat + 2.0, v[0], 1.8, baseVel * 0.86);
      addNote(beat + 2.0, v[4] ?? v[3], 1.6, baseVel * 0.92);
      addNote(beat + 2.5, v[2], 1.2, baseVel * 0.86);
      addNote(beat + 3.0, v[3], 0.95, baseVel * 0.90);
      addNote(beat + 3.5, v[1], 0.48, baseVel * 0.82);
    } else {
      // Dramatic climax with booming low Steinway bass octaves & full chords
      const low = n(v[0]) - 12 >= 24 ? n(v[0]) - 12 : n(v[0]);
      addNote(beat, low, 3.8, baseVel + 0.14);
      addNote(beat, v[0], 3.8, baseVel + 0.10);
      addNote(beat + 0.5, v[1], 2.2, baseVel * 0.90);
      addNote(beat + 1.0, v[2], 1.5, baseVel * 0.98);
      addNote(beat + 1.0, v[3], 1.5, baseVel * 0.94);
      addNote(beat + 1.5, v[4] ?? v[2], 1.2, baseVel * 0.88);
      addNote(beat + 2.0, v[0], 1.8, baseVel * 0.94);
      addNote(beat + 2.5, v[2], 1.2, baseVel * 0.90);
      addNote(beat + 3.0, v[3], 0.95, baseVel * 0.96);
      addNote(beat + 3.0, v[4] ?? v[2], 0.95, baseVel * 0.92);
      addNote(beat + 3.5, v[2], 0.48, baseVel * 0.86);
    }
  };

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
  // AUTHENTIC SECTION BUILDERS FOR 《不能说的秘密》 (1 = G Major)
  // ============================================================================

  /**
   * INTRO (8 bars = 32 beats):
   * Haunting raindrop classical piano prelude over descending G -> G/F# -> Em7 -> Em7/D -> Cmaj7 -> G/B -> Am7 -> D7.
   */
  const writeIntro = (b: number) => {
    playLH(b + 0, 'G', 4, 'raindrop', 0.48);
    playLH(b + 4, 'G/F#', 4, 'raindrop', 0.46);
    playLH(b + 8, 'Em7', 4, 'raindrop', 0.48);
    playLH(b + 12, 'Em7/D', 4, 'raindrop', 0.46);
    playLH(b + 16, 'Cmaj7', 4, 'raindrop', 0.50);
    playLH(b + 20, 'G/B', 4, 'raindrop', 0.48);
    playLH(b + 24, 'Am7', 4, 'raindrop', 0.48);
    playLH(b + 28, 'D7sus4', 2, 'raindrop', 0.48);
    playLH(b + 30, 'D7', 2, 'roll', 0.46);

    playMelody(
      b,
      [
        // Bar 1-2: crystalline wistful opening motif
        [0.0, 'B4', 0.5, 0.60],
        [0.5, 'D5', 0.5, 0.62],
        [1.0, 'G5', 1.5, 0.68, 'B4'],
        [2.5, 'F#5', 0.5, 0.64],
        [3.0, 'D5', 1.0, 0.60],
        [4.0, 'F#5', 1.5, 0.66, 'A4'],
        [5.5, 'G5', 0.5, 0.64],
        [6.0, 'D5', 2.0, 0.62],
        // Bar 3-4: descending melancholic echo
        [8.0, 'E5', 1.5, 0.66, 'G4'],
        [9.5, 'D5', 0.5, 0.62],
        [10.0, 'B4', 1.0, 0.60],
        [11.0, 'G4', 1.0, 0.58],
        [12.0, 'D5', 1.5, 0.64, 'G4'],
        [13.5, 'B4', 0.5, 0.60],
        [14.0, 'A4', 1.0, 0.58],
        [15.0, 'G4', 1.0, 0.56],
        // Bar 5-6: nostalgic lift
        [16.0, 'E5', 1.0, 0.66, 'G4'],
        [17.0, 'D5', 0.5, 0.62],
        [17.5, 'C5', 0.5, 0.60],
        [18.0, 'B4', 1.0, 0.60],
        [19.0, 'C5', 1.0, 0.62],
        [20.0, 'D5', 1.5, 0.66, 'G4'],
        [21.5, 'G5', 0.5, 0.68],
        [22.0, 'D5', 2.0, 0.62],
        // Bar 7-8: tender sigh into Verse 1
        [24.0, 'C5', 1.0, 0.62, 'E4'],
        [25.0, 'B4', 0.5, 0.60],
        [25.5, 'A4', 0.5, 0.58],
        [26.0, 'G4', 1.0, 0.58],
        [27.0, 'A4', 1.0, 0.60],
        [28.0, 'G4', 2.0, 0.60, 'C4'],
        [30.0, 'F#4', 1.8, 0.56, 'C4'],
      ],
      0.62
    );
  };

  /**
   * VERSE A (8 bars = 32 beats):
   * "冷咖啡离开了杯垫 / 我忍住的情绪在很后面
   *  拼命想挽回的从前 / 在我脸上依旧清晰可见"
   */
  const writeVerseA = (b: number, style: AccompStyle = 'gentle', velBoost = 0) => {
    playLH(b + 0, 'C/G', 2, style, 0.50 + velBoost);
    playLH(b + 2, 'G', 2, style, 0.50 + velBoost);
    playLH(b + 4, 'Em7', 2, style, 0.48 + velBoost);
    playLH(b + 6, 'Bm7', 2, style, 0.48 + velBoost);
    playLH(b + 8, 'Em7', 4, style, 0.50 + velBoost);
    playLH(b + 12, 'Em7/D', 4, style, 0.48 + velBoost);

    playLH(b + 16, 'Cadd9', 4, style, 0.52 + velBoost);
    playLH(b + 20, 'G/B', 4, style, 0.50 + velBoost);
    playLH(b + 24, 'Am7', 4, style, 0.52 + velBoost);
    playLH(b + 28, 'D7sus4', 2, style, 0.52 + velBoost);
    playLH(b + 30, 'D7', 2, style, 0.54 + velBoost);

    playMelody(
      b,
      [
        // Bar 1-2: 冷 咖 啡 离 开 了 杯 垫 (5 4 4 4 4 4 3 3)
        [0.0, 'D5', 0.5, 0.72 + velBoost, 'G4'],
        [0.5, 'C5', 0.5, 0.70 + velBoost],
        [1.0, 'C5', 0.5, 0.70 + velBoost],
        [1.5, 'C5', 0.5, 0.72 + velBoost],
        [2.0, 'C5', 0.5, 0.72 + velBoost, 'G4'],
        [2.5, 'C5', 0.5, 0.70 + velBoost],
        [3.0, 'B4', 0.5, 0.72 + velBoost],
        [3.5, 'B4', 1.0, 0.70 + velBoost],

        // Bar 2-4: 我 忍 住 的 情 绪 在 很 后 面 (4 4 4 5 3 2 1 7. 7. 1)
        [5.0, 'C5', 0.5, 0.70 + velBoost],
        [5.5, 'C5', 0.5, 0.70 + velBoost],
        [6.0, 'C5', 0.5, 0.72 + velBoost, 'F#4'],
        [6.5, 'D5', 0.5, 0.76 + velBoost],
        [7.0, 'B4', 0.5, 0.72 + velBoost],
        [7.5, 'A4', 0.5, 0.70 + velBoost],
        [8.0, 'G4', 0.5, 0.72 + velBoost, 'E4'],
        [8.5, 'F#4', 0.5, 0.68 + velBoost],
        [9.0, 'F#4', 0.5, 0.68 + velBoost],
        [9.5, 'G4', 3.5, 0.72 + velBoost, 'B3'],

        // Bar 5-6: 拼 命 想 挽 回 的 从 前 (5 5 5 5 5 4 3)
        [16.0, 'D5', 0.5, 0.74 + velBoost, 'G4'],
        [16.5, 'D5', 0.5, 0.74 + velBoost],
        [17.0, 'D5', 0.5, 0.76 + velBoost],
        [17.5, 'D5', 0.5, 0.76 + velBoost],
        [18.0, 'D5', 0.5, 0.76 + velBoost, 'E4'],
        [18.5, 'C5', 0.5, 0.74 + velBoost],
        [19.0, 'B4', 2.0, 0.74 + velBoost, 'G4'],

        // Bar 6-8: 在 我 脸 上 依 旧 清 晰 可 见 (5 5 5 5 5 4 4 3 3 2)
        [22.0, 'D5', 0.5, 0.74 + velBoost],
        [22.5, 'D5', 0.5, 0.74 + velBoost],
        [23.0, 'D5', 0.5, 0.76 + velBoost],
        [23.5, 'D5', 0.5, 0.76 + velBoost],
        [24.0, 'D5', 0.5, 0.78 + velBoost, 'G4'],
        [24.5, 'C5', 0.5, 0.76 + velBoost],
        [25.0, 'C5', 0.5, 0.76 + velBoost],
        [25.5, 'B4', 0.5, 0.74 + velBoost],
        [26.0, 'B4', 0.5, 0.74 + velBoost],
        [26.5, 'A4', 3.5, 0.74 + velBoost, 'D4'],
      ],
      0.72 + velBoost
    );
  };

  /**
   * VERSE B (8 bars = 32 beats):
   * "最美的不是下雨天 / 是曾与你躲过雨的屋檐
   *  回忆的画面 在荡着秋千 / 梦开始不甜"
   */
  const writeVerseB = (b: number, style: AccompStyle = 'flowing', velBoost = 0) => {
    playLH(b + 0, 'C/G', 2, style, 0.52 + velBoost);
    playLH(b + 2, 'G', 2, style, 0.52 + velBoost);
    playLH(b + 4, 'Em7', 2, style, 0.50 + velBoost);
    playLH(b + 6, 'Bm7', 2, style, 0.50 + velBoost);
    playLH(b + 8, 'Em7', 4, style, 0.52 + velBoost);
    playLH(b + 12, 'Em7/D', 4, style, 0.50 + velBoost);

    playLH(b + 16, 'Cadd9', 4, style, 0.54 + velBoost);
    playLH(b + 20, 'G/B', 4, style, 0.52 + velBoost);
    playLH(b + 24, 'Am7', 4, style, 0.54 + velBoost);
    playLH(b + 28, 'D7sus4', 2, style, 0.54 + velBoost);
    playLH(b + 30, 'D7', 2, style, 0.58 + velBoost);

    playMelody(
      b,
      [
        // Bar 1-2: 最 美 的 不 是 下 雨 天 (5 4 4 4 4 4 3 3)
        [0.0, 'D5', 0.5, 0.74 + velBoost, 'G4'],
        [0.5, 'C5', 0.5, 0.72 + velBoost],
        [1.0, 'C5', 0.5, 0.72 + velBoost],
        [1.5, 'C5', 0.5, 0.74 + velBoost],
        [2.0, 'C5', 0.5, 0.74 + velBoost, 'G4'],
        [2.5, 'C5', 0.5, 0.72 + velBoost],
        [3.0, 'B4', 0.5, 0.74 + velBoost],
        [3.5, 'B4', 1.0, 0.72 + velBoost],

        // Bar 2-4: 是 曾 与 你 躲 过 雨 的 屋 檐 (4 4 4 5 3 2 1 7. 7. 1)
        [5.0, 'C5', 0.5, 0.72 + velBoost],
        [5.5, 'C5', 0.5, 0.72 + velBoost],
        [6.0, 'C5', 0.5, 0.74 + velBoost, 'F#4'],
        [6.5, 'D5', 0.5, 0.78 + velBoost],
        [7.0, 'B4', 0.5, 0.74 + velBoost],
        [7.5, 'A4', 0.5, 0.72 + velBoost],
        [8.0, 'G4', 0.5, 0.74 + velBoost, 'E4'],
        [8.5, 'F#4', 0.5, 0.70 + velBoost],
        [9.0, 'F#4', 0.5, 0.70 + velBoost],
        [9.5, 'G4', 3.5, 0.74 + velBoost, 'B3'],

        // Bar 5-6: 回 忆 的 画 面 (-6 1 5 5) / 在 荡 着 秋 千 (6 1 5 5 5)
        [16.0, 'E4', 0.5, 0.70 + velBoost],
        [16.5, 'G4', 0.5, 0.72 + velBoost],
        [17.0, 'D5', 0.75, 0.78 + velBoost, 'G4'],
        [17.75, 'D5', 0.75, 0.76 + velBoost],
        [18.5, 'D5', 1.5, 0.76 + velBoost, 'E4'],

        [20.5, 'E5', 0.5, 0.80 + velBoost, 'G4'],
        [21.0, 'G4', 0.5, 0.74 + velBoost],
        [21.5, 'D5', 0.5, 0.78 + velBoost],
        [22.0, 'D5', 0.5, 0.78 + velBoost, 'G4'],
        [22.5, 'D5', 1.0, 0.76 + velBoost],

        // Bar 7-8: 梦 开 始 不 甜 (5 4 4 3 3 2)
        [24.0, 'D5', 0.5, 0.78 + velBoost, 'G4'],
        [24.5, 'C5', 0.5, 0.76 + velBoost],
        [25.0, 'C5', 0.5, 0.76 + velBoost],
        [25.5, 'B4', 0.5, 0.76 + velBoost],
        [26.0, 'B4', 0.5, 0.76 + velBoost],
        [26.5, 'A4', 3.5, 0.76 + velBoost, 'D4'],
      ],
      0.74 + velBoost
    );
  };

  /**
   * CHORUS PART A (8 bars = 32 beats):
   * "你说把爱渐渐放下会走更远 / 又何必去改变已错过的时间
   *  你用你的指尖阻止我说再见 / 想象你在身边 在完全失去之前"
   */
  const writeChorusA = (
    b: number,
    style: AccompStyle = 'chorus',
    velBoost = 0,
    octaveDouble = false
  ) => {
    playLH(b + 0, 'G', 4, style, 0.60 + velBoost);
    playLH(b + 4, 'Bm7', 4, style, 0.58 + velBoost);
    playLH(b + 8, 'Em7', 4, style, 0.60 + velBoost);
    playLH(b + 12, 'Em7/D', 4, style, 0.58 + velBoost);

    playLH(b + 16, 'C', 2, style, 0.62 + velBoost);
    playLH(b + 18, 'Bm7', 2, style, 0.60 + velBoost);
    playLH(b + 20, 'Em7', 2, style, 0.60 + velBoost);
    playLH(b + 22, 'E7', 2, style, 0.60 + velBoost);
    playLH(b + 24, 'Am7', 4, style, 0.60 + velBoost);
    playLH(b + 28, 'D7sus4', 2, style, 0.60 + velBoost);
    playLH(b + 30, 'D7', 2, style, 0.64 + velBoost);

    playMelody(
      b,
      [
        // Bar 1-2: 你 说 把 爱 渐 渐 放 下 会 走 更 远 (1 +1 7 +1 +1 5 | 5 5 5 4 4 3)
        [-0.5, 'G4', 0.5, 0.76 + velBoost],
        [0.0, 'G5', 0.5, 0.88 + velBoost, 'B4'],
        [0.5, 'F#5', 0.5, 0.84 + velBoost],
        [1.0, 'G5', 0.5, 0.88 + velBoost],
        [1.5, 'G5', 0.5, 0.86 + velBoost],
        [2.0, 'D5', 1.5, 0.82 + velBoost, 'B4'],
        [3.5, 'D5', 0.5, 0.80 + velBoost],
        [4.0, 'D5', 0.5, 0.82 + velBoost, 'F#4'],
        [4.5, 'D5', 0.5, 0.82 + velBoost],
        [5.0, 'C5', 0.5, 0.80 + velBoost],
        [5.5, 'C5', 0.5, 0.80 + velBoost],
        [6.0, 'B4', 1.4, 0.80 + velBoost, 'F#4'],

        // Bar 3-4: 又 何 必 去 改 变 已 错 过 的 时 间 (1 +1 7 +1 +1 5 | 5 5 5 4 4 3)
        [7.5, 'G4', 0.5, 0.76 + velBoost],
        [8.0, 'G5', 0.5, 0.88 + velBoost, 'B4'],
        [8.5, 'F#5', 0.5, 0.84 + velBoost],
        [9.0, 'G5', 0.5, 0.88 + velBoost],
        [9.5, 'G5', 0.5, 0.86 + velBoost],
        [10.0, 'D5', 1.5, 0.82 + velBoost, 'G4'],
        [11.5, 'D5', 0.5, 0.80 + velBoost],
        [12.0, 'D5', 0.5, 0.82 + velBoost, 'G4'],
        [12.5, 'D5', 0.5, 0.82 + velBoost],
        [13.0, 'C5', 0.5, 0.80 + velBoost],
        [13.5, 'C5', 0.5, 0.80 + velBoost],
        [14.0, 'B4', 1.4, 0.80 + velBoost, 'G4'],

        // Bar 5-6: 你 用 你 的 指 尖 阻 止 我 说 再 见 (1 +1 7 +1 7 6 | +1 7 6 7 6 5)
        [15.5, 'G4', 0.5, 0.76 + velBoost],
        [16.0, 'G5', 0.5, 0.88 + velBoost, 'C5'],
        [16.5, 'F#5', 0.5, 0.84 + velBoost],
        [17.0, 'G5', 0.5, 0.88 + velBoost],
        [17.5, 'F#5', 0.5, 0.84 + velBoost],
        [18.0, 'E5', 1.5, 0.84 + velBoost, 'B4'],
        [19.5, 'G5', 0.5, 0.86 + velBoost],
        [20.0, 'F#5', 0.5, 0.84 + velBoost, 'B4'],
        [20.5, 'E5', 0.5, 0.82 + velBoost],
        [21.0, 'F#5', 0.5, 0.84 + velBoost],
        [21.5, 'E5', 0.5, 0.82 + velBoost],
        [22.0, 'D5', 1.4, 0.82 + velBoost, 'G#4'],

        // Bar 7-8: 想 象 你 在 身 边 在 完 全 失 去 之 前 (6 5 6 5 4 | 4 3 4 5 6 6 5)
        [23.5, 'G4', 0.5, 0.74 + velBoost],
        [24.0, 'E5', 0.5, 0.84 + velBoost, 'C5'],
        [24.5, 'D5', 0.5, 0.82 + velBoost],
        [25.0, 'E5', 0.5, 0.84 + velBoost],
        [25.5, 'D5', 0.5, 0.82 + velBoost],
        [26.0, 'C5', 1.0, 0.80 + velBoost, 'G4'],
        [27.0, 'C5', 0.5, 0.80 + velBoost],
        [27.5, 'B4', 0.5, 0.80 + velBoost],
        [28.0, 'C5', 0.5, 0.82 + velBoost, 'G4'],
        [28.5, 'D5', 0.5, 0.84 + velBoost],
        [29.0, 'E5', 0.5, 0.86 + velBoost],
        [29.5, 'E5', 0.5, 0.84 + velBoost],
        [30.0, 'D5', 1.5, 0.84 + velBoost, 'F#4'],
      ],
      0.82 + velBoost,
      octaveDouble
    );
  };

  /**
   * CHORUS PART B — EMOTIONAL PEAK (8 bars = 32 beats):
   * "你说把爱渐渐放下会走更远 / 或许命运的签只让我们遇见
   *  只让我们相恋这一季的秋天 / 飘落后才发现这幸福的碎片 要我怎么捡"
   */
  const writeChorusB = (
    b: number,
    style: AccompStyle = 'chorus',
    velBoost = 0,
    octaveDouble = false
  ) => {
    playLH(b + 0, 'G', 4, style, 0.62 + velBoost);
    playLH(b + 4, 'Bm7', 4, style, 0.60 + velBoost);
    playLH(b + 8, 'Em7', 4, style, 0.62 + velBoost);
    playLH(b + 12, 'Em7/D', 4, style, 0.60 + velBoost);

    playLH(b + 16, 'C', 2, style, 0.64 + velBoost);
    playLH(b + 18, 'Bm7', 2, style, 0.62 + velBoost);
    playLH(b + 20, 'Em7', 4, style, 0.62 + velBoost);
    playLH(b + 24, 'Am7', 2, style, 0.60 + velBoost);
    playLH(b + 26, 'D7', 2, style, 0.62 + velBoost);
    playLH(b + 28, 'G', 4, style === 'climax' ? 'chorus' : 'flowing', 0.58 + velBoost);

    playMelody(
      b,
      [
        // Bar 1-2: 你 说 把 爱 渐 渐 放 下 会 走 更 远
        [-0.5, 'G4', 0.5, 0.78 + velBoost],
        [0.0, 'G5', 0.5, 0.90 + velBoost, 'B4'],
        [0.5, 'F#5', 0.5, 0.86 + velBoost],
        [1.0, 'G5', 0.5, 0.90 + velBoost],
        [1.5, 'G5', 0.5, 0.88 + velBoost],
        [2.0, 'D5', 1.5, 0.84 + velBoost, 'B4'],
        [3.5, 'D5', 0.5, 0.82 + velBoost],
        [4.0, 'D5', 0.5, 0.84 + velBoost, 'F#4'],
        [4.5, 'D5', 0.5, 0.84 + velBoost],
        [5.0, 'C5', 0.5, 0.82 + velBoost],
        [5.5, 'C5', 0.5, 0.82 + velBoost],
        [6.0, 'B4', 1.4, 0.82 + velBoost, 'F#4'],

        // Bar 3-4: 或 许 命 运 的 签 只 让 我 们 遇 见
        [7.5, 'G4', 0.5, 0.78 + velBoost],
        [8.0, 'G5', 0.5, 0.90 + velBoost, 'B4'],
        [8.5, 'F#5', 0.5, 0.86 + velBoost],
        [9.0, 'G5', 0.5, 0.90 + velBoost],
        [9.5, 'G5', 0.5, 0.88 + velBoost],
        [10.0, 'D5', 1.5, 0.84 + velBoost, 'G4'],
        [11.5, 'D5', 0.5, 0.82 + velBoost],
        [12.0, 'D5', 0.5, 0.84 + velBoost, 'G4'],
        [12.5, 'D5', 0.5, 0.84 + velBoost],
        [13.0, 'C5', 0.5, 0.82 + velBoost],
        [13.5, 'C5', 0.5, 0.82 + velBoost],
        [14.0, 'B4', 1.4, 0.82 + velBoost, 'G4'],

        // Bar 5-6: 只 让 我 们 相 恋 这 一 季 的 秋 天
        [15.5, 'G4', 0.5, 0.78 + velBoost],
        [16.0, 'G5', 0.5, 0.90 + velBoost, 'C5'],
        [16.5, 'F#5', 0.5, 0.86 + velBoost],
        [17.0, 'G5', 0.5, 0.90 + velBoost],
        [17.5, 'F#5', 0.5, 0.86 + velBoost],
        [18.0, 'E5', 1.5, 0.86 + velBoost, 'B4'],
        [19.5, 'G5', 0.5, 0.88 + velBoost],
        [20.0, 'F#5', 0.5, 0.86 + velBoost, 'B4'],
        [20.5, 'E5', 0.5, 0.84 + velBoost],
        [21.0, 'F#5', 0.5, 0.86 + velBoost],
        [21.5, 'E5', 0.5, 0.84 + velBoost],
        [22.0, 'D5', 1.2, 0.84 + velBoost, 'G4'],

        // Bar 7-8: 飘 落 后 才 发 现 这 幸 福 的 碎 片 要 我 怎 么 捡
        [23.25, 'B4', 0.25, 0.78 + velBoost],
        [23.5, 'C5', 0.5, 0.82 + velBoost],
        [24.0, 'D5', 0.5, 0.84 + velBoost, 'G4'],
        [24.5, 'E5', 0.5, 0.86 + velBoost],
        [25.0, 'G5', 0.5, 0.90 + velBoost, 'C5'],
        [25.5, 'E5', 0.5, 0.86 + velBoost],
        [26.0, 'D5', 0.5, 0.86 + velBoost, 'F#4'],
        [26.5, 'E5', 0.25, 0.84 + velBoost],
        [26.75, 'D5', 0.25, 0.82 + velBoost],
        [27.0, 'C5', 0.5, 0.82 + velBoost],
        [27.5, 'B4', 0.5, 0.82 + velBoost],
        // 要 我 怎 么 捡 (resolving warmly onto G4)
        [28.0, 'A4', 0.5, 0.80 + velBoost, 'D4'],
        [28.5, 'B4', 0.5, 0.82 + velBoost],
        [29.0, 'C5', 0.5, 0.84 + velBoost],
        [29.5, 'A4', 0.5, 0.80 + velBoost],
        [30.0, 'G4', 2.0, 0.82 + velBoost, 'B3'],
      ],
      0.84 + velBoost,
      octaveDouble
    );
  };

  /**
   * INTERLUDE (8 bars = 32 beats):
   * Soaring movie-score piano solo interlude bridging Chorus 1 and Verse 2,
   * echoing the nostalgic time-travel theme in sweeping romantic arpeggios.
   */
  const writeInterlude = (b: number) => {
    playLH(b + 0, 'Cmaj7', 4, 'chorus', 0.58);
    playLH(b + 4, 'D7', 4, 'chorus', 0.58);
    playLH(b + 8, 'Bm7', 4, 'chorus', 0.58);
    playLH(b + 12, 'Em7', 4, 'chorus', 0.58);
    playLH(b + 16, 'Am7', 4, 'flowing', 0.56);
    playLH(b + 20, 'D7', 4, 'flowing', 0.58);
    playLH(b + 24, 'Gmaj7', 4, 'gentle', 0.52);
    playLH(b + 28, 'D7sus4', 2, 'gentle', 0.50);
    playLH(b + 30, 'D7', 2, 'roll', 0.48);

    playMelody(
      b,
      [
        // Bar 1-2: sweeping high treble theme
        [0.0, 'E5', 1.0, 0.80, 'G4'],
        [1.0, 'G5', 0.5, 0.82],
        [1.5, 'A5', 0.5, 0.84],
        [2.0, 'B5', 1.5, 0.88, 'E5'],
        [3.5, 'A5', 0.5, 0.82],
        [4.0, 'F#5', 1.5, 0.84, 'A4'],
        [5.5, 'G5', 0.5, 0.82],
        [6.0, 'A5', 1.0, 0.84],
        [7.0, 'F#5', 1.0, 0.78],
        // Bar 3-4: descending classical romanticism
        [8.0, 'D5', 1.0, 0.80, 'F#4'],
        [9.0, 'F#5', 0.5, 0.82],
        [9.5, 'G5', 0.5, 0.84],
        [10.0, 'A5', 1.5, 0.86, 'D5'],
        [11.5, 'G5', 0.5, 0.80],
        [12.0, 'E5', 1.5, 0.82, 'G4'],
        [13.5, 'F#5', 0.5, 0.80],
        [14.0, 'G5', 1.5, 0.84],
        [15.5, 'E5', 0.5, 0.78],
        // Bar 5-6: aching sigh
        [16.0, 'C5', 1.0, 0.76, 'E4'],
        [17.0, 'E5', 0.5, 0.78],
        [17.5, 'G5', 0.5, 0.82],
        [18.0, 'F#5', 1.0, 0.80],
        [19.0, 'E5', 1.0, 0.76],
        [20.0, 'D5', 1.5, 0.78, 'F#4'],
        [21.5, 'C5', 0.5, 0.74],
        [22.0, 'B4', 1.0, 0.72],
        [23.0, 'A4', 1.0, 0.70],
        // Bar 7-8: hush before Verse 2 returns
        [24.0, 'B4', 2.0, 0.72, 'G4'],
        [26.0, 'A4', 1.0, 0.68],
        [27.0, 'G4', 1.0, 0.66],
        [28.0, 'G4', 2.0, 0.66, 'C4'],
        [30.0, 'F#4', 1.8, 0.62, 'C4'],
      ],
      0.78
    );
  };

  /**
   * FINAL OUTRO (8 bars = 32 beats, with gradual ritardando):
   * Bittersweet Cmaj7 -> Cm6 (minor-iv nostalgia) -> Bm7 -> Em7 -> Am7 -> D7 -> Gadd9
   * fading softly into the recital hall.
   */
  const writeOutro = (b: number) => {
    playLH(b + 0, 'Cmaj7', 4, 'outro', 0.50);
    playLH(b + 4, 'Cm6', 4, 'outro', 0.48);
    playLH(b + 8, 'Bm7', 4, 'outro', 0.46);
    playLH(b + 12, 'Em7', 4, 'outro', 0.46);
    playLH(b + 16, 'Am7', 4, 'outro', 0.44);
    playLH(b + 20, 'D7sus4', 2, 'outro', 0.42);
    playLH(b + 22, 'D7', 2, 'roll', 0.40);
    playLH(b + 24, 'Gadd9', 8, 'roll', 0.44);

    playMelody(
      b,
      [
        // Fragile high-register echo of "最美的不是下雨天"
        [0.0, 'D5', 0.5, 0.64],
        [0.5, 'C5', 0.5, 0.62],
        [1.0, 'C5', 0.5, 0.62],
        [1.5, 'C5', 0.5, 0.64],
        [2.0, 'E5', 1.0, 0.66, 'G4'],
        [3.0, 'B4', 1.0, 0.62],
        // Aching Eb over Cm6
        [4.0, 'Eb5', 1.5, 0.66, 'G4'],
        [5.5, 'D5', 0.5, 0.62],
        [6.0, 'C5', 1.0, 0.60],
        [7.0, 'A4', 1.0, 0.56],
        // Whispering return to home key
        [8.0, 'B4', 1.0, 0.60, 'D4'],
        [9.0, 'D5', 1.0, 0.62],
        [10.0, 'G5', 2.0, 0.66, 'B4'],
        [12.0, 'F#5', 1.0, 0.62, 'B4'],
        [13.0, 'E5', 1.0, 0.58],
        [14.0, 'D5', 1.0, 0.56],
        [15.0, 'B4', 1.0, 0.54],
        // Final cadence sigh
        [16.0, 'C5', 1.5, 0.58, 'E4'],
        [17.5, 'B4', 0.5, 0.54],
        [18.0, 'A4', 1.0, 0.52],
        [19.0, 'G4', 1.0, 0.50],
        [20.0, 'G4', 2.0, 0.52, 'C4'],
        [22.0, 'F#4', 2.0, 0.48, 'C4'],
        // Final shimmering Gadd9 bell arpeggio rising softly into silence
        [24.0, 'B4', 6.5, 0.54, 'G4'],
        [25.5, 'D5', 5.5, 0.50],
        [27.0, 'F#5', 4.5, 0.46],
        [28.5, 'A5', 3.5, 0.44],
        [30.0, 'G5', 4.0, 0.46],
      ],
      0.58
    );
  };

  // ============================================================================
  // ASSEMBLE COMPLETE FULL-LENGTH FORM (88 BARS = 352 BEATS ≈ 4 MIN 52 SEC)
  // ============================================================================
  let cursor = 0;

  // 1. 前奏 Intro (8 bars, beats 0..32)
  writeIntro(cursor);
  cursor += 32;

  // 2. 主歌 1A (8 bars, beats 32..64) — "冷咖啡离开了杯垫..."
  writeVerseA(cursor, 'gentle', 0.0);
  cursor += 32;

  // 3. 主歌 1B (8 bars, beats 64..96) — "最美的不是下雨天..."
  writeVerseB(cursor, 'flowing', 0.0);
  cursor += 32;

  // 4. 副歌 1A (8 bars, beats 96..128) — "你说把爱渐渐放下会走更远..."
  writeChorusA(cursor, 'chorus', 0.0, false);
  cursor += 32;

  // 5. 副歌 1B (8 bars, beats 128..160) — "或许命运的签只让我们遇见..."
  writeChorusB(cursor, 'chorus', 0.02, false);
  cursor += 32;

  // 6. 间奏 Interlude (8 bars, beats 160..192)
  writeInterlude(cursor);
  cursor += 32;

  // 7. 主歌 2A (8 bars, beats 192..224) — "冷咖啡离开了杯垫..." (flowing)
  writeVerseA(cursor, 'flowing', 0.02);
  cursor += 32;

  // 8. 主歌 2B (8 bars, beats 224..256) — "最美的不是下雨天..." (building)
  writeVerseB(cursor, 'chorus', 0.03);
  cursor += 32;

  // 9. 副歌 2A (8 bars, beats 256..288) — Full octave soaring climax!
  writeChorusA(cursor, 'climax', 0.05, true);
  cursor += 32;

  // 10. 副歌 2B (8 bars, beats 288..320) — Grand Finale Climax!
  writeChorusB(cursor, 'climax', 0.06, true);
  cursor += 32;

  // 11. 尾奏 Outro (8 bars, beats 320..352, graceful ritardando!)
  writeOutro(cursor);
  cursor += 32;

  const finalEnd = beatToSec(cursor) + 3.5;
  sustain.push({ time: finalEnd, down: false });

  notes.sort((a, b) => a.time - b.time);
  sustain.sort((a, b) => a.time - b.time);

  return {
    id: 'secret-jay',
    title: '不能说的秘密（完整版）',
    subtitle: '周杰伦 · G大调钢琴独奏',
    notes,
    sustain,
  };
}
