import type { CurveKey, CurvePoint, Track } from '../shared/schema';
import type { CompiledNoteEvent, CompiledTimeline } from '../shared/timeline';
import { withInitial } from '../shared/performance';
import type { ActiveVoiceHandle } from './PianoPhysicalEngine';

type Lane = { time: number; value: number }[];
export function timedLane(points: CurvePoint[], initial: number, timeline: CompiledTimeline): Lane {
  return withInitial(points, initial).map(p => ({ time: timeline.beatToSec(p.beat), value: p.value }));
}

export function valueAt(points: Lane, time: number) {
  if (!points.length) throw new Error('An automation lane needs at least one point');
  let lo = 0, hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].time <= time) lo = mid + 1;
    else hi = mid;
  }
  const a = points[Math.max(0, lo - 1)], b = points[lo];
  return !lo || !b ? a.value : a.value + (b.value - a.value) * (time - a.time) / (b.time - a.time);
}

// Track volume stays separate from the mute/solo fader. Seek resumes between
// control points instead of replaying the beginning of a crescendo.
export function automateMix(ctx: BaseAudioContext, track: Track, timeline: CompiledTimeline,
  input: GainNode, pan: StereoPannerNode, send: GainNode, volume: number) {
  const lanes: { param: AudioParam; points: Lane }[] = [];
  function bind(key: CurveKey, param: AudioParam, initial: number) {
    const points = track.controls?.[key];
    if (points?.length) lanes.push({ param, points: timedLane(points, initial, timeline) });
  }
  let output = input;
  for (const key of ['volume', 'expression'] as const) {
    if (!track.controls?.[key]?.length) continue;
    const gain = ctx.createGain();
    output.connect(gain);
    output = gain;
    bind(key, gain.gain, key === 'volume' ? volume : 1);
  }
  output.connect(pan);
  bind('pan', pan.pan, pan.pan.value);
  bind('reverbSend', send.gain, send.gain.value);
  return (from: number, start: number) => {
    for (const { param, points } of lanes) {
      param.cancelScheduledValues(ctx.currentTime);
      param.setValueAtTime(valueAt(points, from), start);
      for (const p of points) if (p.time > from) param.linearRampToValueAtTime(p.value, start + (p.time - from));
    }
  };
}

export function pitchAutomation(ctx: BaseAudioContext, track: Track, timeline: CompiledTimeline) {
  const c = track.controls;
  const bends = timedLane(c?.pitchBend ?? [], 0, timeline);
  const depths = timedLane(c?.vibratoDepth ?? [], 0, timeline);
  const rates = timedLane(c?.vibratoRate ?? [], 5.5, timeline);
  return (voice: ActiveVoiceHandle | null, n: CompiledNoteEvent, start: number, from = n.startSec) => {
    if (!voice?.detunes?.length) return voice;
    const slide = n.articulation === 'portamento' ? (n.targetMidi! - n.midi) * 100 : 0;
    const vibrato = n.articulation === 'vibrato';
    if (!bends.length && !depths.length && !slide && !vibrato) return voice;
    const end = from + voice.stopTime - start;
    const drive = (param: AudioParam, points: Lane, base: number, scale = 1, glide = 0) => {
      const times = new Set([from, end]);
      if (glide && n.endSec > from && n.endSec < end) times.add(n.endSec);
      for (const p of points) if (p.time > from && p.time < end) times.add(p.time);
      for (const t of [...times].sort((a,b) => a-b)) {
        const value = (points.length ? valueAt(points, t) : base) * scale +
          glide * Math.min(1, (t - n.startSec) / n.durationSec);
        if (t === from) param.setValueAtTime(value, start);
        else param.linearRampToValueAtTime(value, start + (t - from));
      }
    };
    const sources: AudioScheduledSourceNode[] = [];
    if (bends.length || slide) {
      const bend = ctx.createConstantSource();
      drive(bend.offset, bends, 0, 100, slide);
      for (const detune of voice.detunes) bend.connect(detune);
      sources.push(bend);
    }
    if (depths.length || vibrato) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      drive(lfo.frequency, rates, 5.5);
      drive(depth.gain, depths, 24);
      lfo.connect(depth);
      for (const detune of voice.detunes) depth.connect(detune);
      sources.push(lfo);
    }
    for (const source of sources) {
      source.start(start);
      source.stop(voice.stopTime);
      source.onended = () => source.disconnect();
    }
    const stop = voice.stopImmediately;
    voice.stopImmediately = time => {
      for (const source of sources) source.stop(time + .03);
      stop(time);
    };
    return voice;
  };
}
