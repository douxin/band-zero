import fs from 'node:fs/promises';
import path from 'node:path';
import { inspectCover } from './coverStore';
import {
  ProjectIdSchema,
  type ProjectSummary,
  type Score,
  type TimeSignature,
  normalizeScore,
  validateScoreDetailed,
} from '../src/shared/schema';
import { buildProjectSummary } from '../src/shared/timeline';

export function resolveProjectsDir(override?: string): string {
  const dir = override ?? process.env.BAND_ZERO_PROJECTS_DIR;
  return path.resolve(dir ?? path.join(process.cwd(), 'projects'));
}

export function getScoreFilePath(projectId: string, projectsDir?: string): string {
  const safeId = ProjectIdSchema.parse(projectId);
  return path.join(resolveProjectsDir(projectsDir), safeId, 'score.json');
}

export async function ensureProjectsDir(projectsDir?: string): Promise<string> {
  const dir = resolveProjectsDir(projectsDir);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function listProjects(projectsDir?: string, includeDynamics = false): Promise<ProjectSummary[]> {
  const dir = await ensureProjectsDir(projectsDir);
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const summaries: ProjectSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const parsedId = ProjectIdSchema.safeParse(entry.name);
    if (!parsedId.success) continue;

    const scorePath = path.join(dir, entry.name, 'score.json');
    try {
      const rawText = await fs.readFile(scorePath, 'utf-8');
      const rawJson = JSON.parse(rawText);
      const validation = validateScoreDetailed(rawJson);
      if (validation.valid && validation.score?.id === entry.name) {
        const summary = buildProjectSummary(validation.score, includeDynamics);
        if (includeDynamics) {
          const cover = await inspectCover(path.dirname(scorePath)).catch(() => null);
          summary.coverVersion = cover?.version;
        }
        summaries.push(summary);
      }
    } catch {
      // Skip malformed or incomplete directories gracefully
    }
  }

  summaries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return summaries;
}

