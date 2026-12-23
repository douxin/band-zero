import { INSTRUMENT_BY_ID } from '../shared/instruments';
import type { CompiledNoteEvent } from '../shared/timeline';
import { renderEffect } from './cinematic';
import { PianoPhysicalEngine, type ActiveVoiceHandle } from './PianoPhysicalEngine';
import { SoundfontEngine } from './SoundfontEngine';
import { SynthEngine } from './SynthEngine';
import { selectSample, type Bank } from './soundBanks';

// One dispatch path for audition, live playback and offline export.
export class VoiceRenderer {
  private active = new Set<ActiveVoiceHandle>();
  constructor(private ctx: BaseAudioContext, private piano: PianoPhysicalEngine,
    private synth: SynthEngine, private sf: SoundfontEngine | null, private bank: Bank) {}

  play(out: AudioNode, n: CompiledNoteEvent, start: number, end: number, offset = 0): ActiveVoiceHandle | null {
    const spec = INSTRUMENT_BY_ID.get(n.instrument)!;
    const layer = selectSample(this.bank, n.instrument, n.midi, n.velocity, n.articulation, spec.isPercussion);
    if (layer) {
      return this.buffer(out, layer.buffer, 2 ** ((n.midi-layer.key)/12), start, end, n.velocity, offset);
    }
    const args = [n.midi, start, end, n.velocity] as const;
    switch (spec.engine) {
      case 'piano-physical': return this.piano.scheduleNote(out, ...args);
      case 'pipe-organ': return this.synth.scheduleOrgan(out, ...args);
      case 'synth-pad': return this.synth.schedulePad(out, ...args);
      case 'synth-lead': return this.synth.scheduleLead(out, ...args);
      case 'soundfont': {
        const id = n.articulation === 'pizzicato' && spec.category === 'strings' ? 'pizzicato-strings' : n.instrument;
        return this.sf?.scheduleNote(out, id, ...args, n.articulation, n.customVibrato) ?? null;
      }
      case 'cinematic': {
        const duration = Math.max(.03, end - start + offset);
        const rate = 24000;
        const data = renderEffect(n.instrument, n.midi, duration, rate);
        const buffer = this.ctx.createBuffer(1, data.length, rate);
        buffer.getChannelData(0).set(data);
        const trim = n.instrument === 'braam' || n.instrument === 'sub-drop' ? .55 : 1;
        return this.buffer(out, buffer, 1, start, end, n.velocity * trim, offset);
      }
    }
  }

  private buffer(out: AudioNode, buffer: AudioBuffer, rate: number, start: number, end: number, velocity: number, offset: number) {
    if (offset * rate >= buffer.duration) return null;
    const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(rate, start);
    const stopTime = Math.min(start + buffer.duration/rate - offset, end + .15);
    gain.gain.setValueAtTime(velocity, start);
    gain.gain.setValueAtTime(velocity, Math.min(end, Math.max(start, stopTime - .006)));
    gain.gain.linearRampToValueAtTime(0, stopTime);
    source.connect(gain);
    gain.connect(out);
    const handle: ActiveVoiceHandle = {
      stopTime, detunes: [source.detune],
      disconnect: () => { source.disconnect(); gain.disconnect(); this.active.delete(handle); },
      stopImmediately: time => {
        gain.gain.cancelScheduledValues(time);
        gain.gain.setTargetAtTime(0, time, .006);
        source.stop(time + .03);
      },
    };
    if (!(typeof OfflineAudioContext !== 'undefined' && this.ctx instanceof OfflineAudioContext)) {
      this.active.add(handle);
      source.onended = handle.disconnect;
    }
    source.start(start, offset * rate);
    source.stop(stopTime);
    return handle;
  }

  stop() {
    this.piano.stopAll();
    this.synth.stopAll();
    this.sf?.stopAll();
    for (const voice of this.active) voice.stopImmediately(this.ctx.currentTime);
    this.active.clear();
  }
}
