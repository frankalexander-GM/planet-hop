

import { rooms, wsOpen, wsMessage, wsClose, startLoops } from './rooms.ts';

declare const Bun: { serve: (cfg: any) => { port: number }; file: (path: string) => any };

const PORT = Number(process.env.PORT || 8901);

startLoops();

function filePathFromUrl(u: URL): string {
  let p = u.pathname;
  try { p = decodeURIComponent(p); } catch {   }
  if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
  return p;
}

async function servePublic(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname;
  const file = path === '/' ? '/index.html' : path;

  const safe = file.replace(/\/+/g, '/').replace(/\.\./g, '');
  const target = new URL('../public' + safe, import.meta.url);
  const f = Bun.file(filePathFromUrl(target as URL));
  if (await f.exists()) {
    return new Response(f, {
      headers: {
        'Content-Type': f.type || 'application/octet-stream',

        'Cache-Control': 'no-store',
      },
    });
  }
  return new Response('Not found', { status: 404 });
}

const server = Bun.serve({
  port: PORT,
  hostname: '0.0.0.0',
  fetch(req, srv) {
    if (new URL(req.url).pathname === '/health') {
      return Response.json({ ok: true, rooms: rooms.size });
    }

    if (srv.upgrade(req)) return undefined;
    return servePublic(req);
  },
  websocket: {
    open: wsOpen,
    message: wsMessage,
    close: wsClose,
  },
});

console.log(`[planet-hop] web on ${PORT} · game + relay · health at /health`);
void server;