export async function getProject(projectId: string, projectsDir?: string): Promise<Score | null> {
  const parsedId = ProjectIdSchema.safeParse(projectId);
  if (!parsedId.success) return null;

  const scorePath = getScoreFilePath(parsedId.data, projectsDir);
  try {
    const rawText = await fs.readFile(scorePath, 'utf-8');
    const rawJson = JSON.parse(rawText);
    const validation = validateScoreDetailed(rawJson);
    if (!validation.valid || !validation.score) {
      throw new Error(
        `Project "${projectId}" failed validation: ${validation.errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`
      );
    }
    if (validation.score.id !== parsedId.data) {
      throw new Error('Project ID in score.json must match its directory');
    }
    return validation.score;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export async function writeProjectAtomic(
  scoreInput: Score,
  projectsDir?: string,
  options?: { preserveUpdatedAt?: boolean; createOnly?: boolean }
): Promise<Score> {
  const validation = validateScoreDetailed(scoreInput);
  if (!validation.valid || !validation.score) {
    const detail = validation.errors.map((e) => `${e.path}: ${e.message}`).join('\n');
    throw new Error(`Invalid score data:\n${detail}`);
  }

  const nowIso = new Date().toISOString();
  const normalized = normalizeScore({
    ...validation.score,
    meta: {
      ...validation.score.meta,
      createdAt: validation.score.meta.createdAt ?? nowIso,
      updatedAt: options?.preserveUpdatedAt
        ? (validation.score.meta.updatedAt ?? nowIso)
        : nowIso,
    },
  });

  const dir = await ensureProjectsDir(projectsDir);
  const projectDir = path.join(dir, normalized.id);
  await fs.mkdir(projectDir, { recursive: true });

  const targetPath = path.join(projectDir, 'score.json');
  const tmpPath = path.join(
    projectDir,
    `.score.json.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`
  );

  const payload = JSON.stringify(normalized, null, 2) + '\n';
  try {
    await fs.writeFile(tmpPath, payload, 'utf-8');
    // An atomic create must never overwrite a concurrent create or an Agent's first save.
    if (options?.createOnly) await fs.link(tmpPath, targetPath);
    else await fs.rename(tmpPath, targetPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('Project already exists: ' + normalized.id);
    throw err;
  } finally {
    await fs.rm(tmpPath, { force: true });
  }

  return normalized;
}

export interface CreateProjectInput {
  id: string;
  title: string;
  subtitle?: string;
  composer?: string;
  genre?: string;
  description?: string;
  bpm?: number;
  timeSignature?: TimeSignature;
  keySignature?: string;
}

export async function createEmptyProject(
  input: CreateProjectInput,
  projectsDir?: string
): Promise<Score> {
  const safeId = ProjectIdSchema.parse(input.id);
  const existing = await getProject(safeId, projectsDir);
  if (existing) {
    throw new Error(`Project "${safeId}" already exists`);
  }

  const nowIso = new Date().toISOString();
  const score: Score = {
    schemaVersion: 2,
    id: safeId,
    meta: {
      title: input.title.trim(),
      ...(input.subtitle?.trim() ? { subtitle: input.subtitle.trim() } : {}),
      composer: input.composer?.trim() || 'Band Zero',
      ...(input.genre?.trim() ? { genre: input.genre.trim() } : {}),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    timing: {
      bpm: input.bpm ?? 112,
      timeSignature: input.timeSignature ?? { numerator: 4, denominator: 4 },
      keySignature: input.keySignature?.trim() || 'C major',
    },
    tracks: [],
  };

  return writeProjectAtomic(score, projectsDir, { preserveUpdatedAt: true, createOnly: true });
}

export interface UpdateProjectMetaInput {
  title?: string;
  subtitle?: string;
  composer?: string;
  genre?: string;
  description?: string;
  bpm?: number;
  keySignature?: string;
  timeSignature?: TimeSignature;
}

export async function updateProjectMeta(
  projectId: string,
  patch: UpdateProjectMetaInput,
  projectsDir?: string
): Promise<Score> {
  const existing = await getProject(projectId, projectsDir);
  if (!existing) {
    throw new Error(`Project "${projectId}" not found`);
  }

  const updated: Score = {
    ...existing,
    meta: {
      ...existing.meta,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.subtitle !== undefined ? { subtitle: patch.subtitle.trim() || undefined } : {}),
      ...(patch.composer !== undefined ? { composer: patch.composer.trim() || 'Band Zero' } : {}),
      ...(patch.genre !== undefined ? { genre: patch.genre.trim() || undefined } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() || undefined } : {}),
    },
    timing: {
      ...existing.timing,
      ...(patch.bpm !== undefined ? { bpm: patch.bpm } : {}),
      ...(patch.keySignature !== undefined ? { keySignature: patch.keySignature.trim() } : {}),
      ...(patch.timeSignature !== undefined ? { timeSignature: patch.timeSignature } : {}),
    },
  };

  return writeProjectAtomic(updated, projectsDir);
}

export async function duplicateProject(
  sourceId: string,
  targetId: string,
  newTitle?: string,
  projectsDir?: string
): Promise<Score> {
  const source = await getProject(sourceId, projectsDir);
  if (!source) {
    throw new Error(`Source project "${sourceId}" not found`);
  }
  const safeTargetId = ProjectIdSchema.parse(targetId);
  const existingTarget = await getProject(safeTargetId, projectsDir);
  if (existingTarget) {
    throw new Error(`Target project "${safeTargetId}" already exists`);
  }

  const nowIso = new Date().toISOString();
  const cloned: Score = {
    ...structuredClone(source),
    id: safeTargetId,
    meta: {
      ...source.meta,
      title: newTitle?.trim() || `${source.meta.title} (Copy)`,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  };

  return writeProjectAtomic(cloned, projectsDir, { preserveUpdatedAt: true, createOnly: true });
}

export async function deleteProject(projectId: string, projectsDir?: string): Promise<boolean> {
  const safeId = ProjectIdSchema.parse(projectId);
  const dir = resolveProjectsDir(projectsDir);
  const projectDir = path.join(dir, safeId);

  try {
    await fs.access(projectDir);
  } catch {
    return false;
  }

  await fs.rm(projectDir, { recursive: true, force: true });
  return true;
}

export function slugifyProjectId(title: string): string {
  const ascii = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  if (ascii && /^[a-z0-9]/.test(ascii)) {
    return ascii;
  }
  return `project-${Date.now().toString(36)}`;
}
