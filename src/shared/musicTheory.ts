export const NOTE_NAMES_SHARP = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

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

export function parsePitchToMidi(pitch: string | number): number {
  if (typeof pitch === 'number') {
    if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) {
      throw new Error(`Invalid MIDI pitch number: ${pitch} (must be integer 0..127)`);
    }
    return pitch;
  }

  const trimmed = pitch.trim();
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid pitch name: "${pitch}" (expected format like C4, F#3, Bb5)`);
  }

  const letter = match[1].toUpperCase();
  const accidental = match[2];
  const octave = Number(match[3]);
  const key = `${letter}${accidental}`;
  const semitone = NOTE_SEMITONES[key];
  if (semitone === undefined) {
    throw new Error(`Unsupported pitch name: "${pitch}"`);
  }

  const midi = (octave + 1) * 12 + semitone;
  if (midi < 0 || midi > 127) {
    throw new Error(`Pitch "${pitch}" resolves to MIDI ${midi}, out of valid range 0..127`);
  }
  return midi;
}

export function isValidPitch(pitch: string | number): boolean {
  try {
    parsePitchToMidi(pitch);
    return true;
  } catch {
    return false;
  }
}

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const pitchClass = clamped % 12;
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES_SHARP[pitchClass]}${octave}`;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function beatToBarInfo(
  beat: number,
  numerator: number,
  denominator: number
): { bar: number; beatInBar: number; beatsPerBar: number } {
  // Beats are expressed in quarter-note units: e.g. 4/4 -> 4 beats/bar, 3/4 -> 3, 6/8 -> 3
  const beatsPerBar = numerator * (4 / denominator);
  const safeBeat = Math.max(0, beat);
  const bar = Math.floor(safeBeat / beatsPerBar) + 1;
  const beatInBar = (safeBeat % beatsPerBar) + 1;
  return { bar, beatInBar, beatsPerBar };
}
