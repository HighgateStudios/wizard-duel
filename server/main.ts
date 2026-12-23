// The shared server: hands out the finished game and runs the matches, all on one port. `./wd share` puts it online.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { Rooms } from './rooms';

const [root, port, linkFile] = [process.env.WD_ROOT ?? 'dist', Number(process.env.WD_PORT ?? 4173), process.env.WD_LINK_FILE ?? ''];
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', glb: 'model/gltf-binary', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', wasm: 'application/wasm' };

// Everything is read and compressed once. Only these files can ever be requested, so no path can lead anywhere else.
interface File { body: Buffer; zip: Buffer | null; tag: string; type: string; fixed: boolean }
const files = new Map<string, File>();
await Promise.all((await readdir(root, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map(async (f) => {
  const path = join(f.parentPath, f.name), body = await readFile(path), zip = /\.(png|webp)$/.test(f.name) ? null : await promisify(gzip)(body, { level: 9 });
  files.set('/' + relative(root, path), {
    body, zip: zip && zip.length < body.length * 0.95 ? zip : null, tag: `"${createHash('sha1').update(body).digest('base64url')}"`,
    type: TYPES[f.name.split('.').at(-1)!] ?? 'application/octet-stream', fixed: /-[\w-]{8}\.(js|css)$/.test(f.name), // the name changes with the content
  });
}));

const http = createServer((q, r) => {
  const path = (q.url ?? '/').split('?')[0], f = files.get(path === '/' ? '/index.html' : path);
  if (!f || (q.method !== 'GET' && q.method !== 'HEAD')) { r.writeHead(f ? 405 : 404, { 'content-type': 'text/plain' }).end(f ? 'Method not allowed' : 'Not found'); return; }
  const head: Record<string, string | number> = { 'content-type': f.type, etag: f.tag, vary: 'accept-encoding', 'cache-control': f.fixed ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  if (q.headers['if-none-match']?.replace(/^W\//, '') === f.tag) { r.writeHead(304, head).end(); return; }
  const zip = f.zip && /\bgzip\b/.test(String(q.headers['accept-encoding'])) ? f.zip : null, body = zip ?? f.body;
  if (zip) head['content-encoding'] = 'gzip';
  head['content-length'] = body.length;
  r.writeHead(200, head).end(q.method === 'HEAD' ? undefined : body);
});

const rooms = await Rooms.open({
  read: async (path) => { const b = files.get(path)!.body; return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; },
  link: () => { try { return readFileSync(linkFile, 'utf8').trim() || null; } catch { return null; } },
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
http.on('upgrade', (q, socket, head) => {
  if (q.url?.split('?')[0] !== '/match') { socket.destroy(); return; }
  wss.handleUpgrade(q, socket, head, (ws) => rooms.accept(ws));
});
http.listen(port, '0.0.0.0', () => console.log(`Wizard Duel server on port ${port}: ${files.size} files`));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { rooms.close(); http.close(); setTimeout(() => process.exit(0), 200); });
