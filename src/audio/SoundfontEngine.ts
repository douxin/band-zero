import * as sf2 from 'soundfont2';
import type { SoundFont2 } from 'soundfont2';
import { INSTRUMENT_BY_ID, type InstrumentId, type InstrumentSpec } from '../shared/instruments';
import type { ActiveVoiceHandle } from './PianoPhysicalEngine';

const DEFAULT_SOUNDFONT_URL = '/soundfonts/TimGM6mb.sf2';

let cachedSoundFontPromise: Promise<SoundFont2> | null = null;

/**
 * Load and parse the offline local SoundFont2 bank once per browser session.
 */
export function loadLocalSoundFont(url = DEFAULT_SOUNDFONT_URL): Promise<SoundFont2> {
  if (!cachedSoundFontPromise) {
    cachedSoundFontPromise = (async () => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to load offline SoundFont (${response.status}): ${url}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const bank = 'SoundFont2' in sf2 ? sf2 : (sf2 as { default: typeof sf2 }).default;
      return new bank.SoundFont2(new Uint8Array(arrayBuffer));
    })().catch(error => {
      cachedSoundFontPromise = null;
      throw error;
    });
  }
  return cachedSoundFontPromise;
}

// Relative gains for the bundled TimGM6mb samples, after SF2 attenuation.
const INSTRUMENT_GAIN_CALIBRATION: Partial<Record<InstrumentId, number>> = {
  'slow-strings': 2.1,
  'tremolo-strings': .51,
  'synth-strings': 1.18,
  'muted-trumpet': 1.04,
  'orchestral-snare': .54,
  'orchestra-hit': 1.05,
  harmonica: 1.05,
  triangle: 1.35,
  xun: .33,
  'electric-piano': 0.72,
  'acoustic-guitar': 0.74,
  'electric-guitar': 0.64,
  'electric-bass': 0.88,
  'drum-kit': 0.92,
  'strings-ensemble': 0.56,
  violin: 0.68,
  cello: 0.76,
  flute: 0.62,
  viola: 0.71,
  contrabass: 0.63,
  'pizzicato-strings': 0.71,
  harp: 0.32,
  'french-horn': 0.62,
  trumpet: 0.49,
  trombone: 0.87,
  tuba: 0.57,
  oboe: 0.31,
  clarinet: 0.61,
  bassoon: 0.73,
  timpani: 0.77,
  'tubular-bells': 0.83,
  glockenspiel: 0.74,
  choir: 0.69,
  'orchestral-bass-drum': 1.05,
  'orchestral-cymbals': 0.95,
  gong: 0.88,
  taiko: 0.75,
  guzheng: 0.62,
  guqin: 0.81,
  erhu: 0.78,
  pipa: 0.74,
  dizi: 0.37,
  xiao: 0.5,
  suona: 0.46,
  yangqin: 1.95,
  piccolo: 0.74,
  'english-horn': 0.71,
  'bass-clarinet': 0.91,
  contrabassoon: 1.05,
  'soprano-sax': 0.34,
  'alto-sax': 0.39,
  'tenor-sax': 0.94,
  'baritone-sax': 0.73,
  'acoustic-bass': 0.73,
  'jazz-piano': 2.35,
  vibraphone: 0.52,
  'distortion-guitar': 0.91,
  'overdrive-guitar': 1.01,
  'electronic-drum-kit': 0.88,
  'synth-bass': 0.55,
  'synth-arp': 1.85,
  'synth-fx': 0.4,
  'music-box': 0.79,
  celesta: 1.12,
  marimba: 0.72,
  xylophone: 1.39,
  accordion: 1.46,
};

interface VoiceShape {
  cutoffHz?: number;
  resonance?: number;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  scoopCents?: number;
  vibratoCents?: number;
}

