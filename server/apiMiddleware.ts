import path from 'node:path';
import { readCover } from './coverStore';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { DRUM_REGISTRY, INSTRUMENT_REGISTRY } from '../src/shared/instruments';
import { TimeSignatureSchema } from '../src/shared/schema';
import { buildProjectSummary } from '../src/shared/timeline';
import { ProjectFileWatcher } from './fileWatcher';
import {
  createEmptyProject,
  deleteProject,
  duplicateProject,
  getProject,
  getScoreFilePath,
  listProjects,
  slugifyProjectId,
  updateProjectMeta,
} from './projectStore';

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

export function createBandZeroApiHandler(projectsDir?: string): {
  middleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  close: () => Promise<void>;
} {
  const watcher = new ProjectFileWatcher(projectsDir);
  const watching = watcher.start().then(() => true, err => {
    console.error('Project sync unavailable:', err);
    return false;
  });

  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const urlStr = req.url ?? '/';
    if (!urlStr.startsWith('/api/')) {
      next();
      return;
    }

    const url = new URL(urlStr, 'http://127.0.0.1');
    const pathname = url.pathname;
    const method = (req.method ?? 'GET').toUpperCase();

    void (async () => {
      try {
        // GET /api/instruments
        if (method === 'GET' && pathname === '/api/instruments') {
          sendJson(res, 200, {
            instruments: INSTRUMENT_REGISTRY,
            drums: DRUM_REGISTRY,
          });
          return;
        }

        // GET /api/events (SSE)
        if (method === 'GET' && pathname === '/api/events') {
          if (!await watching) {
            sendJson(res, 503, { error: 'Project sync unavailable' });
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('X-Accel-Buffering', 'no');
          res.write(`event: connected\ndata: ${JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() })}\n\n`);

          const unsubscribe = watcher.subscribe((ev) => {
            res.write(`event: project\ndata: ${JSON.stringify(ev)}\n\n`);
          });

          const heartbeat = setInterval(() => {
            res.write(': heartbeat\n\n');
          }, 25000);

          req.on('close', () => {
            clearInterval(heartbeat);
            unsubscribe();
          });
          return;
        }

        // GET /api/projects
        if (method === 'GET' && pathname === '/api/projects') {
          const projects = await listProjects(projectsDir, true);
          sendJson(res, 200, { projects });
          return;
        }

        // POST /api/projects
        if (method === 'POST' && pathname === '/api/projects') {
          const body = await readJsonBody(req);
          const title = typeof body.title === 'string' ? body.title.trim() : '';
          if (!title) {
            sendJson(res, 400, { error: 'title is required' });
            return;
          }
          const rawId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : slugifyProjectId(title);
          const project = await createEmptyProject(
            {
              id: rawId,
              title,
              subtitle: typeof body.subtitle === 'string' ? body.subtitle : undefined,
              composer: typeof body.composer === 'string' ? body.composer : undefined,
              genre: typeof body.genre === 'string' ? body.genre : undefined,
              description: typeof body.description === 'string' ? body.description : undefined,
              bpm: typeof body.bpm === 'number' ? body.bpm : undefined,
              keySignature: typeof body.keySignature === 'string' ? body.keySignature : undefined,
              timeSignature:
                body.timeSignature && typeof body.timeSignature === 'object'
                  ? TimeSignatureSchema.parse(body.timeSignature)
                  : undefined,
            },
            projectsDir
          );
          sendJson(res, 201, { project, summary: buildProjectSummary(project) });
          return;
        }

        const coverMatch = /^\/api\/projects\/([^/]+)\/cover$/.exec(pathname);
        if (method === 'GET' && coverMatch) {
          const scorePath = getScoreFilePath(decodeURIComponent(coverMatch[1]), projectsDir);
          const bytes = await readCover(path.dirname(scorePath));
          if (!bytes) {
            sendJson(res, 404, { error: 'Custom cover not found' });
            return;
          }
          res.setHeader('Content-Type', 'image/jpeg');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.end(bytes);
          return;
        }

        // /api/projects/:id/duplicate
        const dupMatch = /^\/api\/projects\/([^/]+)\/duplicate$/.exec(pathname);
        if (method === 'POST' && dupMatch) {
          const sourceId = decodeURIComponent(dupMatch[1]);
          const body = await readJsonBody(req);
          const existingList = await listProjects(projectsDir);
          const existingIds = new Set(existingList.map((p) => p.id));

          let targetId =
            typeof body.id === 'string' && body.id.trim()
              ? body.id.trim()
              : `${sourceId}-copy`;
          let suffix = 2;
          while (existingIds.has(targetId)) {
            targetId = `${sourceId}-copy-${suffix++}`;
          }

          const newTitle = typeof body.title === 'string' ? body.title : undefined;
          const project = await duplicateProject(sourceId, targetId, newTitle, projectsDir);
          sendJson(res, 201, { project, summary: buildProjectSummary(project) });
          return;
        }

        // /api/projects/:id
        const itemMatch = /^\/api\/projects\/([^/]+)$/.exec(pathname);
        if (itemMatch) {
          const projectId = decodeURIComponent(itemMatch[1]);

          if (method === 'GET') {
            const project = await getProject(projectId, projectsDir);
            if (!project) {
              sendJson(res, 404, { error: `Project "${projectId}" not found` });
              return;
            }
            sendJson(res, 200, { project, summary: buildProjectSummary(project) });
            return;
          }

          if (method === 'PATCH') {
            const body = await readJsonBody(req);
            const project = await updateProjectMeta(
              projectId,
              {
                title: typeof body.title === 'string' ? body.title : undefined,
                subtitle: typeof body.subtitle === 'string' ? body.subtitle : undefined,
                composer: typeof body.composer === 'string' ? body.composer : undefined,
                genre: typeof body.genre === 'string' ? body.genre : undefined,
                description: typeof body.description === 'string' ? body.description : undefined,
                bpm: typeof body.bpm === 'number' ? body.bpm : undefined,
                keySignature: typeof body.keySignature === 'string' ? body.keySignature : undefined,
              },
              projectsDir
            );
            sendJson(res, 200, { project, summary: buildProjectSummary(project) });
            return;
          }

          if (method === 'DELETE') {
            const deleted = await deleteProject(projectId, projectsDir);
            if (!deleted) {
              sendJson(res, 404, { error: `Project "${projectId}" not found` });
              return;
            }
            sendJson(res, 200, { deleted: true, id: projectId });
            return;
          }
        }

        sendJson(res, 404, { error: `Unknown API route: ${method} ${pathname}` });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Internal server error';
        const status = message.includes('already exists')
          ? 409
          : message.includes('not found')
            ? 404
            : 400;
        sendJson(res, status, { error: message });
      }
    })();
  };

  return {
    middleware,
    close: async () => { await watching; await watcher.close(); },
  };
}
