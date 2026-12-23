import { INSTRUMENT_BY_ID, type InstrumentId, type SynthEngineKind } from '../shared/instruments';
import type { Score } from '../shared/schema';
import { type CompiledTimeline, compileTimeline } from '../shared/timeline';
import { PianoPhysicalEngine } from './PianoPhysicalEngine';
import { createStudioHallIR } from './reverbIr';
import { SoundfontEngine, loadLocalSoundFont } from './SoundfontEngine';
import { type ScheduledNoteSpan, resolveSustainedNoteSpans } from './sustainResolver';
import { SynthEngine } from './SynthEngine';

export type PlaybackStatus = 'stopped' | 'loading' | 'playing' | 'paused';

interface TrackPlaybackState {
  trackId: string;
  instrument: InstrumentId;
  spans: ScheduledNoteSpan[];
  nextIdx: number;
  volume: number;
  inputNode: GainNode;
  panNode: StereoPannerNode;
  reverbSendNode: GainNode;
}

export interface BandZeroAudioCallbacks {
  onStatusChange?: (status: PlaybackStatus) => void;
  onTimeUpdate?: (timeSec: number) => void;
  onEnded?: () => void;
  onError?: (err: Error) => void;
}

const LOOKAHEAD_SEC = 0.16;
const SCHEDULER_INTERVAL_MS = 25;
const START_LEAD_SEC = 0.045;

