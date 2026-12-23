// Runs matches inside the Vite dev server, so that http://<this machine>:5173 has two-player games too.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Plugin } from 'vite';
import { WebSocketServer } from 'ws';

export function matches(): Plugin {
  return {
    name: 'wizard-duel-matches',
    apply: 'serve',
    configureServer(server) {
      type Rooms = import('./rooms').Rooms;
      let rooms: Promise<Rooms> | null = null;
      const open = async () => {
        const { Rooms } = (await server.ssrLoadModule('/server/rooms.ts')) as typeof import('./rooms');
        return Rooms.open({
          matches: 2,
          read: async (path) => { const b = await readFile('public' + path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; },
          moved: () => (existsSync('dist-server/link.txt') ? 4173 : null), // written by ./wd share
        });
      };
      const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
      server.httpServer?.on('upgrade', (q, socket, head) => {
        if (q.url?.split('?')[0] !== '/match') return; // Vite's own
        wss.handleUpgrade(q, socket, head, (ws) => {
          ws.pause(); // the first visitor waits for the village to be built
          rooms ??= open();
          rooms.then((r) => { r.accept(ws); ws.resume(); }, (e) => { rooms = null; server.config.logger.error(String(e?.stack ?? e)); ws.terminate(); });
        });
      });
      // Changed rules: end the running matches. The next one starts with the new code.
      server.watcher.on('change', (f) => { if (/\/(src\/(sim|net|world)|server|public\/assets)\//.test(f) && rooms) { void rooms.then((r) => r.close(), () => {}); rooms = null; } });
    },
  };
}
