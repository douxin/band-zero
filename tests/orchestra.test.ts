import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test, type TestContext } from 'node:test';
import { instrumentCatalog } from '../cli/instrument-catalog';
import { DRUM_BY_ID, DRUM_IDS, INSTRUMENT_BY_ID, INSTRUMENT_IDS, INSTRUMENT_REGISTRY, type InstrumentSpec } from '../src/shared/instruments';
import { ScoreSchema, validateScoreDetailed } from '../src/shared/schema';
import { compileTimeline } from '../src/shared/timeline';
import { getInstrumentSample, loadLocalSoundFont, SoundfontEngine } from '../src/audio/SoundfontEngine';
import { BandZeroAudioEngine } from '../src/audio/BandZeroAudioEngine';
import { exportScoreToMidiBytes, midiPortCount } from '../src/audio/export/midiExporter';
import { exportScoreToWav } from '../src/audio/export/wavExporter';

function ensemble(parts: readonly InstrumentSpec[]) {
  return ScoreSchema.parse({
    id: 'ensemble', meta: { title: 'Ensemble' }, timing: { bpm: 96 },
    tracks: parts.map((spec, i) => ({
      id: 'part-' + i, name: spec.name, instrument: spec.id,
      notes: [{ startBeat: 0, durationBeats: 1, velocity: 0.7,
        ...(spec.isPercussion ? { drum: spec.drumIds![0] } : { pitch: spec.minMidi }) }],
    })),
  });
}

function localBank(t: TestContext) {
  t.mock.method(globalThis, 'fetch', async () => new Response(await readFile('public/soundfonts/TimGM6mb.sf2')));
}

const sampled = INSTRUMENT_REGISTRY.filter(i => i.engine === 'soundfont');
const kit = INSTRUMENT_BY_ID.get('drum-kit')!;
const pitched = sampled.filter(i => !i.isPercussion);

test('the bilingual instrument catalog matches the live registry and its examples are playable', async () => {
  const catalog = await readFile('docs/instruments.md', 'utf8');
  assert.equal(catalog, instrumentCatalog(), 'Run npm run docs:instruments to refresh the catalog');
  const tracks = [...catalog.matchAll(/```json\n(.+)\n```/g)].map(match => JSON.parse(match[1]));
  assert.equal(tracks.length, 3);
  const result = validateScoreDetailed({ ...ensemble([]), tracks });
  assert.ok(result.valid);
  assert.deepEqual(result.warnings, []);
  for (const readme of ['README.md', 'README.zh-CN.md']) {
    const text = await readFile(readme, 'utf8');
    assert.ok(text.includes('](docs/instruments.md)'));
    assert.ok(text.includes(String(INSTRUMENT_REGISTRY.length)));
  }
});