const SHAPES: Partial<Record<InstrumentId, VoiceShape>> = {
  // The GM low-pass cutoff masks the short high-frequency transients.
  maracas: { cutoffHz: 16000 },
  tambourine: { cutoffHz: 15000 },
  triangle: { cutoffHz: 16000 },
  'synth-strings': { cutoffHz: 3300, attack: .062, release: .32 },
  piccolo: { cutoffHz: 7200 },
  glockenspiel: { cutoffHz: 10800 },
  'slow-strings': { attack: .46, release: .65 },
  'tremolo-strings': { attack: .023, release: .18 },
  'muted-guitar': { attack: .002, decay: .17, sustain: .03, release: .06 },
  'orchestral-snare': { cutoffHz: 9400, resonance: 1.2 },
  sheng: { attack: .064, cutoffHz: 3700, release: .14, vibratoCents: 4 },
  xun: { attack: .095, cutoffHz: 1450, scoopCents: 27, vibratoCents: 11, release: .33 },
  ruan: { attack: .003, cutoffHz: 3750, decay: 1.3, sustain: .04, release: .55 },
  sanxian: { attack: .001, cutoffHz: 6400, decay: .49, sustain: .01, release: .16, scoopCents: 14 },
  'morin-khuur': { attack: .043, cutoffHz: 2450, resonance: 2, scoopCents: 44, vibratoCents: 18 },
  hulusi: { attack: .051, cutoffHz: 2200, scoopCents: 18, vibratoCents: 13 },
  bangu: { cutoffHz: 6500, resonance: 2.2 },
  'chinese-drum': { cutoffHz: 2200, resonance: 1.5 },
  bianzhong: { attack: .003, decay: 2.3, sustain: .023, release: 1.4, cutoffHz: 4500 },
  bangzi: { cutoffHz: 7200, resonance: 2.5 },
  guzheng: { attack: 0.002, decay: 2.6, sustain: 0.035, release: 1.05, scoopCents: 8 },
  guqin: { cutoffHz: 2350, attack: 0.006, decay: 3.8, sustain: 0.04, release: 0.98, scoopCents: 16 },
  erhu: { cutoffHz: 3300, resonance: 1.5, attack: 0.058, release: 0.21, scoopCents: 35, vibratoCents: 22 },
  pipa: { cutoffHz: 7800, attack: 0.001, decay: 0.68, sustain: 0.02, release: 0.27 },
  dizi: { cutoffHz: 5400, resonance: 3.1, attack: 0.016, release: 0.14, scoopCents: 12, vibratoCents: 9 },
  xiao: { cutoffHz: 2700, attack: 0.085, release: 0.38, scoopCents: 22, vibratoCents: 10 },
  suona: { cutoffHz: 5800, resonance: 2, attack: 0.014, release: 0.15, scoopCents: 27, vibratoCents: 15 },
  yangqin: { cutoffHz: 8600, attack: 0.001, decay: 1.55, sustain: 0.025, release: 0.76 },
  'bass-clarinet': { cutoffHz: 2100, attack: 0.038, release: 0.22 },
  contrabassoon: { cutoffHz: 1550, attack: 0.055, release: 0.24 },
  'synth-arp': { cutoffHz: 4500, attack: 0.002, decay: 0.23, sustain: 0.018, release: 0.12 },
  'synth-bass': { cutoffHz: 1150, resonance: 1.2, attack: 0.004, decay: 0.52, sustain: 0.45, release: 0.15 },
  'music-box': { attack: 0.002, decay: 2, sustain: 0.035, release: 0.92 },
  taiko: { attack: 0.001, decay: 1.1, sustain: 0.012, release: 0.85 },
};

export function getInstrumentSample(sf: SoundFont2, spec: InstrumentSpec, key: number) {
  // TimGM6mb skips E4 on alto sax. Retune the E-flat sample to the requested key below.
  const sampleKey = spec.id === 'alto-sax' && key === 64 ? 63 : key;
  return sf.getKeyData(sampleKey, spec.isPercussion ? 128 : 0, spec.gmProgram);
}

