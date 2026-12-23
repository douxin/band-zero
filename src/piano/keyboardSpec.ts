export interface PianoKeySpec {
  /** MIDI note number: 21 (A0) through 108 (C8) */
  midi: number;
  /** 0-based index among all 88 keys (0 = A0, 87 = C8) */
  index: number;
  /** Standard note name like "A0", "C#4", "C8" */
  name: string;
  /** Flat enharmonic alias for black keys like "Db4" */
  flatName: string;
  /** Pitch class 0..11 (0=C, 1=C#, ..., 11=B) */
  pitchClass: number;
  /** Scientific octave number (0..8) */
  octave: number;
  /** True for the 36 black sharp/flat keys */
  isBlack: boolean;
  /** 0..51 index for white keys, -1 for black keys */
  whiteIndex: number;
  /** Exact 12-TET frequency in Hz (A4 = 440.00 Hz) */
  frequency: number;
  /** Real grand pianos have no dampers on top treble keys (above F#6 / MIDI 90) */
  hasDamper: boolean;
  /** Center X position in meters (centered around 0 for the full 88-key bed) */
  x: number;
  /** Front pad center-to-center width or actual top width in meters */
  width: number;
  /** For white keys: exact left/right X of the narrow upper tail between adjacent black keys (local to key center X) */
  tailLeftLocal: number;
  tailRightLocal: number;
}

/**
 * Physical dimensions in meters, faithful to a Steinway & Sons Model D Concert Grand.
 */
export const PIANO_DIMENSIONS = {
  // 52 white keys across 1.22408 m
  WHITE_KEY_PITCH: 0.02354,
  WHITE_KEY_WIDTH: 0.02238, // ~1.16 mm crisp dark crevice between white keys
  WHITE_KEY_LENGTH: 0.150, // 150 mm total exposed key length (from felt bushing to front lip)
  WHITE_KEY_FRONT_LENGTH: 0.052, // 52 mm front playing pad in front of black keys
  WHITE_KEY_HEIGHT: 0.022, // 22 mm wood key lever height
  WHITE_KEY_TOP_THICKNESS: 0.0024, // 2.4 mm ivory/mineral keytop wafer
  WHITE_KEY_LIP_OVERHANG: 0.0018, // 1.8 mm classic front lip overhang

  // 36 black keys: tapered trapezoidal ebony profile with sloped front ramp
  BLACK_KEY_WIDTH_BASE: 0.0124,
  BLACK_KEY_WIDTH_TOP: 0.0096,
  BLACK_KEY_LENGTH_BASE: 0.096,
  BLACK_KEY_LENGTH_TOP: 0.0865, // 9.5 mm angled front ramp
  BLACK_KEY_HEIGHT: 0.0128, // 12.8 mm rise above white key surface
  BLACK_KEY_CLEARANCE: 0.0011, // 1.1 mm gap between white key notch and black key base

  // Mechanical action pivot & key dip
  WHITE_KEY_PIVOT_Z: -0.105, // balance rail pin behind midpoint
  BLACK_KEY_PIVOT_Z: -0.115,
  WHITE_KEY_DIP_RAD: 0.044, // ~10.2 mm front edge depression
  BLACK_KEY_DIP_RAD: 0.046, // ~9.5 mm depression

  // Keyboard bed span
  NUM_WHITE_KEYS: 52,
  NUM_BLACK_KEYS: 36,
  TOTAL_KEYS: 88,
  KEYBOARD_SPAN: 52 * 0.02354, // 1.22408 m

  // Keytop surface Y reference height (world Y = 0.74 m standard concert keyboard height)
  KEYTOP_Y: 0.74,
  // Front edge of white keys at Z = +0.075, back edge under fallboard at Z = -0.075
  KEY_FRONT_Z: 0.075,
  KEY_BACK_Z: -0.075,
} as const;

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

/**
 * Authentic Steinway / concert grand asymmetric horizontal offsets for black keys
 * relative to the seam between their two bordering white keys (in meters).
 * On a real physical piano, black keys are NOT mathematically centered on seams:
 * C# shifts slightly left, D# slightly right; F# left, G# centered, A# right.
 */
