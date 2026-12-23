import path from 'node:path';
import { once } from 'node:events';
import { COVER_FILE } from './coverStore';
import chokidar, { type FSWatcher } from 'chokidar';
import { ProjectIdSchema } from '../src/shared/schema';
import { ensureProjectsDir, resolveProjectsDir } from './projectStore';

export interface ProjectSyncEvent {
  type: 'project:created' | 'project:updated' | 'project:deleted' | 'cover:updated';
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
    this.projectsDir = resolveProjectsDir(projectsDir);
  }

  public async start(): Promise<void> {
    if (this.watcher) return;
    this.projectsDir = await ensureProjectsDir(this.projectsDir);

    try {
      await this.watch(false);
    } catch (err) {
      await this.close();
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'EMFILE' && code !== 'ENOSPC') throw err;
      await this.watch(true);
    }
  }

  private async watch(usePolling: boolean, previous?: ReturnType<FSWatcher['getWatched']>): Promise<void> {
    this.watcher = chokidar.watch(this.projectsDir, {
      usePolling,
      interval: 150,
      ignoreInitial: !previous,
      depth: 2,
      ignored: (filePath: string) => {
        const base = path.basename(filePath);
        return base.startsWith('.score.json.tmp') || base.startsWith('.cover.tmp.') || base === '.DS_Store';
      },
      awaitWriteFinish: {
        stabilityThreshold: 120,
        pollInterval: 40,
      },
    });

    const handleFileEvent = (type: ProjectSyncEvent['type'], filePath: string) => {
      const filename = path.basename(filePath);
      if (filename === COVER_FILE) type = 'cover:updated';
      else if (filename !== 'score.json') return;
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

    this.watcher.on('add', (fp) => {
      // On failover, include scores saved during the switch, but skip existing files.
      if (previous?.[path.dirname(fp)]?.includes(path.basename(fp))) return;
      handleFileEvent('project:created', fp);
    });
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
    const watcher = this.watcher;
    const ready = once(watcher, 'ready');
    let started = false;
    watcher.on('error', error => {
      const code = (error as NodeJS.ErrnoException).code;
      if (usePolling || (code !== 'EMFILE' && code !== 'ENOSPC')) {
        console.error('Project watcher:', error);
        return;
      }
      // Native handles can fail after ready, even before the first score is saved.
      // Startup failures are handled by start(). Switch only once per watcher.
      if (!started || this.watcher !== watcher || watcher.closed) return;
      const snapshot = watcher.getWatched();
      void watcher.close().catch(err => console.error('Closing project watcher:', err));
      void this.watch(true, snapshot).catch(err => console.error('Project polling unavailable:', err));
    });
    await ready;
    previous = undefined;
    started = true;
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
    const key = (event.type === 'cover:updated' ? 'cover:' : 'score:') + event.projectId;
    const existing = this.debounceTimers.get(key);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.debounceTimers.delete(key);
      for (const listener of this.listeners) {
        try {
          listener(event);
        } catch {
          // ignore broken subscriber
        }
      }
    }, 90);

    this.debounceTimers.set(key, timer);
  }
}
