import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createBandApiHandler } from '../server/apiMiddleware';
import { ProjectFileWatcher, type ProjectSyncEvent } from '../server/fileWatcher';
import { listProjects } from '../server/projectStore';
import { removeCover, setCover } from '../server/coverStore';
import type { IncomingMessage, ServerResponse } from 'node:http';

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const needsFFmpeg = { skip: ffmpeg ? false : 'FFmpeg is required to import cover art' };

function cli(root: string, args: string[], success = true) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'cli/band.ts', ...args, '--json'], {
    env: { ...process.env, BAND_PROJECTS_DIR: root }, encoding: 'utf8',
  });
  assert.equal(result.status === 0, success, result.stderr || result.stdout);
  return JSON.parse(success ? result.stdout : result.stderr);
}

async function fixture(t: import('node:test').TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'agent-band-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  cli(root, ['project', 'create', 'song', '--title', '临时测试']);
  return { root, dir: join(root, 'song') };
}

test('creating and revising a song creates no art and preserves an existing cover', async t => {
  const { root, dir } = await fixture(t);
  cli(root, ['score', 'update-meta', 'song', '--bpm', '96']);
  assert.deepEqual(await readdir(dir), ['score.json']);
  assert.equal(cli(root, ['cover', 'inspect', 'song']).custom, false);
  await writeFile(join(dir, 'cover.jpg'), 'untouched');
  await writeFile(join(dir, 'cover-prompt.md'), 'unchanged');
  cli(root, ['score', 'apply', 'song', '--file', join(dir, 'score.json')]);
  assert.equal(await readFile(join(dir, 'cover.jpg'), 'utf8'), 'untouched');
  assert.equal(await readFile(join(dir, 'cover-prompt.md'), 'utf8'), 'unchanged');
});

test('explicit cover import, failed import, replacement and removal never touch the score', needsFFmpeg, async t => {
  const { root, dir } = await fixture(t);
  const score = await readFile(join(dir, 'score.json'));
  const input = join(root, 'prompt.md');
  const prompt = join(dir, 'cover-prompt.md');
  const image = join(dir, 'cover.jpg');
  const cmd = ['cover', 'set', 'song', '--file'];
  await writeFile(input, 'test art');
  const first = cli(root, [...cmd, 'public/covers/collection.jpg', '--prompt-file', input]);
  const bytes = await readFile(image);
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  assert.equal((await listProjects(root, true))[0].coverVersion, first.version);
  await writeFile(join(root, 'bad.png'), 'invalid');
  cli(root, [...cmd, join(root, 'bad.png')], false);
  assert.deepEqual(await readFile(image), bytes);
  assert.equal((await readFile(prompt, 'utf8')).trim(), 'test art');
  const next = cli(root, [...cmd, 'public/covers/studio.jpg']);
  assert.notEqual(first.version, next.version);
  assert.notDeepEqual(await readFile(image), bytes);
  assert.deepEqual((await readdir(dir)).sort(), ['cover.jpg', 'score.json']);

  const api = createBandApiHandler(root);
  t.after(() => api.close());
  function getCover() {
    return new Promise<{status: number; data: Buffer}>((resolve, reject) => {
      const req = { method: 'GET', url: '/api/projects/song/cover?v=1' } as IncomingMessage;
      const res = {
        statusCode: 200, setHeader() {},
        end(data: Buffer) { resolve({ status: res.statusCode, data }); },
      } as unknown as ServerResponse;
      api.middleware(req, res, reject);
    });
  }
  assert.deepEqual((await getCover()).data, await readFile(image));
  assert.equal(cli(root, ['cover', 'remove', 'song']).custom, false);
  assert.equal((await getCover()).status, 404);
  assert.deepEqual(await readdir(dir), ['score.json']);
  assert.deepEqual(await readFile(join(dir, 'score.json')), score);
});

test('cover updates and removal publish independent events, never song deletion', needsFFmpeg, async t => {
  const { root, dir } = await fixture(t);
  const watcher = new ProjectFileWatcher(root);
  t.after(() => watcher.close());
  const events: ProjectSyncEvent[] = [];
  watcher.subscribe(e => events.push(e));
  await watcher.start();
  for (const file of ['collection', 'studio', null]) {
    const event = new Promise<ProjectSyncEvent>((resolve, reject) => {
      const timer = setTimeout(() => { unsubscribe(); reject(new Error('Missing cover event')); }, 5000);
      const unsubscribe = watcher.subscribe(e => { clearTimeout(timer); unsubscribe(); resolve(e); });
    });
    if (file) await setCover(dir, 'public/covers/' + file + '.jpg');
    else await removeCover(dir);
    assert.equal((await event).type, 'cover:updated');
  }
  assert.ok(events.every(e => e.type === 'cover:updated' && e.projectId === 'song'));
});

test('an invalid bars patch cannot erase notes or write outside the selected range', async t => {
  const { root, dir } = await fixture(t);
  const note = { pitch: 'C4', startBeat: 4, durationBeats: 1, velocity: .8 };
  const file = join(root, 'notes.json');
  await writeFile(file, JSON.stringify([note]));
  cli(root, ['track', 'add', 'song', '--instrument', 'grand-piano', '--name', 'Piano', '--track-id', 'piano', '--file', file]);
  const before = await readFile(join(dir, 'score.json'));
  for (const input of [{ prefix: [] }, [{ ...note, startBeat: 0 }]]) {
    await writeFile(file, JSON.stringify(input));
    cli(root, ['track', 'patch', 'song', '--track', 'piano', '--mode', 'replace-bars', '--bars', '2', '--file', file], false);
    assert.deepEqual(await readFile(join(dir, 'score.json')), before);
  }
});
