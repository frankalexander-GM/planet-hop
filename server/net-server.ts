

import { rooms, wsOpen, wsMessage, wsClose, startLoops, MEDALS, MAX_PLAYERS } from './rooms.ts';

declare const Bun: { serve: (cfg: any) => { port: number } };

const PORT = Number(process.env.PLANET_HOP_PORT || 8902);

startLoops();

const server = Bun.serve({
  port: PORT,
  fetch(req, srv) {
    if (new URL(req.url).pathname === '/health') {
      return Response.json({ ok: true, rooms: rooms.size });
    }
    if (srv.upgrade(req)) return undefined;
    return new Response('Planet Hop net server. Use a WebSocket client.', { status: 426 });
  },
  websocket: {
    open: wsOpen,
    message: wsMessage,
    close: wsClose,
  },
});

console.log(`[planet-hop] net server on ${PORT} · medals at ${MEDALS.join('m / ')}m · up to ${MAX_PLAYERS} players`);
void server;
