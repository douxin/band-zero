import { DRUM_BY_ID, INSTRUMENT_BY_ID } from '../../shared/instruments';
import { parsePitchToMidi } from '../../shared/musicTheory';
import type { Score } from '../../shared/schema';
import { compileTimeline } from '../../shared/timeline';

const PPQ = 480;

interface RawMidiEvent {
  tick: number;
  order: number;
  bytes: number[];
}

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function utf8Bytes(text: string): number[] {
  return Array.from(new TextEncoder().encode(text));
}

function metaEvent(type: number, data: number[]): number[] {
  return [0xff, type, ...encodeVlq(data.length), ...data];
}

function tempoMetaBytes(bpm: number): number[] {
  const mpq = Math.max(1, Math.round(60_000_000 / Math.max(20, Math.min(320, bpm))));
  return metaEvent(0x51, [(mpq >> 16) & 0xff, (mpq >> 8) & 0xff, mpq & 0xff]);
}

function timeSigMetaBytes(numerator: number, denominator: number): number[] {
  const denomPow = Math.max(0, Math.round(Math.log2(denominator)));
  return metaEvent(0x58, [numerator, denomPow, 24, 8]);
}

function buildTrackChunk(events: RawMidiEvent[]): Uint8Array {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let prevTick = 0;

  for (const ev of sorted) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    body.push(...encodeVlq(delta), ...ev.bytes);
  }

  // End of Track meta event
  body.push(0x00, 0xff, 0x2f, 0x00);

  const chunk = new Uint8Array(8 + body.length);
  chunk.set([0x4d, 0x54, 0x72, 0x6b], 0); // "MTrk"
  const len = body.length;
  chunk[4] = (len >>> 24) & 0xff;
  chunk[5] = (len >>> 16) & 0xff;
  chunk[6] = (len >>> 8) & 0xff;
  chunk[7] = len & 0xff;
  chunk.set(body, 8);
  return chunk;
}

/**
 * Export a multi-track Score to a standard Type-1 Standard MIDI File (.mid).
 */
