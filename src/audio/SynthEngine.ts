import { midiToFrequency } from '../shared/musicTheory';
import type { ActiveVoiceHandle } from './PianoPhysicalEngine';

/**
 * Built-in Offline Web Audio synthesizer for pads, leads and pipe organ.
 * Works identically on AudioContext and OfflineAudioContext.
 */
export class SynthEngine {
  private ctx: BaseAudioContext;
  private activeHandles = new Set<ActiveVoiceHandle>();
  private isOffline: boolean;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.isOffline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
  }

  private organWave?: PeriodicWave;

  public scheduleOrgan(
    output: AudioNode, midi: number, startTime: number, releaseTime: number, velocity: number
  ): ActiveVoiceHandle {
    // Principal chorus: 8', 4', 2 2/3' and 2' ranks, with a quiet, slightly detuned octave.
    const ctx = this.ctx;
    const partials = new Float32Array([0, 1, 0.62, 0.31, 0.42, 0.09, 0.14, 0.04, 0.08]);
    this.organWave ??= ctx.createPeriodicWave(new Float32Array(partials.length), partials);
    const amp = ctx.createGain();
    const end = Math.max(releaseTime, startTime + 0.07);
    const level = 0.25 * Math.pow(velocity, 0.8);
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(level, startTime + 0.055);
    amp.gain.setValueAtTime(level, end);
    amp.gain.exponentialRampToValueAtTime(0.00005, end + 0.26);
    amp.connect(output);
    const principal = ctx.createOscillator();
    principal.setPeriodicWave(this.organWave);
    principal.frequency.setValueAtTime(midiToFrequency(midi), startTime);
    principal.connect(amp);
    const octave = ctx.createOscillator();
    octave.frequency.setValueAtTime(midiToFrequency(midi) * 2.003, startTime);
    const blend = ctx.createGain();
    blend.gain.value = 0.13;
    octave.connect(blend);
    blend.connect(amp);
    const stopTime = end + 0.28;
    for (const pipe of [principal, octave]) {
      pipe.start(startTime);
      pipe.stop(stopTime);
    }
    return this.registerHandle([principal, octave], [amp, blend], amp, stopTime);
  }

  public schedulePad(
    output: AudioNode,
    midi: number,
    startTime: number,
    releaseTime: number,
    velocity: number
  ): ActiveVoiceHandle {
    const ctx = this.ctx;
    const f0 = midiToFrequency(Math.max(24, Math.min(108, midi)));
    const vel = Math.max(0.08, Math.min(1.0, velocity));

    const attackSec = 0.28;
    const releaseSec = 0.72;
    const effRelease = Math.max(startTime + attackSec + 0.05, releaseTime);
    const stopTime = effRelease + releaseSec + 0.05;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.4, startTime);
    const baseCutoff = Math.min(ctx.sampleRate * 0.4, Math.max(380, f0 * 2.2 + 1200 * vel));
    filter.frequency.setValueAtTime(baseCutoff * 0.45, startTime);
    filter.frequency.exponentialRampToValueAtTime(baseCutoff, startTime + attackSec * 1.4);
    filter.frequency.exponentialRampToValueAtTime(baseCutoff * 0.55, effRelease + releaseSec);

    const amp = ctx.createGain();
    const peak = 0.24 * Math.pow(vel, 1.2);
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(peak, startTime + attackSec);
    amp.gain.setValueAtTime(peak * 0.88, effRelease);
    amp.gain.exponentialRampToValueAtTime(0.00008, stopTime);

    filter.connect(amp);
    amp.connect(output);

    const oscs: OscillatorNode[] = [];
    const subNodes: AudioNode[] = [filter, amp];
    const detunes = [-7, 0, +7];
    const types: OscillatorType[] = ['sawtooth', 'triangle', 'sawtooth'];

    detunes.forEach((cents, idx) => {
      const osc = ctx.createOscillator();
      osc.type = types[idx];
      osc.frequency.setValueAtTime(f0, startTime);
      osc.detune.setValueAtTime(cents, startTime);

      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 1 ? 0.55 : 0.34, startTime);
      osc.connect(g);
      g.connect(filter);
      osc.start(startTime);
      osc.stop(stopTime);
      oscs.push(osc);
      subNodes.push(g);
    });

    return this.registerHandle(oscs, subNodes, amp, stopTime);
  }

  public scheduleLead(
    output: AudioNode,
    midi: number,
    startTime: number,
    releaseTime: number,
    velocity: number
  ): ActiveVoiceHandle {
    const ctx = this.ctx;
    const f0 = midiToFrequency(Math.max(36, Math.min(108, midi)));
    const vel = Math.max(0.08, Math.min(1.0, velocity));

    const attackSec = 0.012;
    const releaseSec = 0.16;
    const effRelease = Math.max(startTime + 0.03, releaseTime);
    const stopTime = effRelease + releaseSec + 0.04;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.6, startTime);
    const peakCutoff = Math.min(ctx.sampleRate * 0.42, Math.max(900, f0 * 5.2 * (0.55 + 0.55 * vel)));
    const sustainCutoff = Math.max(500, peakCutoff * 0.48);
    filter.frequency.setValueAtTime(peakCutoff * 0.4, startTime);
    filter.frequency.exponentialRampToValueAtTime(peakCutoff, startTime + 0.025);
    filter.frequency.exponentialRampToValueAtTime(sustainCutoff, startTime + 0.22);

    const amp = ctx.createGain();
    const peak = 0.28 * Math.pow(vel, 1.18);
    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(peak, startTime + attackSec);
    amp.gain.exponentialRampToValueAtTime(peak * 0.78, startTime + 0.12);
    amp.gain.setValueAtTime(peak * 0.76, effRelease);
    amp.gain.exponentialRampToValueAtTime(0.00008, stopTime);

    filter.connect(amp);
    amp.connect(output);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(f0, startTime);
    osc1.detune.setValueAtTime(-4, startTime);

    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(f0, startTime);
    osc2.detune.setValueAtTime(+4, startTime);

    // Subtle vibrato on longer lead notes
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.4, startTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0, startTime);
    lfoGain.gain.linearRampToValueAtTime(6.5, startTime + 0.28);
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.detune);
    lfoGain.connect(osc2.detune);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.62, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.32, startTime);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(filter);
    g2.connect(filter);

    osc1.start(startTime);
    osc2.start(startTime);
    lfo.start(startTime);
    osc1.stop(stopTime);
    osc2.stop(stopTime);
    lfo.stop(stopTime);

    return this.registerHandle([osc1, osc2, lfo], [filter, amp, g1, g2, lfoGain], amp, stopTime, 2);
  }

  public stopAll(): void {
    const now = this.ctx.currentTime;
    for (const h of [...this.activeHandles]) {
      h.stopImmediately(now);
    }
    this.activeHandles.clear();
  }

  private registerHandle(
    oscs: OscillatorNode[],
    extraNodes: AudioNode[],
    amp: GainNode,
    stopTime: number, pitchedCount = oscs.length
  ): ActiveVoiceHandle {
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this.activeHandles.delete(handle);
      for (const osc of oscs) {
        try {
          osc.disconnect();
        } catch {
          // ignore
        }
      }
      for (const node of extraNodes) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
    };

    const handle: ActiveVoiceHandle = {
      stopTime, detunes: oscs.slice(0, pitchedCount).map(o => o.detune),
      disconnect: cleanup,
      stopImmediately: (fadeAt: number) => {
        if (cleaned) return;
        try {
          amp.gain.cancelScheduledValues(fadeAt);
          amp.gain.setValueAtTime(Math.max(0.0001, amp.gain.value), fadeAt);
          amp.gain.exponentialRampToValueAtTime(0.00005, fadeAt + 0.025);
          for (const osc of oscs) {
            try {
              osc.stop(fadeAt + 0.03);
            } catch {
              // ignore
            }
          }
        } catch {
          cleanup();
        }
      },
    };

    if (!this.isOffline) {
      this.activeHandles.add(handle);
      if (oscs[0]) {
        oscs[0].onended = cleanup;
      }
    }

    return handle;
  }
}
