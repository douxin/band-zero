import { KEY_BY_MIDI, midiToFrequency } from '../piano/keyboardSpec';

interface ActiveVoice {
  midi: number;
  stopAt: (time: number, releaseSec: number) => void;
  forceStop: () => void;
  gainNode: GainNode;
  released: boolean;
  startTime: number;
  hasDamper: boolean;
}

/**
 * Physical-Modeling Concert Grand Piano Web Audio Engine (88 keys: A0 – C8).
 *
 * Acoustic architecture:
 * - Exact 12-TET concert pitch (A4 = 440.00 Hz) for every key from A0 (27.50 Hz) to C8 (4186.01 Hz)
 * - Register-accurate string courses:
 *     * Bass (A0–G#1): single heavy copper-wound string with prominent 2nd–5th harmonics & rich body
 *     * Tenor (A1–B2): double wound strings with gentle unison beating
 *     * Mid/Treble (C3–C8): triple steel strings with subtle micro-detuning creating authentic
 *       dual-stage prompt-sound + singing-aftersound decay
 * - Real wire stiffness inharmonicity: f_k = k * f0 * sqrt((1 + B*k^2) / (1 + B))
 *   (normalized so fundamental k=1 is 100% exact concert pitch while upper partials shimmer naturally)
 * - Felt hammer impact transient & wooden keybed thump scaled by velocity & register
 * - Spruce soundboard formant resonances + stereo concert recital hall convolution reverb
 * - Full 3-pedal acoustic mechanics: Damper (Sustain), Sostenuto, and Una Corda (Soft)
 * - Realistic key-off felt damper release sound for damped keys (A0–F#6); natural free ring for top treble
 */