export function exportScoreToMidiBytes(score: Score): Uint8Array {
  const timeline = compileTimeline(score);
  const chunks: Uint8Array[] = [];

  // Track 0: Conductor / Meta track (title, time signature, tempo map)
  const metaEvents: RawMidiEvent[] = [
    { tick: 0, order: 0, bytes: metaEvent(0x03, utf8Bytes(score.meta.title)) },
    {
      tick: 0,
      order: 1,
      bytes: timeSigMetaBytes(score.timing.timeSignature.numerator, score.timing.timeSignature.denominator),
    },
  ];

  if (score.timing.tempoMap && score.timing.tempoMap.length > 0) {
    const sortedMap = [...score.timing.tempoMap].sort((a, b) => a.startBeat - b.startBeat);
    if (sortedMap[0].startBeat > 0) {
      metaEvents.push({ tick: 0, order: 2, bytes: tempoMetaBytes(score.timing.bpm) });
    }
    for (const seg of sortedMap) {
      if (seg.curve === 'step' || Math.abs(seg.endBpm - seg.startBpm) < 0.25) {
        metaEvents.push({
          tick: Math.round(seg.startBeat * PPQ),
          order: 2,
          bytes: tempoMetaBytes(seg.startBpm),
        });
      } else {
        // Sample linear accelerando / ritardando smoothly every 0.5 beats
        const stepBeats = 0.5;
        const steps = Math.max(1, Math.ceil((seg.endBeat - seg.startBeat) / stepBeats));
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const b = seg.startBeat + (seg.endBeat - seg.startBeat) * frac;
          const bpm = seg.startBpm + (seg.endBpm - seg.startBpm) * frac;
          metaEvents.push({
            tick: Math.round(b * PPQ),
            order: 2,
            bytes: tempoMetaBytes(bpm),
          });
        }
      }
    }
  } else {
    metaEvents.push({ tick: 0, order: 2, bytes: tempoMetaBytes(score.timing.bpm) });
  }

  // Section markers as MIDI Marker meta events
  for (const sec of score.sections ?? []) {
    metaEvents.push({
      tick: Math.round(sec.startBeat * PPQ),
      order: 3,
      bytes: metaEvent(0x06, utf8Bytes(sec.name)),
    });
  }

  chunks.push(buildTrackChunk(metaEvents));

  // Allocate MIDI channels (skipping channel 9 reserved for percussion)
  const melodicChannels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
  let melodicCursor = 0;

  for (const track of score.tracks) {
    const spec = INSTRUMENT_BY_ID.get(track.instrument);
    if (!spec) continue;

    const channel = spec.isPercussion
      ? 9
      : melodicChannels[melodicCursor++ % melodicChannels.length];
    const mix = track.mix ?? spec.defaultMix;

    const events: RawMidiEvent[] = [
      { tick: 0, order: 0, bytes: metaEvent(0x03, utf8Bytes(track.name)) },
      { tick: 0, order: 1, bytes: [0xc0 | channel, spec.gmProgram & 0x7f] },
      // CC7 Channel Volume
      { tick: 0, order: 2, bytes: [0xb0 | channel, 7, Math.round(mix.volume * 127)] },
      // CC10 Stereo Pan (0..127, center=64)
      { tick: 0, order: 3, bytes: [0xb0 | channel, 10, Math.round((mix.pan + 1) * 63.5)] },
      // CC91 Reverb Send
      { tick: 0, order: 4, bytes: [0xb0 | channel, 91, Math.round(mix.reverbSend * 127)] },
    ];

    for (const s of track.controls?.sustain ?? []) {
      events.push({
        tick: Math.round(s.beat * PPQ),
        order: 5,
        bytes: [0xb0 | channel, 64, s.down ? 127 : 0],
      });
    }

    for (const note of track.notes) {
      let midi = 60;
      if (spec.isPercussion && note.drum) {
        midi = DRUM_BY_ID.get(note.drum)?.midi ?? 36;
      } else if (note.pitch !== undefined) {
        midi = parsePitchToMidi(note.pitch);
      }

      const startTick = Math.max(0, Math.round(note.startBeat * PPQ));
      let durFactor = 1.0;
      if (note.articulation === 'staccato') durFactor = 0.55;
      else if (note.articulation === 'legato') durFactor = 1.04;
      const durTicks = Math.max(12, Math.round(note.durationBeats * durFactor * PPQ));

      const velBoost = note.articulation === 'accent' ? Math.min(1, note.velocity * 1.15) : note.velocity;
      const velByte = Math.max(1, Math.min(127, Math.round(velBoost * 127)));

      events.push({
        tick: startTick,
        order: 10,
        bytes: [0x90 | channel, midi & 0x7f, velByte],
      });
      events.push({
        tick: startTick + durTicks,
        order: 6, // Note-Off slightly precedes simultaneous Note-On of same pitch
        bytes: [0x80 | channel, midi & 0x7f, 0],
      });
    }

    chunks.push(buildTrackChunk(events));
  }

  // Ensure timeline reference is valid (for completeness)
  void timeline.totalBeats;

  // Header chunk: MThd (6 bytes): format 1, numTracks, PPQ
  const numTracks = chunks.length;
  const header = new Uint8Array([
    0x4d,
    0x54,
    0x68,
    0x64,
    0x00,
    0x00,
    0x00,
    0x06,
    0x00,
    0x01,
    (numTracks >> 8) & 0xff,
    numTracks & 0xff,
    (PPQ >> 8) & 0xff,
    PPQ & 0xff,
  ]);

  const totalLen = header.length + chunks.reduce((sum, c) => sum + c.length, 0);
  const output = new Uint8Array(totalLen);
  output.set(header, 0);
  let offset = header.length;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

export function exportScoreToMidiBlob(score: Score): Blob {
  const bytes = exportScoreToMidiBytes(score);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/midi' });
}
