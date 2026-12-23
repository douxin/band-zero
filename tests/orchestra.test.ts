import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test, type TestContext } from 'node:test';
import { INSTRUMENT_BY_ID, INSTRUMENT_IDS, INSTRUMENT_REGISTRY, type InstrumentSpec } from '../src/shared/instruments';
import { ScoreSchema, validateScoreDetailed } from '../src/shared/schema';
import { compileTimeline } from '../src/shared/timeline';
import { loadLocalSoundFont } from '../src/audio/SoundfontEngine';
import { BandZeroAudioEngine } from '../src/audio/BandZeroAudioEngine';
import { exportScoreToMidiBytes, midiPortCount } from '../src/audio/export/midiExporter';
import { exportScoreToWav } from '../src/audio/export/wavExporter';

function ensemble(parts: readonly InstrumentSpec[]) {
  return ScoreSchema.parse({
    id: 'ensemble', meta: { title: 'Ensemble' }, timing: { bpm: 96 },
    tracks: parts.map((spec, i) => ({
      id: 'part-' + i, name: spec.name, instrument: spec.id,
      notes: [{ startBeat: 0, durationBeats: 1, velocity: 0.7,
        ...(spec.isPercussion ? { drum: 'kick' } : { pitch: spec.minMidi }) }],
    })),
  });
}

function localBank(t: TestContext) {
  t.mock.method(globalThis, 'fetch', async () => new Response(await readFile('public/soundfonts/TimGM6mb.sf2')));
}

const sampled = INSTRUMENT_REGISTRY.filter(i => i.engine === 'soundfont');
const kit = INSTRUMENT_BY_ID.get('drum-kit')!;
const pitched = sampled.filter(i => !i.isPercussion);

test('the registry, CLI schema and packaged SF2 agree across the playable ranges', async t => {
  assert.deepEqual(INSTRUMENT_REGISTRY.map(s => s.id), [...INSTRUMENT_IDS]);
  assert.equal(INSTRUMENT_BY_ID.size, INSTRUMENT_IDS.length);
  assert.deepEqual(INSTRUMENT_REGISTRY.filter(s => s.isPercussion), [kit]);
  localBank(t);
  const sf = await loadLocalSoundFont();
  for (const spec of pitched) {
    for (let key = spec.minMidi; key <= spec.maxMidi; key++) {
      const data = sf.getKeyData(key, 0, spec.gmProgram)?.sample?.data;
      assert.ok(data?.some(v => v !== 0), spec.id + ' missing sample at ' + key);
    }
  }
  const band = ensemble(INSTRUMENT_REGISTRY);
  assert.deepEqual(validateScoreDetailed(band).warnings, []);
  assert.equal(compileTimeline(band).tracks.length, INSTRUMENT_IDS.length);
  for (const id of ['timpani', 'tubular-bells', 'glockenspiel']) {
    const invalid = ensemble([kit]);
    assert.equal(ScoreSchema.safeParse({ ...invalid, tracks: [{ ...invalid.tracks[0], instrument: id }] }).success, false);
  }
});

