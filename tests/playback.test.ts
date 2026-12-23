import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BandZeroAudioEngine } from '../src/audio/BandZeroAudioEngine';
import { SynthEngine } from '../src/audio/SynthEngine';
import { ScoreSchema } from '../src/shared/schema';
import { exportScoreToMidiBytes } from '../src/audio/export/midiExporter';

const score = ScoreSchema.parse({
  id: 'song', meta: { title: 'Test' }, timing: { bpm: 60 },
  tracks: [{ id: 'pad', name: 'Pad', instrument: 'synth-pad',
    notes: [{ pitch: 'C4', startBeat: 0, durationBeats: 4, velocity: .8 }] }],
});

// Only simulate the Web Audio clock and routing. The scheduler and score compiler are real.
class TestContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
  createStereoPanner() { return { ...this.createGain(), pan: {} }; }
  createConvolver() { return this.createGain(); }
  createDynamicsCompressor() {
    return { ...this.createGain(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} };
  }
  createPeriodicWave() { return {}; }
  createBuffer(_channels: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  close() {}
}

function engineFixture(t: import('node:test').TestContext) {
  const errors: Error[] = [];
  const engine = new BandZeroAudioEngine({ onError: err => errors.push(err) });
  Object.defineProperty(globalThis, 'window', {
    value: { AudioContext: TestContext, setInterval: () => 1, clearInterval() {} }, configurable: true,
  });
  t.after(() => {
    engine.dispose();
    Reflect.deleteProperty(globalThis, 'window');
    assert.deepEqual(errors, []);
  });
  return engine;
}

test('stop during instrument loading cannot restart playback after loading finishes', async t => {
  const engine = engineFixture(t);
  const violin = structuredClone(score);
  violin.tracks[0].instrument = 'violin';
  engine.loadScore(violin);
  let resolve!: (res: Response) => void;
  const response = new Promise<Response>(r => { resolve = r; });
  t.mock.method(globalThis, 'fetch', () => response);
  const starting = engine.play();
  assert.equal(engine.getStatus(), 'loading');
  engine.stop();
  const { readFile } = await import('node:fs/promises');
  resolve(new Response(await readFile('public/soundfonts/TimGM6mb.sf2')));
  await starting;
  assert.equal(engine.getStatus(), 'stopped');
});

test('seeking into a held chord schedules only its remaining duration', async t => {
  const engine = engineFixture(t);
  const pad = t.mock.method(SynthEngine.prototype, 'schedulePad', (..._args: Parameters<SynthEngine['schedulePad']>) => null);
  engine.loadScore(score);
  engine.seek(2.5);
  await engine.play();
  assert.equal(engine.getStatus(), 'playing');
  assert.equal(pad.mock.callCount(), 1);
  const [, midi, start, end] = pad.mock.calls[0].arguments;
  assert.equal(midi, 60);
  assert.ok(Math.abs(end - start - 1.5) < 1e-6);
});

test('MIDI preserves humanized onset at 480 ticks per quarter note', () => {
  const humanized = structuredClone(score);
  humanized.tracks[0].notes[0].microOffsetSec = .1;
  const file = Buffer.from(exportScoreToMidiBytes(humanized));
  assert.notEqual(file.indexOf(Buffer.from([48, 0x90, 60, 102])), -1);
});