test('the registry, CLI schema and packaged SF2 agree across the playable ranges', async t => {
  assert.deepEqual(INSTRUMENT_REGISTRY.map(s => s.id), [...INSTRUMENT_IDS]);
  assert.equal(INSTRUMENT_BY_ID.size, INSTRUMENT_IDS.length);
  assert.deepEqual(new Set(INSTRUMENT_REGISTRY.flatMap(s => s.drumIds ?? [])), new Set(DRUM_IDS));
  for (const spec of INSTRUMENT_REGISTRY) {
    assert.equal(spec.isPercussion, !!spec.drumIds?.length);
    assert.ok(spec.gmProgram >= 0 && spec.gmProgram < 128);
  }
  localBank(t);
  const sf = await loadLocalSoundFont();
  for (const spec of pitched) {
    for (let key = spec.minMidi; key <= spec.maxMidi; key++) {
      const data = getInstrumentSample(sf, spec, key)?.sample?.data;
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

test('each unpitched track accepts only its own IDs and plays the documented keys on channel 10', async t => {
  localBank(t);
  const sf = await loadLocalSoundFont();
  for (const spec of sampled.filter(s => s.isPercussion)) {
    const score = ensemble([spec]);
    const track = score.tracks[0];
    for (const drum of DRUM_IDS) {
      track.notes[0].drum = drum;
      const valid = spec.drumIds!.includes(drum);
      assert.equal(ScoreSchema.safeParse(score).success, valid, spec.id + '/' + drum);
      if (!valid) continue;
      const midi = DRUM_BY_ID.get(drum)!.midi;
      assert.ok(getInstrumentSample(sf, spec, midi)?.sample.data.some(x => x !== 0));
      assert.equal(compileTimeline(score).tracks[0].notes[0].midi, midi);
      assert.ok(Buffer.from(exportScoreToMidiBytes(score)).includes(Buffer.from([0x99, midi, 89])));
    }
    track.notes[0] = { startBeat: 0, durationBeats: 1, velocity: 0.7, pitch: 60 };
    assert.equal(ScoreSchema.safeParse(score).success, false);
  }
});

test('all instruments keep separate MIDI routes, including repeated instruments and drum kits', () => {
  const parts = [...INSTRUMENT_REGISTRY, ...pitched.slice(0, 12), kit];
  const score = ensemble(parts);
  const validated = validateScoreDetailed(score);
  assert.equal(validated.valid, true);
  assert.equal(compileTimeline(validated.score!).tracks.length, parts.length);
  const drums = parts.filter(part => part.isPercussion).length;
  assert.equal(midiPortCount(score), Math.max(drums, Math.ceil((parts.length - drums) / 15)));
  assert.equal(midiPortCount(ensemble(Array(40).fill(pitched[0]))), 3);
  const file = Buffer.from(exportScoreToMidiBytes(score));
  assert.equal(file.readUInt16BE(10), parts.length + 1);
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
  assert.equal(routes.size, parts.length);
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
    return { length, numberOfChannels, sampleRate: rate, duration: length / rate, getChannelData: () => data };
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
  static oscillators: number[] = [];
  createOscillator() {
    let hz = 0;
    return { ...this.createGain(), setPeriodicWave() {}, frequency: { setValueAtTime(value: number) { hz = value; } },
      start() { AudioGraph.oscillators.push(hz); }, stop() {} };
  }
  createBufferSource() {
    let rate = 0;
    return { ...this.createGain(), detune: this.param(), playbackRate: { ...this.param(), setValueAtTime(r: number) { rate = r; } },
      start() { AudioGraph.rates.push(rate); }, stop() {} };
  }
  startRendering() { return this.createBuffer(this.channels, this.frames, this.sampleRate); }
  close() {}
}

test('electronic kicks loop the short sine sample and gong hits reuse a resonant tail', async t => {
  localBank(t);
  const graph = new AudioGraph();
  const ctx = graph as unknown as BaseAudioContext;
  const sources: AudioBufferSourceNode[] = [];
  const makeSource = graph.createBufferSource.bind(graph);
  t.mock.method(graph, 'createBufferSource', () => {
    const source = makeSource();
    sources.push(source as unknown as AudioBufferSourceNode);
    return source;
  });
  const engine = new SoundfontEngine(ctx, await loadLocalSoundFont());
  engine.scheduleNote(ctx.createGain(), 'electronic-drum-kit', 36, 0, 0.2, 0.7);
  assert.equal(sources[0].loop, true);
  assert.ok(sources[0].loopEnd > sources[0].loopStart);
  engine.scheduleNote(ctx.createGain(), 'gong', 52, 0, 0.2, 0.7);
  engine.scheduleNote(ctx.createGain(), 'gong', 52, 1, 1.2, 0.7);
  const gong = sources[1].buffer!;
  assert.equal(gong, sources[2].buffer);
  const tail = gong.getChannelData(0).subarray(gong.sampleRate);
  assert.ok(tail.every(Number.isFinite));
  assert.ok(tail.some(value => Math.abs(value) > 0.01));
});

test('live and WAV paths schedule all sampled parts, retaining distinct low harp and pizzicato pitches', async t => {
  localBank(t);
  const score = ensemble([...sampled, ...sampled.slice(0, 16), INSTRUMENT_BY_ID.get('pipe-organ')!]);
  const alto = score.tracks.find(t => t.instrument === 'alto-sax')!;
  alto.notes[0].pitch = 63;
  for (const id of ['harp', 'pizzicato-strings', 'alto-sax']) {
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
  AudioGraph.oscillators = [];
  engine.loadScore(score);
  await engine.play();
  assert.equal(engine.getStatus(), 'playing');
  const live = AudioGraph.rates;
  assert.equal(live.length, score.tracks.length - 1 + 3);
  const frequencies = [...AudioGraph.oscillators];
  const organ = frequencies.filter(hz => hz > 20);
  assert.equal(organ.length, 2);
  assert.ok(Math.abs(organ[0] - 32.703) < 0.001);
  assert.ok(frequencies.includes(5.5));
  assert.ok(live.every(rate => rate > 0 && Number.isFinite(rate)));
  let i = 0;
  for (const track of score.tracks) {
    if (track.notes.length === 2) assert.ok(Math.abs(live[i+1] / live[i] - 2 ** (1/12)) < .00001);
    i += track.notes.length;
  }
  AudioGraph.rates = [];
  const wav = await exportScoreToWav(score);
  assert.equal(wav.type, 'audio/wav');
  assert.deepEqual(AudioGraph.rates, live);
  assert.deepEqual(AudioGraph.oscillators.slice(frequencies.length), frequencies);
});

test('WAV batches keep one graph and schedule each attack once across render checkpoints', async t => {
  localBank(t);
  const counts: number[] = [];
  const checkpoints: number[] = [];
  class BatchedGraph extends AudioGraph {
    suspend(time: number) {
      checkpoints.push(time);
      return Promise.resolve();
    }
    async resume() { counts.push(AudioGraph.rates.length); }
    startRendering() {
      counts.push(AudioGraph.rates.length);
      return super.startRendering();
    }
  }
  Object.defineProperty(globalThis, 'OfflineAudioContext', { configurable: true, value: BatchedGraph });
  t.after(() => { Reflect.deleteProperty(globalThis, 'OfflineAudioContext'); });
  AudioGraph.rates = [];
  const score = ensemble([INSTRUMENT_BY_ID.get('violin')!]);
  score.timing.bpm = 60;
  score.tracks[0].notes = [
    { pitch: 60, startBeat: 0, durationBeats: 6, velocity: .7 },
    { pitch: 62, startBeat: 4, durationBeats: 1, velocity: .7, microOffsetSec: -.01 },
    { pitch: 64, startBeat: 4, durationBeats: 1, velocity: .7 },
    { pitch: 67, startBeat: 8, durationBeats: 1, velocity: .7 },
  ];
  const stages: string[] = [];
  await exportScoreToWav(score, stage => stages.push(stage));
  assert.deepEqual(checkpoints, [4, 8]);
  assert.deepEqual(counts, [2, 3, 4]);
  assert.equal(stages.filter(stage => stage.endsWith('%')).length, 2);
});

test('dense WAV batches disconnect finished voices only after their release tails', async t => {
  const checkpoints: number[] = [];
  const stopped: number[] = [];
  const disconnected: number[][] = [];
  class DenseGraph extends AudioGraph {
    createOscillator() {
      const osc = super.createOscillator();
      let stopTime = 0;
      return {
        ...osc,
        stop(time = 0) { stopTime = time; },
        disconnect() { stopped.push(stopTime); },
      };
    }
    suspend(time: number) {
      checkpoints.push(time);
      return Promise.resolve();
    }
    async resume() { disconnected.push(stopped.splice(0)); }
  }
  Object.defineProperty(globalThis, 'OfflineAudioContext', { configurable: true, value: DenseGraph });
  t.after(() => { Reflect.deleteProperty(globalThis, 'OfflineAudioContext'); });
  const score = ensemble([INSTRUMENT_BY_ID.get('pipe-organ')!]);
  score.timing.bpm = 60;
  score.tracks[0].notes = Array.from({ length: 32 }, (_, i) => ({
    pitch: 40 + i, startBeat: 0, durationBeats: i === 0 ? 2 : 0.15, velocity: .7,
  }));
  await exportScoreToWav(score);
  assert.deepEqual(checkpoints, [0.5, 1, 1.5, 2]);
  // Both pipes stop at 0.48s. Retain them past the first boundary for filter decay.
  assert.deepEqual(disconnected.map(group => group.length), [0, 62, 0, 0]);
  assert.ok(disconnected[1].every(time => Math.abs(time - 0.48) < 1e-6));
});
