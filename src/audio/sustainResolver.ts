import type { CompiledNoteEvent, CompiledSustainEvent } from '../shared/timeline';

export interface ScheduledNoteSpan {
  note: CompiledNoteEvent;
  /** Effective audio release time in seconds (extended by sustain pedal, clipped on same-pitch re-strike) */
  releaseSec: number;
}

/**
 * Deterministically resolve each note's effective acoustic release time taking sustain pedal
 * spans and same-pitch re-articulations into account. Works identically for live lookahead
 * playback, seeking, and OfflineAudioContext WAV rendering.
 */
export function resolveSustainedNoteSpans(
  notes: readonly CompiledNoteEvent[],
  sustainEvents: readonly CompiledSustainEvent[],
  supportsSustain: boolean
): ScheduledNoteSpan[] {
  if (notes.length === 0) return [];

  // Microtiming can reverse chronological order within a chord or across beats.
  notes = [...notes].sort((a, b) => a.startSec - b.startSec);
  const sortedSustain = supportsSustain
    ? [...sustainEvents].sort((a, b) => a.timeSec - b.timeSec)
    : [];

  // Precompute next start time of the exact same MIDI note for realistic re-strike damping
  const nextSameMidiStart = new Float64Array(notes.length);
  nextSameMidiStart.fill(Number.POSITIVE_INFINITY);
  const lastIdxByMidi = new Map<number, number>();
  for (let i = notes.length - 1; i >= 0; i--) {
    const midi = notes[i].midi;
    const nextIdx = lastIdxByMidi.get(midi);
    if (nextIdx !== undefined) {
      nextSameMidiStart[i] = notes[nextIdx].startSec;
    }
    lastIdxByMidi.set(midi, i);
  }

  const isSustainDownAt = (timeSec: number): boolean => {
    let down = false;
    for (const ev of sortedSustain) {
      if (ev.timeSec <= timeSec + 1e-4) {
        down = ev.down;
      } else {
        break;
      }
    }
    return down;
  };

  const nextSustainLiftAfter = (timeSec: number): number | null => {
    for (const ev of sortedSustain) {
      if (ev.timeSec > timeSec + 1e-4 && !ev.down) {
        return ev.timeSec;
      }
    }
    return null;
  };

  return notes.map((note, idx) => {
    let releaseSec = note.endSec;

    if (supportsSustain && sortedSustain.length > 0 && isSustainDownAt(note.endSec)) {
      const liftTime = nextSustainLiftAfter(note.endSec);
      if (liftTime !== null) {
        releaseSec = Math.max(releaseSec, liftTime);
      } else {
        // Pedal stayed down until piece end — allow generous natural ring
        releaseSec = note.endSec + 2.5;
      }
    }

    // Re-striking the exact same key damps the prior sounding instance smoothly
    const nextSame = nextSameMidiStart[idx];
    if (Number.isFinite(nextSame) && releaseSec > nextSame) {
      releaseSec = Math.max(note.startSec + 0.025, nextSame);
    }

    return { note, releaseSec };
  });
}
