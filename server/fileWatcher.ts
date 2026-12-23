import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import { ProjectIdSchema } from '../src/shared/schema';
import { ensureProjectsDir } from './projectStore';

export interface ProjectSyncEvent {
  type: 'project:created' | 'project:updated' | 'project:deleted';
  projectId: string;
  timestamp: string;
}

type EventListener = (event: ProjectSyncEvent) => void;

export class ProjectFileWatcher {
  private watcher: FSWatcher | null = null;
  private listeners = new Set<EventListener>();
  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private projectsDir: string;

  constructor(projectsDir?: string) {
    this.projectsDir = projectsDir ?? path.join(process.cwd(), 'projects');
  }

  public async start(): Promise<void> {
    if (this.watcher) return;
    this.projectsDir = await ensureProjectsDir(this.projectsDir);

    this.watcher = chokidar.watch(this.projectsDir, {
      ignoreInitial: true,
      depth: 2,
      ignored: (filePath: string) => {
        const base = path.basename(filePath);
        return base.startsWith('.score.json.tmp') || base === '.DS_Store';
      },
      awaitWriteFinish: {
        stabilityThreshold: 120,
        pollInterval: 40,
      },
    });

    const handleFileEvent = (type: ProjectSyncEvent['type'], filePath: string) => {
      if (path.basename(filePath) !== 'score.json') return;
      const rel = path.relative(this.projectsDir, filePath);
      const parts = rel.split(path.sep);
      if (parts.length !== 2) return;
      const candidateId = parts[0];
      const parsed = ProjectIdSchema.safeParse(candidateId);
      if (!parsed.success) return;

      this.scheduleEmit({
        type,
        projectId: parsed.data,
        timestamp: new Date().toISOString(),
      });
    };

    this.watcher.on('add', (fp) => handleFileEvent('project:created', fp));
    this.watcher.on('change', (fp) => handleFileEvent('project:updated', fp));
    this.watcher.on('unlink', (fp) => handleFileEvent('project:deleted', fp));
    this.watcher.on('unlinkDir', (dirPath) => {
      const rel = path.relative(this.projectsDir, dirPath);
      if (!rel || rel.includes(path.sep)) return;
      const parsed = ProjectIdSchema.safeParse(rel);
      if (!parsed.success) return;
      this.scheduleEmit({
        type: 'project:deleted',
        projectId: parsed.data,
        timestamp: new Date().toISOString(),
      });
    });
  }

  public subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async close(): Promise<void> {
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }

  private scheduleEmit(event: ProjectSyncEvent): void {
    const existing = this.debounceTimers.get(event.projectId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.debounceTimers.delete(event.projectId);
      for (const listener of this.listeners) {
        try {
          listener(event);
        } catch {
          // ignore broken subscriber
        }
      }
    }, 90);

    this.debounceTimers.set(event.projectId, timer);
  }
}