export class BandZeroAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private samples = new Float32Array(2048);
  private silentTracks: ReadonlySet<string> = new Set();
  private dryBus: GainNode | null = null;
  private reverbBus: ConvolverNode | null = null;
  private wetReturn: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private pianoEngine: PianoPhysicalEngine | null = null;
  private soundfontEngine: SoundfontEngine | null = null;
  private synthEngine: SynthEngine | null = null;

  private score: Score | null = null;
  private timeline: CompiledTimeline | null = null;
  private trackStates: TrackPlaybackState[] = [];

  private status: PlaybackStatus = 'stopped';
  private loopEnabled = false;
  private masterVolume = 0.88;

  private playbackStartCtxTime = 0;
  private pauseOffsetSec = 0;
  private playRequest = 0;
  private schedulerId: number | null = null;
  private callbacks: BandZeroAudioCallbacks;

  constructor(callbacks: BandZeroAudioCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: BandZeroAudioCallbacks): void {
    this.callbacks = callbacks;
  }

  public loadScore(score: Score): CompiledTimeline {
    this.stop();
    this.silentTracks = new Set();
    this.score = score;
    this.timeline = compileTimeline(score);
    this.pauseOffsetSec = 0;
    if (this.ctx) {
      this.rebuildTrackGraph();
    }
    this.callbacks.onTimeUpdate?.(0);
    return this.timeline;
  }

  public getTimeline(): CompiledTimeline | null {
    return this.timeline;
  }

  public getStatus(): PlaybackStatus {
    return this.status;
  }

  public getCurrentTimeSec(): number {
    if (!this.timeline) return 0;
    if (this.status === 'playing' && this.ctx) {
      const elapsed = Math.max(0, this.ctx.currentTime - this.playbackStartCtxTime);
      return Math.min(this.timeline.totalSeconds, elapsed);
    }
    return Math.min(this.timeline.totalSeconds, Math.max(0, this.pauseOffsetSec));
  }

  public setLoop(enabled: boolean): void {
    this.loopEnabled = enabled;
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1.2, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  // Monitor changes affect both the dry bus and new reverb sends, never the score.
  public setSilentTracks(ids: ReadonlySet<string>): void {
    this.silentTracks = ids;
    if (!this.ctx) return;
    for (const track of this.trackStates) {
      const target = ids.has(track.trackId) ? 0 : track.volume;
      track.inputNode.gain.setTargetAtTime(target, this.ctx.currentTime, .008);
    }
  }

  // Tap the post-fader signal only when a meter is visible.
  public readPeak(): number {
    if (!this.ctx || !this.masterGain || this.status !== 'playing') return 0;
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = this.samples.length;
      this.masterGain.connect(this.analyser);
    }
    this.analyser.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const value of this.samples) peak = Math.max(peak, Math.abs(value));
    return peak;
  }

  // Unlock Web Audio inside the library click, before the asynchronous score fetch.
  public async prepare(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') await ctx.resume();
  }

  public async play(): Promise<void> {
    if (!this.score || !this.timeline) return;
    if (this.status === 'playing' || this.status === 'loading') return;

    const request = ++this.playRequest;
    this.setStatus('loading');
    try {
      const needsSoundfont = this.score.tracks.some((t) => {
        const spec = INSTRUMENT_BY_ID.get(t.instrument);
        return spec?.engine === 'soundfont';
      });

      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
        if (request !== this.playRequest) return;
      }

      if (needsSoundfont && !this.soundfontEngine) {
        const sf = await loadLocalSoundFont();
        if (request !== this.playRequest) return;
        this.soundfontEngine = new SoundfontEngine(ctx, sf);
      }

      this.rebuildTrackGraph();

      if (this.pauseOffsetSec >= this.timeline.totalSeconds - 0.05) {
        this.pauseOffsetSec = 0;
      }

      this.resetTrackCursors(this.pauseOffsetSec);
      this.playbackStartCtxTime = ctx.currentTime + START_LEAD_SEC - this.pauseOffsetSec;
      this.setStatus('playing');
      this.startScheduler();
    } catch (err) {
      if (request !== this.playRequest) return;
      this.stop();
      this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }

  public pause(): void {
    if (this.status !== 'playing') return;
    this.pauseOffsetSec = this.getCurrentTimeSec();
    this.stopScheduler();
    this.stopAllVoices();
    this.setStatus('paused');
    this.callbacks.onTimeUpdate?.(this.pauseOffsetSec);
  }

  public stop(): void {
    this.playRequest++;
    this.stopScheduler();
    this.stopAllVoices();
    this.pauseOffsetSec = 0;
    if (this.status !== 'stopped') {
      this.setStatus('stopped');
    }
    this.callbacks.onTimeUpdate?.(0);
  }

  public seek(targetSec: number): void {
    if (!this.timeline) return;
    const clamped = Math.max(0, Math.min(this.timeline.totalSeconds, targetSec));
    this.pauseOffsetSec = clamped;

    if (this.status === 'playing' && this.ctx) {
      this.stopAllVoices();
      this.resetTrackCursors(clamped);
      this.playbackStartCtxTime = this.ctx.currentTime + START_LEAD_SEC - clamped;
      this.scheduleAhead();
    }

    this.callbacks.onTimeUpdate?.(clamped);
  }

  public dispose(): void {
    this.stop();
    this.score = null;
    this.timeline = null;
    this.disconnectTrackGraph();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.pianoEngine = null;
    this.soundfontEngine = null;
    this.synthEngine = null;
  }

  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    // Master mixer bus: Dry + Shared Concert Hall Reverb -> Limiter/Compressor -> MasterGain -> Destination
    const dryBus = ctx.createGain();
    dryBus.gain.value = 0.92;
    this.dryBus = dryBus;

    const reverbBus = ctx.createConvolver();
    reverbBus.buffer = createStudioHallIR(ctx);
    this.reverbBus = reverbBus;

    const wetReturn = ctx.createGain();
    wetReturn.gain.value = 0.52;
    this.wetReturn = wetReturn;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -9;
    compressor.knee.value = 14;
    compressor.ratio.value = 3.6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;
    this.compressor = compressor;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.masterVolume;
    this.masterGain = masterGain;

    dryBus.connect(compressor);
    reverbBus.connect(wetReturn);
    wetReturn.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.pianoEngine = new PianoPhysicalEngine(ctx);
    this.synthEngine = new SynthEngine(ctx);

    return ctx;
  }

  private disconnectTrackGraph(): void {
    for (const ts of this.trackStates) {
      try {
        ts.inputNode.disconnect();
        ts.panNode.disconnect();
        ts.reverbSendNode.disconnect();
      } catch {
        // ignore
      }
    }
    this.trackStates = [];
  }

  private rebuildTrackGraph(): void {
    this.disconnectTrackGraph();
    if (!this.ctx || !this.timeline || !this.dryBus || !this.reverbBus) return;

    const ctx = this.ctx;
    this.trackStates = this.timeline.tracks.map((ct) => {
      const spec = INSTRUMENT_BY_ID.get(ct.track.instrument)!;
      const mix = ct.track.mix ?? spec.defaultMix;

      const inputNode = ctx.createGain();
      inputNode.gain.value = this.silentTracks.has(ct.track.id) ? 0 : mix.volume;

      const panNode = ctx.createStereoPanner();
      panNode.pan.value = mix.pan;

      const reverbSendNode = ctx.createGain();
      reverbSendNode.gain.value = mix.reverbSend;

      inputNode.connect(panNode);
      panNode.connect(this.dryBus!);
      panNode.connect(reverbSendNode);
      reverbSendNode.connect(this.reverbBus!);

      const spans = resolveSustainedNoteSpans(ct.notes, ct.sustain, spec.supportsSustain);

      return {
        trackId: ct.track.id,
        instrument: ct.track.instrument,
        spans,
        volume: mix.volume,
        nextIdx: 0,
        inputNode,
        panNode,
        reverbSendNode,
      };
    });
  }

  private resetTrackCursors(fromSec: number): void {
    for (const ts of this.trackStates) {
      // Find the first future onset in performance time.
      let lo = 0;
      let hi = ts.spans.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (ts.spans[mid].note.startSec < fromSec) {
          lo = mid + 1;
        } else {
          hi = mid;
        }
      }
      ts.nextIdx = lo;
      const spec = INSTRUMENT_BY_ID.get(ts.instrument)!;
      if (spec.isPercussion || !this.ctx || !lo) continue;
      // Resume held notes (including pedal holds) for their remaining duration.
      const start = this.ctx.currentTime + START_LEAD_SEC;
      for (let i = 0; i < lo; i++) {
        const { note, releaseSec } = ts.spans[i];
        if (releaseSec <= fromSec + 0.01) continue;
        this.dispatchNote(spec.engine, ts.instrument, ts.inputNode, note.midi,
          start, start + (releaseSec - fromSec), note.velocity);
      }
    }
  }

  private startScheduler(): void {
    this.stopScheduler();
    this.scheduleAhead();
    this.schedulerId = window.setInterval(() => {
      try {
        this.scheduleAhead();
      } catch (err) {
        this.stop();
        this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }, SCHEDULER_INTERVAL_MS);
  }

  private stopScheduler(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private scheduleAhead(): void {
    if (this.status !== 'playing' || !this.ctx || !this.timeline) return;

    const nowCtx = this.ctx.currentTime;
    const songNowSec = nowCtx - this.playbackStartCtxTime;
    const horizonSec = songNowSec + LOOKAHEAD_SEC;

    for (const ts of this.trackStates) {
      const spec = INSTRUMENT_BY_ID.get(ts.instrument);
      if (!spec) continue;

      while (ts.nextIdx < ts.spans.length) {
        const span = ts.spans[ts.nextIdx];
        if (span.note.startSec > horizonSec) break;
        ts.nextIdx++;

        // Skip stale events significantly in the past
        if (span.note.startSec < songNowSec - 0.12) continue;

        const audioStart = Math.max(nowCtx + 0.004, this.playbackStartCtxTime + span.note.startSec);
        const audioRelease = Math.max(
          audioStart + 0.03,
          this.playbackStartCtxTime + span.releaseSec
        );

        this.dispatchNote(spec.engine, ts.instrument, ts.inputNode, span.note.midi, audioStart, audioRelease, span.note.velocity);
      }
    }

    // Check end of piece (with small tail allowance so final chord finishes cleanly)
    const endMargin = this.loopEnabled ? 0.05 : 1.4;
    if (songNowSec >= this.timeline.totalSeconds + endMargin) {
      if (this.loopEnabled && this.timeline.totalSeconds > 0.1) {
        this.pauseOffsetSec = 0;
        this.resetTrackCursors(0);
        this.playbackStartCtxTime = nowCtx + START_LEAD_SEC;
        this.callbacks.onTimeUpdate?.(0);
      } else {
        this.stop();
        this.callbacks.onEnded?.();
      }
    }
  }

  private dispatchNote(
    engineKind: SynthEngineKind,
    instrumentId: InstrumentId,
    output: AudioNode,
    midi: number,
    startTime: number,
    releaseTime: number,
    velocity: number
  ): void {
    if (engineKind === 'piano-physical' && this.pianoEngine) {
      this.pianoEngine.scheduleNote(output, midi, startTime, releaseTime, velocity);
    } else if (engineKind === 'soundfont' && this.soundfontEngine) {
      this.soundfontEngine.scheduleNote(output, instrumentId, midi, startTime, releaseTime, velocity);
    } else if (engineKind === 'pipe-organ' && this.synthEngine) {
      this.synthEngine.scheduleOrgan(output, midi, startTime, releaseTime, velocity);
    } else if (engineKind === 'synth-pad' && this.synthEngine) {
      this.synthEngine.schedulePad(output, midi, startTime, releaseTime, velocity);
    } else if (engineKind === 'synth-lead' && this.synthEngine) {
      this.synthEngine.scheduleLead(output, midi, startTime, releaseTime, velocity);
    }
  }

  private stopAllVoices(): void {
    this.pianoEngine?.stopAll();
    this.soundfontEngine?.stopAll();
    this.synthEngine?.stopAll();
  }

  private setStatus(status: PlaybackStatus): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status);
  }
}
