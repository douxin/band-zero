import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createBandApiHandler } from './server/apiMiddleware';

function bandApiPlugin(): Plugin {
  let closeHandler: (() => Promise<void>) | null = null;

  return {
    name: 'agent-band-api',
    configureServer(server) {
      const api = createBandApiHandler();
      closeHandler = api.close;
      server.middlewares.use(api.middleware);
      server.httpServer?.once('close', () => {
        void closeHandler?.();
      });
    },
    configurePreviewServer(server) {
      const api = createBandApiHandler();
      closeHandler = api.close;
      server.middlewares.use(api.middleware);
      server.httpServer?.once('close', () => {
        void closeHandler?.();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), bandApiPlugin()],
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  build: {
    target: 'es2022',
  },
});