const BLACK_KEY_OFFSETS: Record<number, number> = {
  1: -0.00145, // C#
  3: +0.00145, // D#
  6: -0.00175, // F#
  8: 0.0, // G#
  10: +0.00175, // A#
};

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Build the complete 88-key specification (MIDI 21 A0 to MIDI 108 C8)
 * with exact physical positions, frequencies, and white-key tail notch geometry.
 */
export function buildKeyboardSpec(): PianoKeySpec[] {
  const {
    WHITE_KEY_PITCH,
    WHITE_KEY_WIDTH,
    BLACK_KEY_WIDTH_BASE,
    BLACK_KEY_CLEARANCE,
    KEYBOARD_SPAN,
  } = PIANO_DIMENSIONS;

  const startX = -KEYBOARD_SPAN / 2 + WHITE_KEY_PITCH / 2;
  const rawKeys: PianoKeySpec[] = [];
  let whiteCounter = 0;

  for (let midi = 21; midi <= 108; midi++) {
    const pitchClass = midi % 12;
    const octave = Math.floor(midi / 12) - 1;
    const isBlack = BLACK_PITCH_CLASSES.has(pitchClass);
    const name = `${SHARP_NAMES[pitchClass]}${octave}`;
    const flatName = `${FLAT_NAMES[pitchClass]}${octave}`;
    const frequency = midiToFrequency(midi);
    // Real concert grands omit dampers above F#6 (MIDI 90)
    const hasDamper = midi <= 90;

    if (!isBlack) {
      const x = startX + whiteCounter * WHITE_KEY_PITCH;
      rawKeys.push({
        midi,
        index: midi - 21,
        name,
        flatName,
        pitchClass,
        octave,
        isBlack: false,
        whiteIndex: whiteCounter,
        frequency,
        hasDamper,
        x,
        width: WHITE_KEY_WIDTH,
        tailLeftLocal: -WHITE_KEY_WIDTH / 2,
        tailRightLocal: WHITE_KEY_WIDTH / 2,
      });
      whiteCounter++;
    } else {
      // Positioned on the seam between the previous white key (whiteCounter - 1) and next white key (whiteCounter)
      const seamX = startX + (whiteCounter - 0.5) * WHITE_KEY_PITCH;
      const offset = BLACK_KEY_OFFSETS[pitchClass] ?? 0;
      const x = seamX + offset;
      rawKeys.push({
        midi,
        index: midi - 21,
        name,
        flatName,
        pitchClass,
        octave,
        isBlack: true,
        whiteIndex: -1,
        frequency,
        hasDamper,
        x,
        width: BLACK_KEY_WIDTH_BASE,
        tailLeftLocal: -BLACK_KEY_WIDTH_BASE / 2,
        tailRightLocal: BLACK_KEY_WIDTH_BASE / 2,
      });
    }
  }

  // Second pass: compute exact physical upper-tail notch boundaries for every white key
  // based on whether its immediate lower (midi - 1) or upper (midi + 1) neighbor is a black key.
  const halfBlackPlusGap = BLACK_KEY_WIDTH_BASE / 2 + BLACK_KEY_CLEARANCE;
  const byMidi = new Map<number, PianoKeySpec>(rawKeys.map((k) => [k.midi, k]));

  for (const key of rawKeys) {
    if (key.isBlack) continue;

    let leftWorld = key.x - WHITE_KEY_WIDTH / 2;
    let rightWorld = key.x + WHITE_KEY_WIDTH / 2;

    const lowerNeighbor = byMidi.get(key.midi - 1);
    if (lowerNeighbor?.isBlack) {
      leftWorld = Math.max(leftWorld, lowerNeighbor.x + halfBlackPlusGap);
    }

    const upperNeighbor = byMidi.get(key.midi + 1);
    if (upperNeighbor?.isBlack) {
      rightWorld = Math.min(rightWorld, upperNeighbor.x - halfBlackPlusGap);
    }

    key.tailLeftLocal = leftWorld - key.x;
    key.tailRightLocal = rightWorld - key.x;
  }

  return rawKeys;
}

export const KEYBOARD_KEYS: readonly PianoKeySpec[] = buildKeyboardSpec();
export const KEY_BY_MIDI: ReadonlyMap<number, PianoKeySpec> = new Map(
  KEYBOARD_KEYS.map((k) => [k.midi, k])
);
