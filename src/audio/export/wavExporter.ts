import { INSTRUMENT_BY_ID } from '../../shared/instruments';
import type { Score } from '../../shared/schema';
import { compileTimeline } from '../../shared/timeline';
import { PianoPhysicalEngine, type ActiveVoiceHandle } from '../PianoPhysicalEngine';
import { createStudioHallIR } from '../reverbIr';
import { SoundfontEngine, loadLocalSoundFont } from '../SoundfontEngine';
import { resolveSustainedNoteSpans } from '../sustainResolver';
import { SynthEngine } from '../SynthEngine';

const EXPORT_SAMPLE_RATE = 44100;
const TAIL_SECONDS = 3.2;
const LEAD_IN_SECONDS = 0.05;

/**
 * Render a full multi-instrument Score offline using OfflineAudioContext and encode to 16-bit PCM WAV.
 */
export async function exportScoreToWav(
  score: Score,
  onProgress?: (stage: string) => void
): Promise<Blob> {
  const timeline = compileTimeline(score);
  const totalSec = Math.max(1, timeline.totalSeconds + TAIL_SECONDS + LEAD_IN_SECONDS);
  const totalFrames = Math.ceil(totalSec * EXPORT_SAMPLE_RATE);

  onProgress?.('加载离线音色库...');
  const needsSoundfont = score.tracks.some((t) => INSTRUMENT_BY_ID.get(t.instrument)?.engine === 'soundfont');
  const sf = needsSoundfont ? await loadLocalSoundFont() : null;

  onProgress?.('编排多轨音频渲染图...');
  const offlineCtx = new OfflineAudioContext(2, totalFrames, EXPORT_SAMPLE_RATE);

  const dryBus = offlineCtx.createGain();
  dryBus.gain.value = 0.92;

  const reverbBus = offlineCtx.createConvolver();
  reverbBus.buffer = createStudioHallIR(offlineCtx);

  const wetReturn = offlineCtx.createGain();
  wetReturn.gain.value = 0.52;

  const compressor = offlineCtx.createDynamicsCompressor();
  compressor.threshold.value = -9;
  compressor.knee.value = 14;
  compressor.ratio.value = 3.6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;

  const masterGain = offlineCtx.createGain();
  masterGain.gain.value = 0.92;

  dryBus.connect(compressor);
  reverbBus.connect(wetReturn);
  wetReturn.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(offlineCtx.destination);

  const pianoEngine = new PianoPhysicalEngine(offlineCtx);
  const soundfontEngine = sf ? new SoundfontEngine(offlineCtx, sf) : null;
  const synthEngine = new SynthEngine(offlineCtx);

  // Avoid creating thousands of future voices at once. Keep one continuous
  // render graph so held notes, compressor state and reverb cross each boundary.
  const noteCount = timeline.tracks.reduce((count, track) => count + track.notes.length, 0);
  // Aim for eight upcoming attacks, with fewer suspensions for sparse scores.
  const batchSeconds = typeof offlineCtx.suspend === 'function' && typeof offlineCtx.resume === 'function'
    ? Math.max(0.5, Math.min(4, 8 * timeline.totalSeconds / Math.max(1, noteCount)))
    : totalSec;
  const batches = Array.from({ length: Math.floor(timeline.totalSeconds / batchSeconds) + 1 }, () => ({
    attacks: [] as Array<() => ActiveVoiceHandle | null>,
    disconnects: [] as Array<() => void>,
  }));

  for (const ct of timeline.tracks) {
    const spec = INSTRUMENT_BY_ID.get(ct.track.instrument);
    if (!spec || ct.notes.length === 0) continue;

    const mix = ct.track.mix ?? spec.defaultMix;
    const trackGain = offlineCtx.createGain();
    trackGain.gain.value = mix.volume;

    const panner = offlineCtx.createStereoPanner();
    panner.pan.value = mix.pan;

    const reverbSend = offlineCtx.createGain();
    reverbSend.gain.value = mix.reverbSend;

    trackGain.connect(panner);
    panner.connect(dryBus);
    panner.connect(reverbSend);
    reverbSend.connect(reverbBus);

    const spans = resolveSustainedNoteSpans(ct.notes, ct.sustain, spec.supportsSustain);
    for (const span of spans) {
      const startTime = LEAD_IN_SECONDS + span.note.startSec;
      const releaseTime = Math.max(startTime + 0.03, LEAD_IN_SECONDS + span.releaseSec);

      const batch = Math.floor(span.note.startSec / batchSeconds);
      batches[batch].attacks.push(() => {
        if (spec.engine === 'piano-physical') {
          return pianoEngine.scheduleNote(trackGain, span.note.midi, startTime, releaseTime, span.note.velocity);
        } else if (spec.engine === 'soundfont' && soundfontEngine) {
          return soundfontEngine.scheduleNote(
            trackGain,
            ct.track.instrument,
            span.note.midi,
            startTime,
            releaseTime,
            span.note.velocity
          );
        } else if (spec.engine === 'pipe-organ') {
          return synthEngine.scheduleOrgan(trackGain, span.note.midi, startTime, releaseTime, span.note.velocity);
        } else if (spec.engine === 'synth-pad') {
          return synthEngine.schedulePad(trackGain, span.note.midi, startTime, releaseTime, span.note.velocity);
        } else if (spec.engine === 'synth-lead') {
          return synthEngine.scheduleLead(trackGain, span.note.midi, startTime, releaseTime, span.note.velocity);
        }
        return null;
      });
    }
  }

  function scheduleBatch(batch: typeof batches[number]) {
    for (const disconnect of batch.disconnects) disconnect();
    batch.disconnects.length = 0;
    for (const attack of batch.attacks) {
      const voice = attack();
      if (!voice) continue;
      // Allow filters to ring out after the last source stops. The shared
      // reverb and compressor stay connected for the entire render.
      const cleanupBatch = Math.ceil((voice.stopTime + 0.1) / batchSeconds);
      batches[cleanupBatch]?.disconnects.push(voice.disconnect);
    }
  }

  // The lead-in keeps the next attack safely beyond the suspension quantum.
  let progress = 0;
  const checkpoints = batches.slice(1).map((batch, index) => {
    const time = (index + 1) * batchSeconds;
    return offlineCtx.suspend(time).then(async () => {
      scheduleBatch(batch);
      const percent = Math.floor(time / totalSec * 100);
      if (percent > progress) {
        progress = percent;
        onProgress?.('正在离线合成 WAV · ' + percent + '%');
      }
      await offlineCtx.resume();
    });
  });
  scheduleBatch(batches[0]);
  onProgress?.('正在离线合成 WAV 音频...');
  const [renderedBuffer] = await Promise.all([offlineCtx.startRendering(), ...checkpoints]);

  onProgress?.('正在编码 16-bit WAV 文件...');
  return encodeAudioBufferToWavBlob(renderedBuffer);
}

function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const channels: Float32Array[] = [];
  let maxAbs = 0;
  for (let ch = 0; ch < numChannels; ch++) {
    const data = buffer.getChannelData(ch);
    channels.push(data);
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  const normScale = maxAbs > 0.98 ? 0.98 / maxAbs : 1.0;

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] * normScale));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
