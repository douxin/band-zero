import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProjectFileWatcher, type ProjectSyncEvent } from '../server/fileWatcher';
import { listProjects } from '../server/projectStore';
import { ProjectsPage } from '../src/pages/ProjectsPage';
import { InstrumentCatalog } from '../src/components/projects/InstrumentCatalog';
import { ScoreViewer } from '../src/components/score/ScoreViewer';
import { INSTRUMENT_REGISTRY } from '../src/shared/instruments';
import { ScoreSchema, type ProjectSummary } from '../src/shared/schema';
import { buildProjectSummary, compileTimeline } from '../src/shared/timeline';

function renderLibrary(projects: ProjectSummary[], loadError = '') {
  return renderToStaticMarkup(createElement(ProjectsPage, {
    projects, loadError, loading: false, syncStatus: 'connected',
    onOpenProject() {}, onRetry() {},
    async onRenameProject() {}, async onDuplicateProject() {}, async onDeleteProject() {},
  }));
}

test('an empty library offers a prompt, while a failed load offers a retry', () => {
  const empty = renderLibrary([]);
  for (const text of ['pi', 'Codex', 'AGENTS.md', '复制指令', '科幻电影', '太空', '心跳', '乐器库']) {
    assert.ok(empty.includes(text), text);
  }
  assert.doesNotMatch(empty, /新建项目|排序方式|清空搜索|type="search"/);
  const error = renderLibrary([], '无法加载作品库');
  assert.match(error, /重新加载/);
  assert.doesNotMatch(error, /复制指令/);
});

test('the instrument catalog lists every registered sound exactly once, including drum kits', () => {
  const html = renderToStaticMarkup(createElement(InstrumentCatalog, { syncStatus: 'connected' }));
  const ids = Array.from(html.matchAll(/src="\/instruments\/([\w-]+)\.png"/g), match => match[1]);
  assert.deepEqual(ids.sort(), INSTRUMENT_REGISTRY.map(spec => spec.id).sort());
  for (const spec of INSTRUMENT_REGISTRY) {
    assert.ok(html.includes(spec.zhName) && html.includes(spec.name) && html.includes(spec.rangeLabel), spec.id);
  }
  assert.equal(html.match(/class="sample-button"/g)?.length, INSTRUMENT_REGISTRY.length);
  assert.match(html, /href="\/instruments" aria-current="page"/);
});

test('each catalog entry has a 128px RGBA PNG matching its instrument ID', async () => {
  const html = renderToStaticMarkup(createElement(InstrumentCatalog, { syncStatus: 'connected' }));
  for (const { id } of INSTRUMENT_REGISTRY) {
    const path = `/instruments/${id}.png`;
    assert.ok(html.includes(`src="${path}"`), id);
    const png = await readFile(new URL('../public' + path, import.meta.url));
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', id);
    assert.equal(png.readUInt32BE(16), 128, id);
    assert.equal(png.readUInt32BE(20), 128, id);
    assert.equal(png[25], 6, `${id} must be truecolor with alpha`);
  }
});

test('project previews use up to six catalog icons and score lanes show one per track', () => {
  const instruments = ['grand-piano', 'violin', 'cello', 'gong', 'guzheng', 'flute', 'harp', 'violin'];
  const score = ScoreSchema.parse({
    id: 'icons', meta: { title: 'Ensemble' }, timing: { bpm: 90 },
    tracks: instruments.map((instrument, i) => ({ id: 'part-' + i, name: 'Part ' + i, instrument, notes: [] })),
  });
  const icons = (html: string) => Array.from(html.matchAll(/src="\/instruments\/([\w-]+)\.png"/g), m => m[1]);
  const library = renderLibrary([buildProjectSummary(score)]);
  assert.deepEqual(icons(library), instruments.slice(0, 6));
  assert.match(library, /另有 1 种乐器/);
  const lanes = renderToStaticMarkup(createElement(ScoreViewer, {
    monitor: new Map(), silent: new Set<string>(), onMonitor() {}, onResetMonitor() {},
    score, timeline: compileTimeline(score), currentTimeSec: 0, isPlaying: false,
    pxPerBeat: 32, autoFollow: true, onManualScroll() {}, onSeekSec() {},
  }));
  assert.deepEqual(icons(lanes), instruments);
  assert.equal(lanes.match(/aria-label="静音 · Part /g)?.length, instruments.length);
  assert.equal(lanes.match(/aria-label="独奏 · Part /g)?.length, instruments.length);
  assert.match(library, /class="collection featured"/);
  assert.match(renderLibrary([buildProjectSummary(score), buildProjectSummary({ ...score, id: 'more' })]),
    /class="collection"/);
});

test('saving the first score via CLI notifies the library and reveals its browsing controls', async t => {
  const root = await mkdtemp(join(tmpdir(), 'band-zero-library-'));
  const watcher = new ProjectFileWatcher(root);
  t.after(async () => {
    await watcher.close();
    await rm(root, { recursive: true, force: true });
  });
  await watcher.start();
  assert.deepEqual(await listProjects(root), []);
  const created = new Promise<ProjectSyncEvent>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Missing score creation event')), 5000);
    const unsubscribe = watcher.subscribe(event => {
      clearTimeout(timer);
      unsubscribe();
      resolve(event);
    });
  });
  execFileSync(process.execPath, ['cli/band-zero.mjs', 'score', 'apply', 'first', '--json'], {
    env: { ...process.env, BAND_ZERO_PROJECTS_DIR: root },
    input: JSON.stringify({
      schemaVersion: 2, id: 'first', meta: { title: 'First score' }, timing: { bpm: 80 },
      tracks: [{ id: 'piano', instrument: 'grand-piano', name: 'Piano',
        notes: [{ startBeat: 0, durationBeats: 1, pitch: 'C4', velocity: .7 }] }],
    }),
  });
  const event = await created;
  assert.equal(event.type, 'project:created');
  assert.equal(event.projectId, 'first');
  const html = renderLibrary(await listProjects(root));
  assert.match(html, /First score/);
  assert.match(html, /创作指南/);
  assert.match(html, /乐器库/);
  assert.match(html, /排序方式/);
  assert.doesNotMatch(html, /新建项目|创作第一首作品/);
});
