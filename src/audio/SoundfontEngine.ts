import * as sf2 from 'soundfont2';
import type { SoundFont2 } from 'soundfont2';
import { INSTRUMENT_BY_ID, type InstrumentId } from '../shared/instruments';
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
};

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

  constructor(ctx: BaseAudioContext, sf: SoundFont2) {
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
    velocity: number
  ): ActiveVoiceHandle | null {
    const spec = INSTRUMENT_BY_ID.get(instrumentId);
    if (!spec) return null;

    const bank = spec.isPercussion ? 128 : 0;
    const preset = spec.gmProgram;
    const clampedMidi = Math.max(0, Math.min(127, Math.round(midi)));
    const clampedVel = Math.max(0.08, Math.min(1.0, velocity));

    const keyData = this.sf.getKeyData(clampedMidi, bank, preset);
    if (!keyData || !keyData.sample || !keyData.sample.data || keyData.sample.data.length === 0) {
      return null;
    }

    const { sample, generators } = keyData;
    const header = sample.header;
    const sampleRate = header.sampleRate || 44100;
    const audioBuffer = this.getOrCreateBuffer(header.name + ':' + header.start, sample.data, sampleRate);

    const getGen = (id: number): number | undefined => {
      const g = (generators as Record<number, { value?: number } | undefined>)[id];
      return g?.value;
    };

    const source = this.ctx.createBufferSource();
    source.buffer = audioBuffer;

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
    const semitoneDiff = clampedMidi - rootKey + coarseTune + fineTune / 100;
    // The lowest harp and pizzicato samples transpose down by more than three octaves.
    const playbackRate = Math.max(1 / 16, Math.min(8, Math.pow(2, semitoneDiff / 12)));
    source.playbackRate.setValueAtTime(playbackRate, startTime);

    // Loop mode (SF2 gen 54: 1 = continuous loop, 3 = loop until release)
    const sampleMode = getGen(54) ?? 0;
    const shouldLoop =
      !spec.isPercussion &&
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
    filter.Q.setValueAtTime(0.7, startTime);
    const baseFc = centsToHz(getGen(8), 14000);
    const velScale = spec.isPercussion ? 0.65 + 0.35 * clampedVel : 0.45 + 0.65 * clampedVel;
    const cutoff = Math.min(this.ctx.sampleRate * 0.45, Math.max(320, baseFc * velScale));
    filter.frequency.setValueAtTime(cutoff, startTime);

    // Volume ADSR envelope from SF2 generators
    const gainNode = this.ctx.createGain();
    const rawAttenuationCb = Math.max(0, getGen(48) ?? 0);
    const sfAttenLinear = Math.pow(10, -Math.min(480, rawAttenuationCb) / 200);
    const calibration = INSTRUMENT_GAIN_CALIBRATION[instrumentId] ?? 0.72;
    const peakGain = Math.max(0.01, Math.min(1.15, Math.pow(clampedVel, 1.25) * sfAttenLinear * calibration));

    const attackSec = spec.isPercussion
      ? 0.001
      : Math.min(0.65, timecentsToSec(getGen(34), spec.id === 'strings-ensemble' ? 0.14 : 0.008));
    const holdSec = spec.isPercussion ? 0 : Math.min(0.4, timecentsToSec(getGen(35), 0.01));
    const decaySec = spec.isPercussion
      ? 0.05
      : Math.min(6.0, timecentsToSec(getGen(36), 0.9));
    const sustainCb = Math.max(0, Math.min(1000, getGen(37) ?? 0));
    const sustainFactor = Math.max(0.06, Math.pow(10, -sustainCb / 200));
    const sustainLevel = Math.max(0.0005, peakGain * sustainFactor);
    const releaseSec = spec.isPercussion
      ? 0.12
      : Math.max(0.06, Math.min(1.8, timecentsToSec(getGen(38), 0.28)));

    const bufferRealDuration = audioBuffer.duration / playbackRate;
    let stopTime: number;

    if (spec.isPercussion) {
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
    gainNode.connect(output);

    source.start(startTime);
    source.stop(stopTime);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this.activeHandles.delete(handle);
      try {
        source.disconnect();
        filter.disconnect();
        gainNode.disconnect();
      } catch {
        // ignore
      }
    };

    const handle: ActiveVoiceHandle = {
      stopImmediately: (fadeAt: number) => {
        if (cleaned) return;
        try {
          gainNode.gain.cancelScheduledValues(fadeAt);
          gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), fadeAt);
          gainNode.gain.exponentialRampToValueAtTime(0.00005, fadeAt + 0.025);
          source.stop(fadeAt + 0.03);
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
