import { INSTRUMENT_BY_ID } from '../../shared/instruments';
import { perform } from '../../shared/performance';
import { timedLane, valueAt } from '../automation';
import type { Score } from '../../shared/schema';
import { compileTimeline } from '../../shared/timeline';

const PPQ = 480;
const melodicChannels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

// One kit per port keeps channel-wide controls independent across drum tracks.
export function midiPortCount(score: Score): number {
  const kits = score.tracks.filter(t => INSTRUMENT_BY_ID.get(t.instrument)?.isPercussion).length;
  return Math.max(kits, Math.ceil((score.tracks.length - kits) / melodicChannels.length));
}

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
  const ports = midiPortCount(score);
  if (ports > 128) throw new Error('所需 MIDI 端口超过 128 个，请分组导出或使用 WAV。');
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
      if (seg.curve === 'step' || seg.endBpm === seg.startBpm) {
        metaEvents.push({
          tick: Math.round(seg.startBeat * PPQ),
          order: 2,
          bytes: tempoMetaBytes(seg.startBpm),
        });
        if (seg.endBpm !== seg.startBpm) {
          metaEvents.push({ tick: Math.round(seg.endBeat * PPQ), order: 2, bytes: tempoMetaBytes(seg.endBpm) });
        }
      } else {
        // Match elapsed time over each interval instead of accumulating ramp error.
        const stepBeats = 0.25;
        const steps = Math.max(1, Math.ceil((seg.endBeat - seg.startBeat) / stepBeats));
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const b = seg.startBeat + (seg.endBeat - seg.startBeat) * frac;
          const next = seg.startBeat + (seg.endBeat - seg.startBeat) * ((i + 1) / steps);
          const bpm = i === steps ? seg.endBpm
            : (60 * (next - b)) / (timeline.beatToSec(next) - timeline.beatToSec(b));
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

  // Preserve single-port files. For larger ensembles, put FF 21 before channel events.
  let melodicCursor = 0;
  let kitCursor = 0;

  for (const { track, notes } of timeline.tracks) {
    const spec = INSTRUMENT_BY_ID.get(track.instrument);
    if (!spec) continue;

    const index = spec.isPercussion ? kitCursor++ : melodicCursor++;
    const port = spec.isPercussion ? index : Math.floor(index / melodicChannels.length);
    const channel = spec.isPercussion ? 9 : melodicChannels[index % melodicChannels.length];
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
    if (ports > 1) events.push({ tick: 0, order: -1, bytes: metaEvent(0x21, [port]) });

    for (const s of track.controls?.sustain ?? []) {
      events.push({
        tick: Math.round(s.beat * PPQ),
        order: 5,
        bytes: [0xb0 | channel, 64, s.down ? 127 : 0],
      });
    }

    const played = perform(notes).sort((a,b) => a.startSec - b.startSec);
    const controls = track.controls;
    const tickAt = (time: number) => Math.round(timeline.secToBeat(time) * PPQ);
    function cc(tick: number, number: number, value: number, order = 7) {
      events.push({ tick, order, bytes: [0xb0 | channel, number, Math.max(0, Math.min(127, Math.round(value)))] });
    }
    // Sample ramps in performance time, including tempo changes.
    for (const [name, controller, initial] of [
      ['expression', 11, 1], ['volume', 7, mix.volume], ['pan', 10, mix.pan],
      ['reverbSend', 91, mix.reverbSend], ['vibratoDepth', 1, 0], ['vibratoRate', 76, 5.5],
    ] as const) {
      const lane = timedLane(controls?.[name] ?? [], initial, timeline);
      let previous = -1;
      for (let i = 0; i < lane.length; i++) {
        const to = lane[i], from = lane[i-1] ?? to;
        const steps = Math.max(1, Math.min(256, Math.ceil((to.time - from.time)*32)));
        for (let j = 1; j <= steps; j++) {
          const v = from.value + (to.value - from.value)*j/steps;
          const normalized = name === 'pan' ? (1+v)/2 : name === 'vibratoDepth' ? v/100 : name === 'vibratoRate' ? v/12 : v;
          const value = Math.round(normalized * 127);
          if (value !== previous) cc(tickAt(from.time + (to.time-from.time)*j/steps), controller, value);
          previous = value;
        }
      }
    }
    const bendLane = timedLane(controls?.pitchBend ?? [], 0, timeline);
    const slides = played.filter(n => n.articulation === 'portamento');
    if (slides.length || bendLane.length) {
      // RPN 0 selects pitch bend sensitivity, then null out the selection.
      const range = Math.min(127, Math.ceil(slides.reduce((r,n) =>
        Math.max(r, Math.abs(n.targetMidi! - n.midi) + (bendLane.length ? 12 : 0)), 12)));
      for (const [number, value] of [[101,0],[100,0],[6,range],[38,0],[101,127],[100,127]]) cc(0,number,value,5);
      const times = new Set<number>();
      function sample(a: number, b: number) {
        const steps = Math.max(1, Math.min(4096, Math.ceil((b-a)*60)));
        for (let j=0; j<steps; j++) times.add(a + (b-a)*j/steps);
        times.add(b);
      }
      bendLane.forEach((p,i) => sample(bendLane[i-1]?.time ?? p.time,p.time));
      for (const n of slides) sample(n.startSec,n.endSec);
      let cursor = 0;
      for (const t of [...times].sort((a,b) => a-b)) {
        while (slides[cursor]?.endSec <= t) cursor++;
        const n = slides[cursor];
        const glide = n && t >= n.startSec ? (n.targetMidi! - n.midi)*(t-n.startSec)/n.durationSec : 0;
        const value = glide + (bendLane.length ? valueAt(bendLane,t) : 0);
        const raw = Math.max(0, Math.min(16383, Math.round(8192 + value*8192/range)));
        events.push({ tick: tickAt(t), order: 8, bytes: [0xe0 | channel, raw & 127, raw >> 7] });
      }
    }

    // Use the same humanized onsets, articulations and velocities as playback.
    // A late note-off must not cut off a subsequent strike of the same pitch.
    const lastOff = new Map<number, RawMidiEvent>();
    for (const note of played) {
      const { midi } = note;
      const startTick = Math.round(timeline.secToBeat(note.startSec) * PPQ);
      if (note.articulation === 'vibrato' && !controls?.vibratoDepth?.length) {
        cc(startTick, 1, 40, 9);
        cc(tickAt(note.endSec), 1, 0);
      }
      const previous = lastOff.get(midi);
      if (previous && previous.tick > startTick) previous.tick = startTick;
      const velByte = Math.max(1, Math.min(127, Math.round(note.velocity * 127)));
      events.push({
        tick: startTick,
        order: 10,
        bytes: [0x90 | channel, midi & 0x7f, velByte],
      });
      const off = {
        tick: Math.max(startTick + 1, Math.round(timeline.secToBeat(note.endSec) * PPQ)),
        order: 6,
        bytes: [0x80 | channel, midi & 0x7f, 0],
      };
      lastOff.set(midi, off);
      events.push(off);
    }

    chunks.push(buildTrackChunk(events));
  }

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
