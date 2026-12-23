import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportScoreToMidiBytes } from '../src/audio/export/midiExporter';
import { timedLane, valueAt } from '../src/audio/automation';
import { renderEffect } from '../src/audio/cinematic';
import { sampleLayer, selectSample } from '../src/audio/soundBanks';
import { INSTRUMENT_REGISTRY } from '../src/shared/instruments';
import { perform } from '../src/shared/performance';
import { ScoreSchema, validateScoreDetailed } from '../src/shared/schema';
import { compileTimeline } from '../src/shared/timeline';

const track = {
  id: 'bow', instrument: 'erhu', name: '二胡',
  notes: [{ startBeat: 0, durationBeats: 4, pitch: 'D4', articulation: 'portamento', targetPitch: 69 }],
  controls: { expression: [{ beat: 4, value: 1 }, { beat: 0, value: 0 }],
    pitchBend: [{ beat: 2, value: .5 }], vibratoRate: [{ beat: 0, value: 5 }],
    vibratoDepth: [{ beat: 1, value: 20 }] },
};
const input = { id: 'song', meta: { title: 'Test' }, timing: { bpm: 60 }, tracks: [track] };

test('performance examples parse, normalize and preserve slide targets and expression', async () => {
  const docs = await readFile('docs/performance.md','utf8');
  const examples = [...docs.matchAll(/```json\n([\s\S]*?)\n```/g)].flatMap(m => JSON.parse(m[1]));
  assert.equal(examples.length, 4);
  const result = validateScoreDetailed({ ...input, tracks: examples });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  const song = validateScoreDetailed(input).score!;
  assert.equal(song.tracks[0].notes[0].targetPitch, 'A4');
  const tl = compileTimeline(song);
  const lane = timedLane(song.tracks[0].controls!.expression!, 1, tl);
  assert.equal(valueAt(lane, 2.5), .625);
  assert.equal(valueAt(lane, 7), 1);
  const bytes = Buffer.from(exportScoreToMidiBytes(song));
  for (const msg of [[0xb0,11,0],[0xb0,11,127],[0xb0,1,25],[0xb0,76,53],[0xe0,0,64]]) {
    assert.ok(bytes.includes(Buffer.from(msg)), String(msg));
  }
});

test('reject invalid automation and incomplete or misplaced slide data', () => {
  for (const controls of [
    { expression: [{ beat: 0, value: 1.1 }] }, { pan: [{ beat: 0, value: -2 }] },
    { pitchBend: [{ beat: 0, value: 13 }] }, { vibratoRate: [{ beat: -1, value: 5 }] },
    { volume: [{ beat: 0, value: 0 }, { beat: 0, value: 1 }] },
  ]) assert.equal(ScoreSchema.safeParse({ ...input, tracks: [{ ...track, controls }] }).success, false);
  for (const params of [{ targetPitch: undefined }, { targetPitch: 'Q7' }, { articulation: 'accent' }]) {
    const notes = [{ ...track.notes[0], ...params }];
    assert.equal(ScoreSchema.safeParse({ ...input, tracks: [{ ...track, notes }] }).success, false);
  }
});

test('repeated attacks and descending glissandi stay inside their original events', () => {
  const note = compileTimeline(ScoreSchema.parse(input)).tracks[0].notes[0];
  for (const articulation of ['tremolo', 'tremolo-picking', 'roll'] as const) {
    const notes = perform([{ ...note, articulation }]);
    assert.ok(notes.length >= 32);
    assert.ok(notes[1].velocity < notes[0].velocity);
    assert.ok(Math.abs(notes.at(-1)!.endSec - 4) < 1e-6);
  }
  assert.deepEqual(perform([{...note, articulation: 'glissando', targetMidi: 59}]).map(n=>n.midi), [62,61,60,59]);
  assert.equal(perform([{...note, articulation: 'harmonics'}])[0].midi, 74);
});

test('all procedural effects produce finite, distinct PCM with shaped beginnings and endings', () => {
  const energies = new Set<number>();
  for (const spec of INSTRUMENT_REGISTRY.filter(s => s.engine === 'cinematic')) {
    const samples = renderEffect(spec.id, 48, 1);
    assert.ok(samples.every(x => Number.isFinite(x) && Math.abs(x) <= 1));
    const energy = (a: Float32Array) => a.reduce((sum, x) => sum + x*x, 0);
    assert.ok(energy(samples) > 1, spec.id);
    energies.add(energy(samples));
    if (['riser','reverse-piano','reverse-cymbal'].includes(spec.id)) {
      assert.ok(energy(samples.slice(-4800)) > 4 * energy(samples.slice(0,4800)));
    }
  }
  assert.equal(energies.size, 13);
});

test('studio selects technique, nearest root, then velocity with exact drum keys', () => {
  const samples = ['erhu__62__45.wav','erhu__62__100.wav','erhu__62__80__vibrato.wav','triangle__80__77.wav']
    .map(name => ({...sampleLayer(name), buffer: {} as AudioBuffer}));
  const bank = { samples, label: 'Test' };
  assert.equal(selectSample(bank,'erhu',62,.3,'normal',false), samples[0]);
  assert.equal(selectSample(bank,'erhu',64,.9,'normal',false), samples[1]);
  assert.equal(selectSample(bank,'erhu',62,.9,'vibrato',false), samples[2]);
  assert.equal(selectSample(bank,'erhu',80,.3,'normal',false), undefined);
  assert.equal(selectSample(bank,'triangle',81,.7,'normal',true), undefined);
  assert.throws(() => sampleLayer('erhu__90__999.wav'));
});

test('CLI round-trips curves and limits bar edits to the requested interval', async t => {
  const root = await mkdtemp(join(tmpdir(),'band-zero-controls-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  function cli(args: string[], body?: unknown, fail = false) {
    const r = spawnSync(process.execPath, ['cli/band-zero.mjs', ...args, '--json'], {
      encoding: 'utf8', env: { ...process.env, BAND_ZERO_PROJECTS_DIR: root }, input: JSON.stringify(body),
    });
    assert.equal(r.status === 0, !fail, r.stderr || r.stdout);
    return JSON.parse(fail ? r.stderr : r.stdout);
  }
  cli(['project','create','song','--title','Test']);
  cli(['track','add','song','--instrument','erhu','--name','bow','--track-id','bow'], track);
  const patch = ['track','patch','song','--track','bow','--mode','replace-bars','--bars','1-1'];
  const inspect = () => cli(['score','inspect','song','--track','bow']);
  cli(patch, { notes: track.notes });
  assert.equal(inspect().controls.expression.length, 2);
  cli(patch, { notes: [], controls: { expression: [{beat: 5,value:.4}] } }, true);
  assert.equal(inspect().notes[0].targetPitch, 'A4');
  cli(patch, { notes: track.notes, controls: { expression: [{beat: 2,value:.5}] } });
  assert.deepEqual(inspect().controls.expression, [{beat:2,value:.5},{beat:4,value:1}]);
});