export class PianoAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private soundboardInput: GainNode | null = null;
  private hammerNoiseBuffer: AudioBuffer | null = null;
  private damperNoiseBuffer: AudioBuffer | null = null;

  // Cached PeriodicWaves per register zone for warm acoustic fundamental body
  private registerWaves: PeriodicWave[] = [];

  private activeVoices: ActiveVoice[] = [];
  private heldKeys = new Set<number>();
  private sustainedKeys = new Set<number>();
  private sostenutoKeys = new Set<number>();

  private sustainDown = false;
  private sostenutoDown = false;
  private softPedalDown = false;
  private masterVolume = 0.88;

  private readonly MAX_VOICES = 48;

  public ensureInitialized(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    // Master bus: Soundboard EQ -> Dynamics Limiter -> Dry + Stereo Hall Reverb -> Master Gain -> Destination
    const soundboardInput = ctx.createGain();
    soundboardInput.gain.value = 1.0;
    this.soundboardInput = soundboardInput;

    // Spruce soundboard acoustic body filters (subtle multi-band resonances)
    const lowBody = ctx.createBiquadFilter();
    lowBody.type = 'peaking';
    lowBody.frequency.value = 135;
    lowBody.Q.value = 1.1;
    lowBody.gain.value = 2.6;

    const midWarmth = ctx.createBiquadFilter();
    midWarmth.type = 'peaking';
    midWarmth.frequency.value = 340;
    midWarmth.Q.value = 1.4;
    midWarmth.gain.value = 1.8;

    const bridgePresence = ctx.createBiquadFilter();
    bridgePresence.type = 'peaking';
    bridgePresence.frequency.value = 1950;
    bridgePresence.Q.value = 1.2;
    bridgePresence.gain.value = 1.4;

    const airSoften = ctx.createBiquadFilter();
    airSoften.type = 'lowpass';
    airSoften.frequency.value = 11500;
    airSoften.Q.value = 0.6;

    const subGuard = ctx.createBiquadFilter();
    subGuard.type = 'highpass';
    subGuard.frequency.value = 22;
    subGuard.Q.value = 0.7;

    // Transparent mastering dynamics compressor to keep loud chords crystal clear
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 16;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.86;
    this.dryGain = dryGain;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.24;
    this.wetGain = wetGain;

    const reverb = ctx.createConvolver();
    reverb.buffer = this.createConcertHallIR(ctx);
    this.reverbNode = reverb;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.masterVolume;
    this.masterGain = masterGain;

    soundboardInput.connect(subGuard);
    subGuard.connect(lowBody);
    lowBody.connect(midWarmth);
    midWarmth.connect(bridgePresence);
    bridgePresence.connect(airSoften);
    airSoften.connect(compressor);

    compressor.connect(dryGain);
    dryGain.connect(masterGain);

    compressor.connect(reverb);
    reverb.connect(wetGain);
    wetGain.connect(masterGain);

    masterGain.connect(ctx.destination);

    // Precompute acoustic noise buffers & register periodic waves
    this.hammerNoiseBuffer = this.createHammerNoiseBuffer(ctx);
    this.damperNoiseBuffer = this.createDamperNoiseBuffer(ctx);
    this.registerWaves = this.createRegisterPeriodicWaves(ctx);

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    return ctx;
  }

  public setVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1.2, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public getContextState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public getActiveVoiceCount(): number {
    return this.activeVoices.length;
  }

  /**
   * Trigger a piano key strike (MIDI 21..108, velocity 0.15..1.0).
   */
  public noteOn(midi: number, velocity = 0.82): void {
    const keySpec = KEY_BY_MIDI.get(midi);
    if (!keySpec) return;

    const ctx = this.ensureInitialized();
    const now = ctx.currentTime;
    const clampedVel = Math.max(0.15, Math.min(1.0, velocity));
    const effectiveVel = this.softPedalDown ? clampedVel * 0.72 : clampedVel;

    this.heldKeys.add(midi);
    this.sustainedKeys.delete(midi);

    // On a real piano, re-striking the same key damps/merges smoothly with any previous ringing instance
    this.dampExistingNote(midi, now, 0.045);

    // Voice limit protection
    if (this.activeVoices.length >= this.MAX_VOICES) {
      const oldest = this.activeVoices.shift();
      oldest?.forceStop();
    }

    const f0 = keySpec.frequency; // Exact 12-TET pitch
    const normPos = (midi - 21) / 87; // 0 (A0) to 1 (C8)
    const nyquist = ctx.sampleRate * 0.46;

    // Stereo panorama: A0 slightly left (-0.52), C8 slightly right (+0.52)
    const panner = ctx.createStereoPanner();
    panner.pan.value = (normPos * 2 - 1) * 0.52;
    panner.connect(this.soundboardInput!);

    // Per-note master voice envelope
    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.connect(panner);

    // Register-calibrated amplitude balance so A0 through C8 feel naturally balanced
    const registerGain = this.computeRegisterGain(midi);
    const peakGain = registerGain * Math.pow(effectiveVel, 1.35) * 0.42;

    // Physical string decay constants (two-stage prompt -> aftersound)
    // A0 decays over ~13s, C4 over ~5.5s, C8 over ~1.35s
    const totalDecay = 13.5 * Math.pow(0.105, Math.pow(normPos, 0.82));
    const promptDecay = Math.max(0.14, totalDecay * 0.16);
    const afterLevel = peakGain * (0.28 + 0.16 * (1 - normPos));

    // Dynamic brightness lowpass filter modeling felt hammer contact & high-harmonic damping
    const stringFilter = ctx.createBiquadFilter();
    stringFilter.type = 'lowpass';
    stringFilter.Q.value = 0.65;

    const brightnessMult = this.softPedalDown ? 0.62 : 1.0;
    const attackCutoff = Math.min(
      nyquist,
      Math.max(f0 * 2.2, (520 + 6200 * Math.pow(effectiveVel, 1.45) * brightnessMult) * (0.45 + 0.95 * normPos))
    );
    const midCutoff = Math.min(nyquist, Math.max(f0 * 1.65, attackCutoff * 0.36));
    const tailCutoff = Math.min(nyquist, Math.max(f0 * 1.25, f0 * (2.4 - 0.9 * normPos)));

    stringFilter.frequency.setValueAtTime(attackCutoff, now);
    stringFilter.frequency.exponentialRampToValueAtTime(midCutoff, now + promptDecay * 1.35);
    stringFilter.frequency.exponentialRampToValueAtTime(tailCutoff, now + totalDecay * 0.85);
    stringFilter.connect(voiceGain);

    // Attack envelope: ultra-crisp 2.2–4.5 ms felt compression attack -> prompt -> aftersound
    const attackTime = 0.0022 + (1 - effectiveVel) * 0.003 + (1 - normPos) * 0.0025;
    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(peakGain, now + attackTime);
    voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0005, afterLevel), now + promptDecay);
    voiceGain.gain.exponentialRampToValueAtTime(0.00015, now + totalDecay);

    const oscNodes: OscillatorNode[] = [];
    const extraNodes: AudioNode[] = [voiceGain, panner, stringFilter];

    // 1. Coupled Unison String Course (1 string deep bass, 2 tenor, 3 mid/treble)
    // Micro-detuning creates natural acoustic piano chorus & shimmer without shifting perceived pitch
    const wave = this.selectWaveForMidi(midi);
    const detuneSpreadCents = this.softPedalDown
      ? [0, 0.55]
      : midi < 33
        ? [0]
        : midi < 48
          ? [-0.65, 0.7]
          : [-1.15, 0.0, 1.25];

    const perStringGain = 1.0 / Math.sqrt(detuneSpreadCents.length);

    for (let s = 0; s < detuneSpreadCents.length; s++) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave);
      osc.frequency.setValueAtTime(f0, now);
      // Slight deterministic per-key tuning character so adjacent notes don't phase-lock identically
      const organicDetune = detuneSpreadCents[s] + ((midi * 17 + s * 31) % 7 - 3) * 0.06;
      osc.detune.setValueAtTime(organicDetune, now);

      // Authentic subtle pitch drop on hard strikes (string tension deflection on attack)
      if (effectiveVel > 0.65 && midi < 84) {
        const pitchPush = (effectiveVel - 0.65) * 4.5 * (1 - normPos * 0.5);
        osc.detune.setValueAtTime(organicDetune + pitchPush, now);
        osc.detune.exponentialRampToValueAtTime(
          organicDetune + 0.01,
          now + 0.045
        );
      }

      const g = ctx.createGain();
      g.gain.value = perStringGain;
      osc.connect(g);
      g.connect(stringFilter);
      osc.start(now);
      osc.stop(now + totalDecay + 0.4);
      oscNodes.push(osc);
      extraNodes.push(g);
    }

    // 2. Physical Wire Stiffness Inharmonic Overtones (gives authentic concert grand metallic/woody bloom!)
    // Formula: f_k = k * f0 * sqrt((1 + B * k^2) / (1 + B))
    // Normalized by sqrt(1 + B) so fundamental k=1 remains exact 12-TET pitch.
    const B = this.computeInharmonicityB(midi);
    const partialsToAdd =
      midi < 40
        ? [2, 3, 4, 5, 6] // Wound bass strings have rich audible upper partials even on small speakers
        : midi < 72
          ? [2, 3, 4]
          : midi < 92
            ? [2, 3]
            : [2];

    for (const k of partialsToAdd) {
      const fk = k * f0 * Math.sqrt((1 + B * k * k) / (1 + B));
      if (fk >= nyquist) continue;

      const pOsc = ctx.createOscillator();
      pOsc.type = 'sine';
      pOsc.frequency.setValueAtTime(fk, now);

      const pGain = ctx.createGain();
      // In deep bass (A0-E1), 2nd & 3rd partials are acoustically louder than fundamental on a real grand piano!
      const bassBoost = midi < 36 && k <= 4 ? 1.55 - (midi - 21) * 0.05 : 1.0;
      const basePartialAmp =
        (0.28 / Math.pow(k, 1.18)) * bassBoost * (0.55 + 0.65 * effectiveVel) * brightnessMult;
      const partialDecay = Math.max(0.12, totalDecay / (1 + 0.52 * Math.pow(k, 1.45)));

      pGain.gain.setValueAtTime(0.0001, now);
      pGain.gain.linearRampToValueAtTime(basePartialAmp * peakGain, now + attackTime * 0.9);
      pGain.gain.exponentialRampToValueAtTime(0.00008, now + partialDecay);

      pOsc.connect(pGain);
      pGain.connect(panner);
      pOsc.start(now);
      pOsc.stop(now + partialDecay + 0.08);
      oscNodes.push(pOsc);
      extraNodes.push(pGain);
    }

    // 3. Acoustic Felt Hammer Strike & Wood Action Transient
    if (this.hammerNoiseBuffer) {
      const hammerSrc = ctx.createBufferSource();
      hammerSrc.buffer = this.hammerNoiseBuffer;

      const hammerBp = ctx.createBiquadFilter();
      hammerBp.type = 'bandpass';
      // Bass hammers produce a deep warm felt thump (~280 Hz); treble hammers produce a crisp woody tap (~2600 Hz)
      hammerBp.frequency.value = 260 * Math.pow(11.5, normPos);
      hammerBp.Q.value = 1.15;

      const hammerGain = ctx.createGain();
      const hammerAmp =
        Math.pow(effectiveVel, 1.85) * (0.14 + 0.14 * normPos) * (this.softPedalDown ? 0.45 : 1.0);
      hammerGain.gain.setValueAtTime(hammerAmp, now);
      hammerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028 + (1 - normPos) * 0.022);

      hammerSrc.connect(hammerBp);
      hammerBp.connect(hammerGain);
      hammerGain.connect(panner);
      hammerSrc.start(now);
      hammerSrc.stop(now + 0.07);
      extraNodes.push(hammerSrc, hammerBp, hammerGain);
    }

    // 4. Subtle Treble Duplex Scale / Bell Shimmer (C6–C8)
    if (midi >= 84) {
      const duplexFreq = Math.min(nyquist, f0 * 1.998);
      if (duplexFreq < nyquist) {
        const dOsc = ctx.createOscillator();
        dOsc.type = 'triangle';
        dOsc.frequency.setValueAtTime(duplexFreq, now);
        const dGain = ctx.createGain();
        dGain.gain.setValueAtTime(0.0001, now);
        dGain.gain.linearRampToValueAtTime(peakGain * 0.08 * effectiveVel, now + 0.002);
        dGain.gain.exponentialRampToValueAtTime(0.00005, now + 0.22);
        dOsc.connect(dGain);
        dGain.connect(panner);
        dOsc.start(now);
        dOsc.stop(now + 0.26);
        oscNodes.push(dOsc);
        extraNodes.push(dGain);
      }
    }

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      for (const osc of oscNodes) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // already stopped
        }
      }
      for (const node of extraNodes) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
      const idx = this.activeVoices.indexOf(voice);
      if (idx !== -1) this.activeVoices.splice(idx, 1);
    };

    const voice: ActiveVoice = {
      midi,
      gainNode: voiceGain,
      released: false,
      startTime: now,
      hasDamper: keySpec.hasDamper,
      stopAt: (releaseTime: number, releaseSec: number) => {
        if (voice.released) return;
        voice.released = true;

        // Top undamped treble keys (above F#6) ring naturally without damper drop!
        if (!voice.hasDamper) return;

        try {
          voiceGain.gain.cancelScheduledValues(releaseTime);
          const currentVal = Math.max(0.0002, voiceGain.gain.value);
          voiceGain.gain.setValueAtTime(currentVal, releaseTime);
          voiceGain.gain.exponentialRampToValueAtTime(0.00008, releaseTime + releaseSec);

          // Ultra-subtle mechanical felt damper release thump
          if (currentVal > 0.015) {
            this.triggerDamperMuteSound(ctx, releaseTime, normPos, panner);
          }

          window.setTimeout(cleanup, Math.ceil((releaseSec + 0.12) * 1000));
        } catch {
          cleanup();
        }
      },
      forceStop: () => {
        if (!this.ctx) {
          cleanup();
          return;
        }
        const t = this.ctx.currentTime;
        try {
          voiceGain.gain.cancelScheduledValues(t);
          voiceGain.gain.setValueAtTime(Math.max(0.0002, voiceGain.gain.value), t);
          voiceGain.gain.exponentialRampToValueAtTime(0.00005, t + 0.03);
        } catch {
          // ignore
        }
        window.setTimeout(cleanup, 45);
      },
    };

    this.activeVoices.push(voice);

    // Auto cleanup after natural full decay completes
    window.setTimeout(cleanup, Math.ceil((totalDecay + 0.45) * 1000));
  }

  /**
   * Release a piano key. Respects Damper (Sustain) & Sostenuto pedals and undamped treble register.
   */
  public noteOff(midi: number): void {
    this.heldKeys.delete(midi);
    if (!this.ctx) return;

    // If Sustain pedal is down, keep sounding until pedal lifts
    if (this.sustainDown) {
      this.sustainedKeys.add(midi);
      return;
    }

    // If Sostenuto captured this key, keep sounding until Sostenuto lifts
    if (this.sostenutoDown && this.sostenutoKeys.has(midi)) {
      return;
    }

    const now = this.ctx.currentTime;
    const normPos = (midi - 21) / 87;
    // Bass dampers take slightly longer to stop thick wound strings (~160 ms); mid/treble ~80 ms
    const releaseSec = 0.175 - normPos * 0.095;
    this.dampExistingNote(midi, now, releaseSec);
  }

  public setSustainPedal(down: boolean): void {
    if (this.sustainDown === down) return;
    this.sustainDown = down;

    if (this.ctx && this.wetGain) {
      // Lifting all dampers opens sympathetic string & soundboard resonance bloom!
      this.wetGain.gain.setTargetAtTime(down ? 0.34 : 0.24, this.ctx.currentTime, 0.06);
    }

    if (!down && this.ctx) {
      const now = this.ctx.currentTime;
      for (const midi of this.sustainedKeys) {
        if (!this.heldKeys.has(midi) && !(this.sostenutoDown && this.sostenutoKeys.has(midi))) {
          const normPos = (midi - 21) / 87;
          this.dampExistingNote(midi, now, 0.16 - normPos * 0.08);
        }
      }
      this.sustainedKeys.clear();
    }
  }

  public setSostenutoPedal(down: boolean): void {
    if (this.sostenutoDown === down) return;
    this.sostenutoDown = down;

    if (down) {
      // Capture whichever keys are currently held down
      this.sostenutoKeys = new Set(this.heldKeys);
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      for (const midi of this.sostenutoKeys) {
        if (!this.heldKeys.has(midi) && !this.sustainDown) {
          const normPos = (midi - 21) / 87;
          this.dampExistingNote(midi, now, 0.15 - normPos * 0.07);
        }
      }
      this.sostenutoKeys.clear();
    }
  }

  public setSoftPedal(down: boolean): void {
    this.softPedalDown = down;
  }

  public releaseAll(): void {
    this.heldKeys.clear();
    this.sustainedKeys.clear();
    this.sostenutoKeys.clear();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const voice of [...this.activeVoices]) {
      voice.stopAt(now, 0.12);
    }
  }

  private dampExistingNote(midi: number, time: number, releaseSec: number): void {
    for (const voice of this.activeVoices) {
      if (voice.midi === midi && !voice.released) {
        voice.stopAt(time, releaseSec);
      }
    }
  }

  private triggerDamperMuteSound(
    ctx: AudioContext,
    time: number,
    normPos: number,
    dest: AudioNode
  ): void {
    if (!this.damperNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.damperNoiseBuffer;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380 + normPos * 420;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.018, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    src.connect(lp);
    lp.connect(g);
    g.connect(dest);
    src.start(time);
    src.stop(time + 0.06);
  }

  /**
   * Calibrated Steinway wire stiffness inharmonicity coefficient B across 88 keys.
   */
  private computeInharmonicityB(midi: number): number {
    if (midi < 36) {
      // Thick copper-wound bass strings have elevated stiffness at bottom end
      return 0.00038 - (midi - 21) * 0.000018;
    }
    if (midi < 60) {
      return 0.00011 + (midi - 36) * 0.000004;
    }
    // Stiff short treble steel strings climb smoothly in inharmonicity
    return 0.00021 * Math.pow(1.078, midi - 60);
  }

  /**
   * Psychoacoustic loudness balance across A0..C8 so deep bass and bright treble feel natural.
   */
  private computeRegisterGain(midi: number): number {
    const norm = (midi - 21) / 87;
    if (norm < 0.2) {
      return 1.08 - norm * 0.4;
    }
    if (norm > 0.78) {
      return 0.84 - (norm - 0.78) * 0.75;
    }
    return 1.0 - (norm - 0.2) * 0.25;
  }

  private selectWaveForMidi(midi: number): PeriodicWave {
    if (midi < 34) return this.registerWaves[0]; // Deep copper bass
    if (midi < 50) return this.registerWaves[1]; // Tenor
    if (midi < 72) return this.registerWaves[2]; // Warm middle
    if (midi < 90) return this.registerWaves[3]; // Singing upper mid
    return this.registerWaves[4]; // Crystalline top treble
  }

  /**
   * Build 5 acoustic register PeriodicWaves modeling the real harmonic spectrum
   * of struck grand piano strings (including the 1/7th hammer strike-point suppression!).
   */
  private createRegisterPeriodicWaves(ctx: AudioContext): PeriodicWave[] {
    // On a real grand piano, hammers strike at ~1/7th of string length, naturally suppressing 7th & 14th partials!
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
        // Subtle hammer width lowpass factor
        const hammerWidth = Math.exp(-0.012 * n * n);
        imag[n] = base * (0.28 + 0.72 * strikeFactor) * hammerWidth;
      }
      return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    };

    return [
      buildWave(24, 0.58, 0.82, 1 / 7.2), // Deep bass: rich 2nd-8th overtones
      buildWave(18, 0.86, 1.05, 1 / 7.3), // Tenor: warm balanced grand tone
      buildWave(14, 1.0, 1.28, 1 / 7.5), // Middle: velvety concert grand core
      buildWave(10, 1.0, 1.55, 1 / 8.0), // Upper mid: pure singing bell tone
      buildWave(6, 1.0, 1.95, 1 / 8.5), // Top treble: crystalline woody chime
    ];
  }

  /**
   * Short acoustic felt impact noise buffer for hammer strike transient.
   */
  private createHammerNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.065);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const white = Math.random() * 2 - 1;
      lp = lp * 0.55 + white * 0.45;
      // Fast percussive wood+felt impact burst
      const env = Math.sin(Math.min(1, t * 14) * Math.PI * 0.5) * Math.pow(1 - t, 3.2);
      data[i] = lp * env;
    }
    return buffer;
  }

  /**
   * Ultra-soft muffled noise buffer for felt damper settling onto string.
   */
  private createDamperNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.055);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      lp = lp * 0.85 + (Math.random() * 2 - 1) * 0.15;
      const env = Math.sin(t * Math.PI) * (1 - t);
      data[i] = lp * env;
    }
    return buffer;
  }

  /**
   * Generate a realistic stereo recital-hall & wooden soundboard early-reflection impulse response.
   */
  private createConcertHallIR(ctx: AudioContext): AudioBuffer {
    const duration = 2.15;
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const ir = ctx.createBuffer(2, length, rate);

    // Distinct early reflections (lid bounce, floor reflection, side walls of a wooden recital studio)
    const earlyReflections = [
      { ms: 3.8, ampL: 0.42, ampR: 0.36 },
      { ms: 7.4, ampL: 0.31, ampR: 0.38 },
      { ms: 12.1, ampL: 0.25, ampR: 0.21 },
      { ms: 18.6, ampL: 0.18, ampR: 0.22 },
      { ms: 26.2, ampL: 0.15, ampR: 0.14 },
      { ms: 35.8, ampL: 0.11, ampR: 0.12 },
    ];

    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp1 = 0;
      let lp2 = 0;

      // Smooth warm diffuse reverb tail with progressive high-frequency air absorption
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const env = Math.exp(-t * 2.55) * (1 - Math.exp(-t * 48));
        const noise = Math.random() * 2 - 1;
        // Progressive lowpass darkening over time (authentic wood room absorption)
        const alpha = Math.max(0.08, 0.52 * Math.exp(-t * 1.1));
        lp1 = lp1 + alpha * (noise - lp1);
        lp2 = lp2 + alpha * (lp1 - lp2);
        data[i] = lp2 * env * 0.34;
      }

      // Inject warm early wood reflections
      for (const er of earlyReflections) {
        const idx = Math.floor((er.ms / 1000) * rate);
        const amp = ch === 0 ? er.ampL : er.ampR;
        if (idx + 3 < length) {
          data[idx] += amp * 0.5;
          data[idx + 1] += amp * 0.32;
          data[idx + 2] += amp * 0.14;
        }
      }
    }

    return ir;
  }
}

export { midiToFrequency };
