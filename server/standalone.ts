import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createBandZeroApiHandler } from './apiMiddleware';

const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '127.0.0.1';
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.sf2': 'application/octet-stream',
  '.sf3': 'application/octet-stream',
  '.wav': 'audio/wav',
  '.mid': 'audio/midi',
};

async function startServer() {
  const api = createBandZeroApiHandler();

  const server = http.createServer((req, res) => {
    api.middleware(req, res, () => {
      void (async () => {
        const reqPath = new URL(req.url ?? '/', `http://${HOST}`).pathname;
        let filePath = path.join(DIST_DIR, reqPath === '/' ? 'index.html' : reqPath);

        if (!filePath.startsWith(DIST_DIR)) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }

        try {
          const stat = await fs.stat(filePath);
          if (stat.isDirectory()) {
            filePath = path.join(filePath, 'index.html');
          }
          const content = await fs.readFile(filePath);
          const ext = path.extname(filePath).toLowerCase();
          res.statusCode = 200;
          res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
          res.end(content);
        } catch {
          // SPA fallback to index.html
          try {
            const indexHtml = await fs.readFile(path.join(DIST_DIR, 'index.html'));
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(indexHtml);
          } catch {
            res.statusCode = 404;
            res.end('Build output not found. Run `npm run build` first.');
          }
        }
      })();
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(`Band Zero running at http://${HOST}:${PORT}`);
  });

  const shutdown = async () => {
    await api.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void startServer();
