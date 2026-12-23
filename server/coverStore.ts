import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const COVER_FILE = 'cover.jpg';
const PROMPT_FILE = 'cover-prompt.md';

// Only accept a project directory resolved from a validated project ID.
export async function inspectCover(dir: string) {
  try {
    const stat = await fs.lstat(path.join(dir, COVER_FILE), { bigint: true });
    if (!stat.isFile()) throw new Error('Expected a regular cover.jpg file');
    return {
      custom: true, file: COVER_FILE, bytes: Number(stat.size),
      version: stat.mtimeNs.toString(36) + '-' + stat.ino.toString(36),
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { custom: false };
    throw err;
  }
}

export async function readCover(dir: string) {
  if (!(await fs.lstat(dir).catch(() => null))?.isDirectory()) return null;
  if (!(await inspectCover(dir)).custom) return null;
  try {
    return await fs.readFile(path.join(dir, COVER_FILE));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export async function setCover(dir: string, file: string, promptFile?: string) {
  if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Expected a project directory');
  const source = path.resolve(file);
  const stat = await fs.stat(source);
  if (!stat.isFile() || !stat.size || stat.size > 32 * 1024 * 1024) {
    throw new Error('Expected a nonempty image of at most 32 MiB');
  }
  const prompt = promptFile ? (await fs.readFile(promptFile, 'utf8')).trim() : undefined;
  if (promptFile && !prompt) throw new Error('Empty cover prompt');

  // Decode a single local image. Force an image demuxer so an arbitrary file
  // cannot be interpreted as a playlist or cause network access.
  const codec = new Map([
    ['.jpg', 'mjpeg'], ['.jpeg', 'mjpeg'], ['.png', 'png'], ['.webp', 'webp'],
  ]).get(path.extname(source).toLowerCase());
  if (!codec) throw new Error('Use a PNG, JPEG or WebP image');

  const temp = path.join(dir, '.cover.tmp.' + randomUUID());
  const promptPath = path.join(dir, PROMPT_FILE);
  try {
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
      '-f', 'image2', '-pattern_type', 'none', '-c:v', codec, '-i', source,
      '-vf', 'scale=1536:768:force_original_aspect_ratio=increase,crop=1536:768,setsar=1',
      '-frames:v', '1', '-q:v', '2', '-map_metadata', '-1',
      '-c:v', 'mjpeg', '-pix_fmt', 'yuvj420p', '-f', 'image2', '-update', '1', temp,
    ], { timeout: 30000 }).catch(err => {
      if (err.code === 'ENOENT') throw new Error('cover set requires FFmpeg on PATH');
      throw new Error('Cannot decode cover image: ' + (err.stderr || err.message));
    });
    if (!(await fs.stat(temp)).size) throw new Error('No image was decoded');
    if (prompt) await fs.writeFile(temp + '.md', prompt + '\n', { flag: 'wx' });
    await fs.rename(temp, path.join(dir, COVER_FILE));
    if (prompt) await fs.rename(temp + '.md', promptPath);
    else await fs.rm(promptPath, { force: true });
  } finally {
    await fs.rm(temp, { force: true });
    await fs.rm(temp + '.md', { force: true });
  }
}

export async function removeCover(dir: string) {
  if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Expected a project directory');
  await fs.rm(path.join(dir, COVER_FILE), { force: true });
  await fs.rm(path.join(dir, PROMPT_FILE), { force: true });
}