test('40 tracks keep separate MIDI routes, including repeated instruments and drum kits', () => {
  const parts = [...INSTRUMENT_REGISTRY, ...pitched.slice(0, 12), kit];
  const score = ensemble(parts);
  const validated = validateScoreDetailed(score);
  assert.equal(validated.valid, true);
  assert.equal(compileTimeline(validated.score!).tracks.length, 40);
  assert.equal(midiPortCount(score), 3);
  const file = Buffer.from(exportScoreToMidiBytes(score));
  assert.equal(file.readUInt16BE(10), 41);
  const routes = new Set<string>();
  let pos = 14;
  for (let i = -1; i < parts.length; i++) {
    assert.equal(file.toString('ascii', pos, pos + 4), 'MTrk');
    const end = pos + 8 + file.readUInt32BE(pos + 4);
    const data = file.subarray(pos + 8, end);
    pos = end;
    if (i < 0) continue;
    assert.deepEqual([...data.subarray(0, 4)], [0, 0xff, 0x21, 1]);
    const port = data[4];
    const pc = 9 + data[8]; // track name with one-byte length, followed by zero delta
    assert.equal(data[pc], 0);
    assert.equal(data[pc + 1] >> 4, 0xC);
    const channel = data[pc + 1] & 15;
    assert.equal(channel === 9, parts[i].isPercussion);
    assert.equal(data[pc + 2], parts[i].gmProgram);
    routes.add(port + '/' + channel);
  }
  assert.equal(routes.size, 40);
  assert.equal(pos, file.length);
  const single = ensemble([...pitched.slice(0, 15), kit]);
  assert.equal(midiPortCount(single), 1);
  assert.equal(Buffer.from(exportScoreToMidiBytes(single)).indexOf(Buffer.from([0xff, 0x21, 1])), -1);
  assert.equal(midiPortCount(ensemble([kit, kit])), 2);
  assert.throws(() => exportScoreToMidiBytes(ensemble(Array(129).fill(kit))), /128/);
});

// Real engine, samples and event scheduling. Stub only Web Audio nodes and the final PCM render.
class AudioGraph {
  currentTime = 0;
  state = 'running';
  static rates: number[] = [];
  constructor(public channels = 2, public frames = 100, public sampleRate = 44100) {}
  createBuffer(numberOfChannels: number, length: number, rate: number) {
    const data = new Float32Array(length);
    return { length, numberOfChannels, duration: length / rate, getChannelData: () => data };
  }
  param() { return { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }; }
  createGain() { return { connect() {}, disconnect() {}, gain: this.param() }; }
  createStereoPanner() { return { ...this.createGain(), pan: {} }; }
  createConvolver() { return this.createGain(); }
  createBiquadFilter() { return { ...this.createGain(), Q: this.param(), frequency: this.param() }; }
  createPeriodicWave() { return {}; }
  createDynamicsCompressor() {
    return { ...this.createGain(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} };
  }
  createBufferSource() {
    let rate = 0;
    return { ...this.createGain(), playbackRate: { setValueAtTime(r: number) { rate = r; } },
      start() { AudioGraph.rates.push(rate); }, stop() {} };
  }
  startRendering() { return this.createBuffer(this.channels, this.frames, this.sampleRate); }
  close() {}
}

test('live and WAV paths schedule all sampled parts, retaining distinct low harp and pizzicato pitches', async t => {
  localBank(t);
  const score = ensemble([...sampled, ...sampled.slice(0, 16)]);
  for (const id of ['harp', 'pizzicato-strings']) {
    const track = score.tracks.find(tr => tr.instrument === id)!;
    const note = track.notes[0];
    track.notes.push({ ...note, pitch: Number(note.pitch) + 1 });
  }
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { AudioContext: AudioGraph, setInterval: () => 1, clearInterval() {} },
  });
  Object.defineProperty(globalThis, 'OfflineAudioContext', { configurable: true, value: AudioGraph });
  const engine = new BandZeroAudioEngine();
  t.after(() => {
    engine.dispose();
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'OfflineAudioContext');
  });
  AudioGraph.rates = [];
  engine.loadScore(score);
  await engine.play();
  assert.equal(engine.getStatus(), 'playing');
  const live = AudioGraph.rates;
  assert.equal(live.length, score.tracks.length + 2);
  let i = 0;
  for (const track of score.tracks) {
    if (track.notes.length === 2) assert.ok(Math.abs(live[i+1] / live[i] - 2 ** (1/12)) < .00001);
    i += track.notes.length;
  }
  AudioGraph.rates = [];
  const wav = await exportScoreToWav(score);
  assert.equal(wav.type, 'audio/wav');
  assert.deepEqual(AudioGraph.rates, live);
});