// Blend a cymbal attack with inharmonic modes. Bake once per context, never per hit.
function gongBuffer(ctx: BaseAudioContext, attack: AudioBuffer, rate: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 3.1), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const samples = attack.getChannelData(0);
  const modes = [[109, 0.35, 1.6], [164, 0.16, 2], [223, 0.14, 1.7], [316, 0.12, 2.7],
    [446, 0.09, 2.1], [451, 0.07, 2.5], [689, 0.06, 3], [917, 0.045, 3.8]];
  for (let i = 0; i < data.length; i++) {
    const t = i / ctx.sampleRate;
    const bloom = 1 - Math.exp(-24 * t);
    const phase = 2 * Math.PI * (t + 0.007 * (1 - Math.exp(-7 * t)));
    let value = 0.42 * (samples[Math.floor(t * attack.sampleRate * rate)] ?? 0);
    for (const [hz, amplitude, decay] of modes) {
      value += amplitude * bloom * Math.sin(phase * hz) * Math.exp(-decay * t);
    }
    data[i] = value;
  }
  return buffer;
}

function timecentsToSec(tc: number | undefined, fallback: number): number {
  if (tc === undefined || tc <= -12000) return fallback;
  return Math.max(0.001, Math.min(16, Math.pow(2, tc / 1200)));
}

function centsToHz(cents: number | undefined, fallbackHz: number): number {
  if (cents === undefined) return fallbackHz;
  return Math.max(80, Math.min(20000, 8.176 * Math.pow(2, cents / 1200)));
}

/**
 * Offline-First SoundFont2 Multi-Instrument Web Audio Sampler Engine.
 * Works identically on real-time AudioContext and OfflineAudioContext.
 */
export class SoundfontEngine {
  private ctx: BaseAudioContext;
  private sf: SoundFont2;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeHandles = new Set<ActiveVoiceHandle>();
  private isOffline: boolean;

  constructor(ctx: BaseAudioContext, sf: SoundFont2, private hq?: SoundFont2) {
    this.ctx = ctx;
    this.sf = sf;
    this.isOffline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
  }

