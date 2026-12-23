import type { CurvePoint } from './schema';
import type { CompiledNoteEvent } from './timeline';

// Keep the editable events intact. All renderers share the same performed attacks.
export function perform(notes: CompiledNoteEvent[]): CompiledNoteEvent[] {
  return notes.flatMap(n => {
    const a = n.articulation;
    if (a === 'harmonics') return [{ ...n, midi: Math.min(127, n.midi + 12), velocity: n.velocity * .66 }];
    const slide = a === 'glissando';
    const rate = a === 'roll' ? 15 : a === 'tremolo-picking' ? 11 : a === 'tremolo' ? 8 : 0;
    if (!rate && !slide) return [n];
    const delta = (n.targetMidi ?? n.midi) - n.midi;
    const count = slide ? Math.abs(delta) + 1 : Math.max(1, Math.min(4096, Math.round(n.durationSec * rate)));
    const step = n.durationSec / count;
    return Array.from({ length: count }, (_, i) => {
      const startSec = n.startSec + i * step;
      const durationSec = step * (i === count - 1 ? 1 : .91);
      return { ...n, startSec, endSec: startSec + durationSec, durationSec,
        midi: slide ? n.midi + Math.sign(delta) * i : n.midi,
        velocity: n.velocity * (slide ? .89 : [1, .76, .89, .81][i % 4]) };
    });
  });
}

export function withInitial(points: CurvePoint[], value: number) {
  return points[0]?.beat > 0 ? [{ beat: 0, value }, ...points] : points;
}
