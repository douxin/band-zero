import * as sf2 from 'soundfont2';
import type { SoundFont2 } from 'soundfont2';
import { INSTRUMENT_IDS, type InstrumentId } from '../shared/instruments';
import { ArticulationSchema, type NoteEvent } from '../shared/schema';

export type BankMode = 'standard' | 'hq' | 'studio';
type Layer = { instrument: InstrumentId; key: number; velocity: number; technique: NoteEvent['articulation'] };
type Sample = Layer & { buffer: AudioBuffer };
export type Bank = { font?: SoundFont2; samples?: Sample[]; label: string };
const standard = { label: 'TimGM6mb + Band Zero' };
const cache = new Map<BankMode, Promise<Bank>>();

export function bankMode(): BankMode {
  if (typeof window === 'undefined' || !window.localStorage) return 'standard';
  const mode = window.localStorage.getItem('band-zero.bank');
  return mode === 'hq' || mode === 'studio' ? mode : 'standard';
}

export function sampleLayer(name: string): Layer {
  const m = /^([a-z0-9-]+)__(\d+)__(\d+)(?:__([a-z-]+))?\.wav$/i.exec(name);
  if (!m || !INSTRUMENT_IDS.some(id => id === m[1]) || +m[2] > 127 || +m[3] < 1 || +m[3] > 127 ||
      !ArticulationSchema.safeParse(m[4] ?? 'normal').success) {
    throw new Error('采样文件名应为 乐器ID__MIDI键号__力度[__技法].wav，收到 ' + name);
  }
  return { instrument: m[1] as InstrumentId, key: +m[2], velocity: +m[3],
    technique: ArticulationSchema.parse(m[4] ?? 'normal') };
}

export function selectSample(bank: Bank, id: InstrumentId, midi: number, velocity: number,
  technique: NoteEvent['articulation'], drum: boolean) {
  let best: Sample | undefined, distance = Infinity;
  for (const sample of bank.samples ?? []) {
    if (sample.instrument !== id || (drum && sample.key !== midi)) continue;
    if (sample.technique !== technique && sample.technique !== 'normal') continue;
    const diff = Math.abs(sample.key - midi);
    if (diff > 12) continue;
    const cost = (sample.technique === technique ? 0 : 10000) + diff * 128 + Math.abs(sample.velocity - velocity * 127);
    if (cost < distance) { best = sample; distance = cost; }
  }
  return best;
}

async function storeFiles(mode: BankMode, files?: File[]): Promise<File[]> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('band-zero-audio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('banks');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<File[]>((resolve, reject) => {
      const tx = db.transaction('banks', files ? 'readwrite' : 'readonly');
      const store = tx.objectStore('banks');
      const request = files ? store.put(files, mode) : store.get(mode);
      tx.oncomplete = () => resolve(files ?? request.result ?? []);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function decodeBank(mode: BankMode, files: File[]): Promise<Bank> {
  if (!files.length) throw new Error('请先导入本地音源');
  if (mode === 'hq') {
    if (files.length !== 1 || !/\.sf2$/i.test(files[0].name)) throw new Error('请选择一个 GM 格式的 SF2 文件');
    const parser = 'SoundFont2' in sf2 ? sf2 : (sf2 as { default: typeof sf2 }).default;
    const font = new parser.SoundFont2(new Uint8Array(await files[0].arrayBuffer()));
    if (!font.getKeyData(60, 0, 0)?.sample?.data.length) throw new Error('音源缺少 GM 钢琴预设');
    return { font, label: files[0].name };
  }
  const ctx = new OfflineAudioContext(1, 1, 44100);
  const samples: Sample[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const layer = sampleLayer(file.name);
    const id = JSON.stringify(layer);
    if (seen.has(id)) throw new Error('重复的采样层 ' + file.name);
    seen.add(id);
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    samples.push({ ...layer, buffer });
  }
  return { samples, label: new Set(samples.map(s => s.instrument)).size + ' 件乐器 · ' + files.length + ' 个采样' };
}

export async function chooseBank(mode: BankMode, files?: File[]) {
  if (files && mode !== 'standard') {
    const bank = await decodeBank(mode, files);
    await storeFiles(mode, files);
    cache.set(mode, Promise.resolve(bank));
  }
  const bank = await loadBank(mode);
  localStorage.setItem('band-zero.bank', mode);
  return bank.label;
}

export function loadBank(mode = bankMode()): Promise<Bank> {
  if (mode === 'standard') return Promise.resolve(standard);
  if (!cache.has(mode)) cache.set(mode, storeFiles(mode).then(files => decodeBank(mode, files))
    .catch(err => { cache.delete(mode); throw err; }));
  return cache.get(mode)!;
}