  public scheduleNote(
    output: AudioNode,
    instrumentId: InstrumentId,
    midi: number,
    startTime: number,
    releaseTime: number,
    velocity: number, technique = 'normal', customVibrato = false
  ): ActiveVoiceHandle | null {
    const spec = INSTRUMENT_BY_ID.get(instrumentId);
    if (!spec) return null;

    const shape = { ...SHAPES[instrumentId] };
    if (technique === 'spiccato' || technique === 'tremolo') {
      shape.attack = .004;
      shape.release = technique === 'spiccato' ? .047 : .08;
    } else if (technique === 'marcato') {
      shape.attack = .008;
      shape.decay = .13;
      shape.sustain = .64;
    } else if (technique === 'harmonics') {
      shape.cutoffHz = 2600;
      shape.attack = .015;
    }
    const clampedMidi = Math.max(0, Math.min(127, Math.round(midi)));
    const clampedVel = Math.max(0.08, Math.min(1.0, velocity));

    const external = this.hq?.getKeyData(clampedMidi, spec.isPercussion ? 128 : 0, spec.gmProgram);
    const keyData = external?.sample?.data.length ? external : getInstrumentSample(this.sf, spec, clampedMidi);
    if (!keyData || !keyData.sample || !keyData.sample.data || keyData.sample.data.length === 0) {
      return null;
    }

    const { sample, generators } = keyData;
    const header = sample.header;
    const sampleRate = header.sampleRate || 44100;
    let audioBuffer = this.getOrCreateBuffer((external ? 'hq:' : '') + header.name + ':' + header.start, sample.data, sampleRate);

    const getGen = (id: number): number | undefined => {
      const g = (generators as Record<number, { value?: number } | undefined>)[id];
      return g?.value;
    };

    const source = this.ctx.createBufferSource();

    // Root pitch & fine tuning calculation
    const overridingRoot = getGen(58);
    const rootKey =
      overridingRoot !== undefined && overridingRoot >= 0 && overridingRoot <= 127
        ? overridingRoot
        : header.originalPitch >= 0 && header.originalPitch <= 127
          ? header.originalPitch
          : 60;
    const coarseTune = getGen(51) ?? 0;
    const fineTune = (getGen(52) ?? 0) + (header.pitchCorrection ?? 0);
    // TimGM taiko tracks half a semitone per key (SF2 scaleTuning, generator 56).
    const scale = instrumentId === 'taiko' ? (getGen(56) ?? 100) / 100 : 1;
    const semitoneDiff = (clampedMidi - rootKey) * scale + coarseTune + fineTune / 100;
    let playbackRate = Math.max(1 / 16, Math.min(9, Math.pow(2, semitoneDiff / 12)));
    if (instrumentId === 'triangle' && clampedMidi === 81 && !external) {
      // The GM open triangle is a very short loop. Give it a decaying metal body.
      if (!this.bufferCache.has('open-triangle')) {
        const body = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * 2.3), this.ctx.sampleRate);
        const pcm = body.getChannelData(0), hit = audioBuffer.getChannelData(0);
        for (let i = 0; i < pcm.length; i++) {
          const t = i / this.ctx.sampleRate;
          pcm[i] = .36 * (hit[Math.floor(t * sampleRate * playbackRate)] ?? 0)
            + .21 * Math.sin(2*Math.PI*3140*t) * Math.exp(-2.5*t)
            + .19 * Math.sin(2*Math.PI*4724*t) * Math.exp(-3.2*t)
            + .1 * Math.sin(2*Math.PI*8190*t) * Math.exp(-6*t);
        }
        this.bufferCache.set('open-triangle', body);
      }
      audioBuffer = this.bufferCache.get('open-triangle')!;
      playbackRate = 1;
    }
    if (instrumentId === 'bangu') playbackRate *= 1.48;
    if (instrumentId === 'bangzi') playbackRate *= .82;
    if (instrumentId === 'chinese-drum') {
      const ctx = this.ctx;
      const key = 'chinese-drum';
      if (!this.bufferCache.has(key)) {
        const body = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const pcm = body.getChannelData(0), hit = audioBuffer.getChannelData(0);
        for (let i = 0; i < pcm.length; i++) {
          const t = i / ctx.sampleRate;
          pcm[i] = .62 * (hit[Math.floor(t * sampleRate * playbackRate)] ?? 0) +
            .45 * Math.sin(2*Math.PI*72*t + 5*(1-Math.exp(-40*t))) * Math.exp(-4*t) +
            .17 * Math.sin(2*Math.PI*117*t) * Math.exp(-7*t);
        }
        this.bufferCache.set(key, body);
      }
      audioBuffer = this.bufferCache.get(key)!;
      playbackRate = 1;
    }
    if (instrumentId === 'gong') {
      audioBuffer = this.bufferCache.get('gong') ?? gongBuffer(this.ctx, audioBuffer, playbackRate);
      this.bufferCache.set('gong', audioBuffer);
      playbackRate = 1;
    }
    source.buffer = audioBuffer;
    const electronicKick = instrumentId === 'electronic-drum-kit' && clampedMidi === 36;
    if (electronicKick) {
      // The kit provides one cycle of a sine wave. Sweep it down into the fundamental.
      source.playbackRate.setValueAtTime(playbackRate * 3.7, startTime);
      source.playbackRate.exponentialRampToValueAtTime(playbackRate, startTime + 0.085);
    } else {
      source.playbackRate.setValueAtTime(playbackRate, startTime);
    }
    if (shape?.scoopCents) {
      source.detune.setValueAtTime(-shape.scoopCents, startTime);
      source.detune.linearRampToValueAtTime(0, startTime + 0.075);
    }
    // A single LFO keeps the scheduling cost independent of note duration.
    let vibrato: OscillatorNode | undefined;
    let depth: GainNode | undefined;
    if (!customVibrato && technique !== 'vibrato' && shape?.vibratoCents && releaseTime - startTime > 0.18) {
      vibrato = this.ctx.createOscillator();
      vibrato.frequency.setValueAtTime(5.5, startTime);
      depth = this.ctx.createGain();
      depth.gain.setValueAtTime(0, startTime + 0.18);
      depth.gain.linearRampToValueAtTime(shape.vibratoCents, startTime + 0.42);
      vibrato.connect(depth);
      depth.connect(source.detune);
    }

    // Loop mode (SF2 gen 54: 1 = continuous loop, 3 = loop until release)
    const sampleMode = getGen(54) ?? 0;
    const shouldLoop =
      (!spec.isPercussion || electronicKick) &&
      (sampleMode === 1 || sampleMode === 3) &&
      header.endLoop > header.startLoop + 16 &&
      header.endLoop <= sample.data.length;

    if (shouldLoop) {
      source.loop = true;
      source.loopStart = header.startLoop / sampleRate;
      source.loopEnd = header.endLoop / sampleRate;
    }

    // Filter stage: combines SF2 initialFilterFc with expressive velocity brightness
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(shape?.resonance ?? 0.7, startTime);
    const baseFc = shape?.cutoffHz ?? centsToHz(getGen(8), 14000);
    const velScale = spec.isPercussion ? 0.65 + 0.35 * clampedVel : 0.45 + 0.65 * clampedVel;
    const cutoff = Math.min(this.ctx.sampleRate * 0.45, Math.max(320, baseFc * velScale));
    filter.frequency.setValueAtTime(cutoff, startTime);

    // Volume ADSR envelope from SF2 generators
    const gainNode = this.ctx.createGain();
    const rawAttenuationCb = !external && instrumentId === 'triangle'
      ? 52 : Math.max(0, getGen(48) ?? 0);
    const sfAttenLinear = Math.pow(10, -Math.min(480, rawAttenuationCb) / 200);
    const calibration = external ? .72 : (INSTRUMENT_GAIN_CALIBRATION[instrumentId] ?? .72);
    const peakGain = Math.max(0.01, Math.min(1.15, Math.pow(clampedVel, 1.25) * sfAttenLinear * calibration));

    const attackSec = shape?.attack ?? (spec.isPercussion
      ? 0.001
      : Math.min(0.65, timecentsToSec(getGen(34), spec.id === 'strings-ensemble' ? 0.14 : 0.008)));
    const holdSec = spec.isPercussion || shape?.decay ? 0 : Math.min(0.4, timecentsToSec(getGen(35), 0.01));
    const decaySec = shape?.decay ?? (spec.isPercussion
      ? 0.05
      : Math.min(6.0, timecentsToSec(getGen(36), 0.9)));
    const sustainCb = Math.max(0, Math.min(1000, getGen(37) ?? 0));
    const sustainFactor = shape?.sustain ?? Math.max(0.06, Math.pow(10, -sustainCb / 200));
    const sustainLevel = Math.max(0.0005, peakGain * sustainFactor);
    const releaseSec = shape?.release ?? (spec.isPercussion
      ? 0.12
      : Math.max(0.06, Math.min(1.8, timecentsToSec(getGen(38), 0.28))));

    const bufferRealDuration = audioBuffer.duration / playbackRate;
    let stopTime: number;

    if (electronicKick) {
      stopTime = startTime + 0.58;
      gainNode.gain.setValueAtTime(0.0001, startTime);
      gainNode.gain.linearRampToValueAtTime(peakGain * 0.76, startTime + 0.002);
      gainNode.gain.exponentialRampToValueAtTime(peakGain * 0.23, startTime + 0.18);
      gainNode.gain.exponentialRampToValueAtTime(0.00008, stopTime);
    } else if (spec.isPercussion) {
      // Percussion hits ring through their natural one-shot sample tail
      const naturalDrumDur = Math.min(4.5, Math.max(0.18, bufferRealDuration));
      stopTime = startTime + naturalDrumDur + 0.03;
      gainNode.gain.setValueAtTime(0.0001, startTime);
      gainNode.gain.linearRampToValueAtTime(peakGain, startTime + 0.002);
      gainNode.gain.setValueAtTime(peakGain, startTime + Math.max(0.02, naturalDrumDur - 0.05));
      gainNode.gain.exponentialRampToValueAtTime(0.00008, stopTime);
    } else {
      const effectiveRelease = Math.max(startTime + attackSec + 0.02, releaseTime);
      const decayEnd = startTime + attackSec + holdSec + decaySec;
      stopTime = shouldLoop
        ? effectiveRelease + releaseSec + 0.03
        : Math.min(startTime + bufferRealDuration + 0.03, effectiveRelease + releaseSec + 0.03);

      gainNode.gain.setValueAtTime(0.0001, startTime);
      gainNode.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);

      if (effectiveRelease > startTime + attackSec + holdSec) {
        gainNode.gain.setValueAtTime(peakGain, startTime + attackSec + holdSec);
        if (effectiveRelease >= decayEnd) {
          gainNode.gain.exponentialRampToValueAtTime(sustainLevel, decayEnd);
          gainNode.gain.setValueAtTime(sustainLevel, effectiveRelease);
        } else {
          const frac = (effectiveRelease - (startTime + attackSec + holdSec)) / Math.max(0.01, decaySec);
          const midLevel = peakGain * Math.pow(sustainLevel / Math.max(0.0005, peakGain), frac);
          gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0004, midLevel), effectiveRelease);
        }
      }
      gainNode.gain.exponentialRampToValueAtTime(0.00008, Math.max(effectiveRelease + 0.03, stopTime));
    }

    source.connect(filter);
    filter.connect(gainNode);
    // Preserve a continuous bow tone while varying bow pressure.
    let bow: OscillatorNode | undefined;
    let pressure: GainNode | undefined;
    let bowDepth: GainNode | undefined;
    if (instrumentId === 'tremolo-strings' && technique !== 'tremolo') {
      bow = this.ctx.createOscillator();
      bow.frequency.setValueAtTime(8.2 + .13 * (midi % 5), startTime);
      pressure = this.ctx.createGain();
      pressure.gain.value = .82;
      bowDepth = this.ctx.createGain();
      bowDepth.gain.value = .24;
      bow.connect(bowDepth);
      bowDepth.connect(pressure.gain);
      gainNode.connect(pressure);
      pressure.connect(output);
      bow.start(startTime);
      bow.stop(stopTime);
    } else gainNode.connect(output);

    vibrato?.start(startTime + 0.18);
    vibrato?.stop(stopTime);
    source.start(startTime);
    source.stop(stopTime);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this.activeHandles.delete(handle);
      try {
        bow?.disconnect();
        bowDepth?.disconnect();
        pressure?.disconnect();
        vibrato?.disconnect();
        depth?.disconnect();
        source.disconnect();
        filter.disconnect();
        gainNode.disconnect();
      } catch {
        // ignore
      }
    };

    const handle: ActiveVoiceHandle = {
      stopTime, detunes: [source.detune],
      disconnect: cleanup,
      stopImmediately: (fadeAt: number) => {
        if (cleaned) return;
        try {
          gainNode.gain.cancelScheduledValues(fadeAt);
          gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), fadeAt);
          gainNode.gain.exponentialRampToValueAtTime(0.00005, fadeAt + 0.025);
          source.stop(fadeAt + 0.03);
          bow?.stop(fadeAt + 0.03);
          vibrato?.stop(fadeAt + 0.03);
        } catch {
          cleanup();
        }
      },
    };

    if (!this.isOffline) {
      this.activeHandles.add(handle);
      source.onended = cleanup;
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

  private getOrCreateBuffer(cacheKey: string, int16Data: Int16Array, sampleRate: number): AudioBuffer {
    const existing = this.bufferCache.get(cacheKey);
    if (existing) return existing;

    const safeRate = Math.max(8000, Math.min(96000, sampleRate));
    const buffer = this.ctx.createBuffer(1, int16Data.length, safeRate);
    const channel = buffer.getChannelData(0);
    const inv = 1 / 32768;
    for (let i = 0; i < int16Data.length; i++) {
      channel[i] = int16Data[i] * inv;
    }
    this.bufferCache.set(cacheKey, buffer);
    return buffer;
  }
}
