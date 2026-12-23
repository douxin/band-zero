import { midiToFrequency } from '../shared/musicTheory';

export interface ActiveVoiceHandle {
  readonly stopTime: number;
  detunes?: AudioParam[];
  disconnect: () => void;
  stopImmediately: (fadeAt: number) => void;
}

/**
 * Physical-Modeling Concert Grand Piano Engine (v2).
 *
 * Upgraded from v1 PianoAudioEngine to support:
 * - Exact hardware-clock scheduling (`startTime` / `releaseTime` in AudioContext seconds)
 * - Both real-time AudioContext and headless OfflineAudioContext WAV rendering
 * - Clean output routing into the shared multi-track BandZeroAudioEngine mixer graph
 */
export class PianoPhysicalEngine {
  private ctx: BaseAudioContext;
  private registerWaves: PeriodicWave[];
  private hammerNoiseBuffer: AudioBuffer;
  private activeHandles = new Set<ActiveVoiceHandle>();
  private isOffline: boolean;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.isOffline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
    this.registerWaves = this.createRegisterPeriodicWaves(ctx);
    this.hammerNoiseBuffer = this.createHammerNoiseBuffer(ctx);
  }

  public scheduleNote(
    output: AudioNode,
    midi: number,
    startTime: number,
    releaseTime: number,
    velocity: number
  ): ActiveVoiceHandle {
    const ctx = this.ctx;
    const clampedMidi = Math.max(21, Math.min(108, Math.round(midi)));
    const clampedVel = Math.max(0.1, Math.min(1.0, velocity));
    const f0 = midiToFrequency(clampedMidi);
    const normPos = (clampedMidi - 21) / 87;
    const nyquist = ctx.sampleRate * 0.46;
    const hasDamper = clampedMidi <= 90;

    // Subtle internal piano keybed stereo width (bass slightly left, treble slightly right)
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime((normPos * 2 - 1) * 0.38, startTime);
    panner.connect(output);

    const voiceGain = ctx.createGain();
    voiceGain.connect(panner);

    const registerGain = this.computeRegisterGain(clampedMidi);
    const peakGain = registerGain * Math.pow(clampedVel, 1.32) * 0.4;

    // Natural two-stage prompt -> aftersound decay
    const totalDecay = 12.5 * Math.pow(0.11, Math.pow(normPos, 0.82));
    const promptDecay = Math.max(0.14, totalDecay * 0.16);
    const afterLevel = peakGain * (0.28 + 0.16 * (1 - normPos));

    // Damper release calculation
    const damperReleaseSec = 0.17 - normPos * 0.09;
    const effectiveRelease = Math.max(startTime + 0.03, releaseTime);
    const naturalEnd = startTime + totalDecay;
    const dampedEnd = hasDamper ? Math.min(naturalEnd, effectiveRelease + damperReleaseSec) : naturalEnd;
    const stopTime = dampedEnd + 0.06;

    // Dynamic felt hammer brightness filter
    const stringFilter = ctx.createBiquadFilter();
    stringFilter.type = 'lowpass';
    stringFilter.Q.setValueAtTime(0.65, startTime);

    const attackCutoff = Math.min(
      nyquist,
      Math.max(f0 * 2.2, (520 + 6200 * Math.pow(clampedVel, 1.45)) * (0.45 + 0.95 * normPos))
    );
    const midCutoff = Math.min(nyquist, Math.max(f0 * 1.65, attackCutoff * 0.36));
    const tailCutoff = Math.min(nyquist, Math.max(f0 * 1.25, f0 * (2.4 - 0.9 * normPos)));

    stringFilter.frequency.setValueAtTime(attackCutoff, startTime);
    stringFilter.frequency.exponentialRampToValueAtTime(midCutoff, startTime + promptDecay * 1.35);
    stringFilter.frequency.exponentialRampToValueAtTime(tailCutoff, startTime + totalDecay * 0.85);
    stringFilter.connect(voiceGain);

    // Amplitude envelope
    const attackTime = 0.0022 + (1 - clampedVel) * 0.003 + (1 - normPos) * 0.0024;
    voiceGain.gain.setValueAtTime(0.0001, startTime);
    voiceGain.gain.linearRampToValueAtTime(peakGain, startTime + attackTime);

    if (!hasDamper || effectiveRelease >= naturalEnd) {
      voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0005, afterLevel), startTime + promptDecay);
      voiceGain.gain.exponentialRampToValueAtTime(0.00012, naturalEnd);
    } else if (effectiveRelease <= startTime + promptDecay) {
      // Released during prompt stage
      const frac = Math.max(0, (effectiveRelease - (startTime + attackTime)) / Math.max(0.01, promptDecay - attackTime));
      const levelAtRel = peakGain * Math.pow(Math.max(0.0005, afterLevel) / Math.max(0.0005, peakGain), frac);
      voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0004, levelAtRel), effectiveRelease);
      voiceGain.gain.exponentialRampToValueAtTime(0.00008, effectiveRelease + damperReleaseSec);
    } else {
      // Released during singing aftersound
      voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0005, afterLevel), startTime + promptDecay);
      const frac = Math.min(1, (effectiveRelease - (startTime + promptDecay)) / Math.max(0.01, totalDecay - promptDecay));
      const levelAtRel = Math.max(0.0005, afterLevel) * Math.pow(0.00015 / Math.max(0.0005, afterLevel), frac);
      voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0003, levelAtRel), effectiveRelease);
      voiceGain.gain.exponentialRampToValueAtTime(0.00008, effectiveRelease + damperReleaseSec);
    }
    voiceGain.gain.linearRampToValueAtTime(0.00001, stopTime);

    const oscNodes: OscillatorNode[] = [];
    const extraNodes: AudioNode[] = [voiceGain, panner, stringFilter];

    // 1. Coupled Unison String Course
    const wave = this.selectWaveForMidi(clampedMidi);
    const detuneSpreadCents =
      clampedMidi < 33 ? [0] : clampedMidi < 48 ? [-0.65, 0.7] : [-1.1, 0.0, 1.2];
    const perStringGain = 1.0 / Math.sqrt(detuneSpreadCents.length);

    for (let s = 0; s < detuneSpreadCents.length; s++) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave);
      osc.frequency.setValueAtTime(f0, startTime);
      const organicDetune = detuneSpreadCents[s] + (((clampedMidi * 17 + s * 31) % 7) - 3) * 0.06;
      osc.detune.setValueAtTime(organicDetune, startTime);

      if (clampedVel > 0.65 && clampedMidi < 84) {
        const pitchPush = (clampedVel - 0.65) * 4.2 * (1 - normPos * 0.5);
        osc.detune.setValueAtTime(organicDetune + pitchPush, startTime);
        osc.detune.linearRampToValueAtTime(organicDetune, startTime + 0.045);
      }

      const g = ctx.createGain();
      g.gain.setValueAtTime(perStringGain, startTime);
      osc.connect(g);
      g.connect(stringFilter);
      osc.start(startTime);
      osc.stop(stopTime);
      oscNodes.push(osc);
      extraNodes.push(g);
    }

    // 2. Wire Stiffness Inharmonic Overtones
    const B = this.computeInharmonicityB(clampedMidi);
    const partialsToAdd =
      clampedMidi < 40 ? [2, 3, 4, 5, 6] : clampedMidi < 72 ? [2, 3, 4] : clampedMidi < 92 ? [2, 3] : [2];

    for (const k of partialsToAdd) {
      const fk = k * f0 * Math.sqrt((1 + B * k * k) / (1 + B));
      if (fk >= nyquist) continue;

      const pOsc = ctx.createOscillator();
      pOsc.type = 'sine';
      pOsc.frequency.setValueAtTime(fk, startTime);

      const pGain = ctx.createGain();
      const bassBoost = clampedMidi < 36 && k <= 4 ? 1.5 - (clampedMidi - 21) * 0.045 : 1.0;
      const basePartialAmp = (0.26 / Math.pow(k, 1.18)) * bassBoost * (0.55 + 0.65 * clampedVel);
      const partialDecay = Math.max(0.12, totalDecay / (1 + 0.52 * Math.pow(k, 1.45)));
      const partialStop = Math.min(stopTime, startTime + partialDecay + 0.05);

      pGain.gain.setValueAtTime(0.0001, startTime);
      pGain.gain.linearRampToValueAtTime(basePartialAmp * peakGain, startTime + attackTime * 0.9);
      pGain.gain.exponentialRampToValueAtTime(0.00008, Math.max(startTime + attackTime + 0.02, partialStop));

      pOsc.connect(pGain);
      pGain.connect(panner);
      pOsc.start(startTime);
      pOsc.stop(partialStop);
      oscNodes.push(pOsc);
      extraNodes.push(pGain);
    }

    // 3. Felt Hammer Impact Transient
    const hammerSrc = ctx.createBufferSource();
    hammerSrc.buffer = this.hammerNoiseBuffer;

    const hammerBp = ctx.createBiquadFilter();
    hammerBp.type = 'bandpass';
    hammerBp.frequency.setValueAtTime(260 * Math.pow(11.5, normPos), startTime);
    hammerBp.Q.setValueAtTime(1.15, startTime);

    const hammerGain = ctx.createGain();
    const hammerAmp = Math.pow(clampedVel, 1.85) * (0.13 + 0.13 * normPos);
    hammerGain.gain.setValueAtTime(hammerAmp, startTime);
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.028 + (1 - normPos) * 0.022);

    hammerSrc.connect(hammerBp);
    hammerBp.connect(hammerGain);
    hammerGain.connect(panner);
    hammerSrc.start(startTime);
    hammerSrc.stop(startTime + 0.07);
    extraNodes.push(hammerSrc, hammerBp, hammerGain);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this.activeHandles.delete(handle);
      for (const osc of oscNodes) {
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
      stopTime, detunes: oscNodes.map(o => o.detune),
      disconnect: cleanup,
      stopImmediately: (fadeAt: number) => {
        if (cleaned) return;
        try {
          voiceGain.gain.cancelScheduledValues(fadeAt);
          voiceGain.gain.setValueAtTime(Math.max(0.0001, voiceGain.gain.value), fadeAt);
          voiceGain.gain.exponentialRampToValueAtTime(0.00005, fadeAt + 0.03);
          for (const osc of oscNodes) {
            try {
              osc.stop(fadeAt + 0.035);
            } catch {
              // already stopped
            }
          }
        } catch {
          cleanup();
        }
      },
    };

    if (!this.isOffline) {
      this.activeHandles.add(handle);
      if (oscNodes[0]) {
        oscNodes[0].onended = cleanup;
      }
    }

    return handle;
  }

  public stopAll(): void {
    const now = this.ctx.currentTime;
    for (const h of [...this.activeHandles]) {
      h.stopImmediately(now);
    }
    this.activeHandles.clear();
  }

  private computeInharmonicityB(midi: number): number {
    if (midi < 36) return 0.00038 - (midi - 21) * 0.000018;
    if (midi < 60) return 0.00011 + (midi - 36) * 0.000004;
    return 0.00021 * Math.pow(1.078, midi - 60);
  }

  private computeRegisterGain(midi: number): number {
    const norm = (midi - 21) / 87;
    if (norm < 0.2) return 1.06 - norm * 0.35;
    if (norm > 0.78) return 0.84 - (norm - 0.78) * 0.7;
    return 1.0 - (norm - 0.2) * 0.22;
  }

  private selectWaveForMidi(midi: number): PeriodicWave {
    if (midi < 34) return this.registerWaves[0];
    if (midi < 50) return this.registerWaves[1];
    if (midi < 72) return this.registerWaves[2];
    if (midi < 90) return this.registerWaves[3];
    return this.registerWaves[4];
  }

  private createRegisterPeriodicWaves(ctx: BaseAudioContext): PeriodicWave[] {
    const buildWave = (
      numHarmonics: number,
      fundamentalWeight: number,
      rolloffExp: number,
      strikePos: number
    ): PeriodicWave => {
      const real = new Float32Array(numHarmonics + 1);
      const imag = new Float32Array(numHarmonics + 1);
      for (let n = 1; n <= numHarmonics; n++) {
        const strikeFactor = Math.abs(Math.sin(Math.PI * n * strikePos));
        const base = n === 1 ? fundamentalWeight : 1.0 / Math.pow(n, rolloffExp);
        const hammerWidth = Math.exp(-0.012 * n * n);
        imag[n] = base * (0.28 + 0.72 * strikeFactor) * hammerWidth;
      }
      return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    };

    return [
      buildWave(24, 0.58, 0.82, 1 / 7.2),
      buildWave(18, 0.86, 1.05, 1 / 7.3),
      buildWave(14, 1.0, 1.28, 1 / 7.5),
      buildWave(10, 1.0, 1.55, 1 / 8.0),
      buildWave(6, 1.0, 1.95, 1 / 8.5),
    ];
  }

  private createHammerNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.065);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lp = 0;
    let seed = 0x20261223;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      const t = i / length;
      lp = lp * 0.55 + white * 0.45;
      const env = Math.sin(Math.min(1, t * 14) * Math.PI * 0.5) * Math.pow(1 - t, 3.2);
      data[i] = lp * env;
    }
    return buffer;
  }
}
