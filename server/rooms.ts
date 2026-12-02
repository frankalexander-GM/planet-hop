

export const MAX_PLAYERS = 5;
export const POS_PER_SECOND = 10;
export const ROUND_DURATION_MS = 5 * 60 * 1000;

export const MEDALS = [40, 80, 120];
export const MEDAL_NAMES = ['🥇 Gold', '🥈 Silver', '🥉 Bronze'];

export const DOODLE_COLORS = [
  '#8B5CF6', '#EC4899', '#22C55E', '#F59E0B',
  '#06B6D4', '#EF4444', '#A3E635', '#F97316',
  '#14B8A6', '#E879F9',
];
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) code += CODE_ALPHABET[(Math.random() * CODE_ALPHABET.length) | 0];
  return code;
}

export function cleanName(raw: unknown): string {
  const name = String(raw ?? 'Player').trim().slice(0, 14);
  return name || 'Player';
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export interface Player {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  w: number;
  alt: number;
  planet: number | null;
  angle: number;
  air: boolean;
  score: number;
  dead: boolean;
}

export interface Room {
  code: string;
  seed: number;
  players: Map<string, Player>;
  sockets: Map<string, any>;

  stars: Map<number, string>;

  medals: Map<number, string>;

  flips: Map<number, { n: number; rot: number; speed: number }>;

  creatorId: string | null;
  over: boolean;
  started: boolean;
  createdAt: number;
  endsAt: number | null;
}

export const rooms = new Map<string, Room>();
let nextId = 1;

export function broadcast(room: Room, message: object) {
  const text = JSON.stringify(message);
  for (const ws of room.sockets.values()) {
    try { ws.send(text); } catch {   }
  }
}

function podium(room: Room) {
  return [...room.medals.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([place, name]) => {
      const p = [...room.players.values()].find((x) => x.name === name);
      return {
        place: place + 1,
        medal: MEDAL_NAMES[place],
        id: p?.id ?? '',
        name,
        score: p?.score ?? 0,
        alt: Math.round(p?.alt ?? 0),
      };
    });
}

export function scoreBoard(room: Room) {
  return [...room.players.values()]
    .sort((a, b) => b.score - a.score || b.alt - a.alt || a.name.localeCompare(b.name))
    .map((p, index) => ({ place: index + 1, id: p.id, name: p.name, score: p.score, alt: Math.round(p.alt) }));
}

export function finishTimedRound(room: Room, now = Date.now()) {
  if (room.over || !room.started || room.endsAt === null || now < room.endsAt) return false;
  room.over = true;
  broadcast(room, { t: 'over', reason: 'time', podium: scoreBoard(room) });
  announcePlayers(room);
  return true;
}

export function announcePlayers(room: Room) {
  const list = [...room.players.values()].map((p) => ({
    id: p.id, name: p.name, color: p.color,
    score: p.score, alt: Math.round(p.alt), dead: p.dead,
  }));
  broadcast(room, { t: 'players', players: list, medals: podium(room) });
}

function pickColor(room: Room): string {
  const used = new Set([...room.players.values()].map((p) => p.color));
  for (const c of DOODLE_COLORS) if (!used.has(c)) return c;
  return DOODLE_COLORS[(Math.random() * DOODLE_COLORS.length) | 0];
}

function checkMedals(room: Room, player: Player) {
  for (let place = 0; place < MEDALS.length; place++) {
    if (room.medals.has(place)) continue;
    if (player.alt < MEDALS[place]) continue;
    room.medals.set(place, player.name);
    broadcast(room, { t: 'medal', place, id: player.id, name: player.name });
    announcePlayers(room);
    return;
  }
}

function joinRoom(room: Room, ws: any, ctx: any, name: string) {
  if (ctx.room && ctx.room !== room) {
    ctx.room.sockets.delete(ctx.id);
    ctx.room.players.delete(ctx.id);
    broadcast(ctx.room, { t: 'bye', id: ctx.id });
    announcePlayers(ctx.room);
  }
  const id = ctx.id as string;
  room.sockets.set(id, ws);
  room.players.set(id, {
    id, name, color: pickColor(room),
    x: 0, y: 0, w: 0, alt: 0, planet: null, angle: 0, air: true,
    score: 0, dead: false,
  });
  ctx.room = room;
  ws.send(JSON.stringify({
    t: 'room',
    code: room.code,
    seed: room.seed,
    creatorId: room.creatorId,
    you: { id, name, color: room.players.get(id)!.color },
    players: [...room.players.values()].map((p) => ({
      id: p.id, name: p.name, color: p.color, score: p.score, alt: 0, dead: false,
    })),
    medals: [],
    started: room.started,
    remainingMs: room.started && room.endsAt !== null ? Math.max(0, room.endsAt - Date.now()) : 0,
    medalMeters: MEDALS,
  }));
  announcePlayers(room);
}

export function wsOpen(ws: any) {
  ws.data = { id: null as string | null, room: null as Room | null, stamps: [] as number[] };
}

export function wsMessage(ws: any, raw: any) {
  const ctx = ws.data;
  const now = Date.now();
  ctx.stamps = ctx.stamps.filter((t: number) => t > now - 1000);
  if (ctx.stamps.length >= 40) return;
  ctx.stamps.push(now);

  let msg: any;
  try { msg = JSON.parse(String(raw).slice(0, 4096)); } catch { return; }
  if (!msg || typeof msg.t !== 'string') return;

  if (msg.t === 'hello') {
    ctx.id = 'p' + nextId++;
    ws.send(JSON.stringify({ t: 'welcome', id: ctx.id }));
    return;
  }

  if (msg.t === 'create') {
    if (!ctx.id) return;
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    const room: Room = {
      code, seed: (Math.random() * 0x7fffffff) | 0,
      players: new Map(), sockets: new Map(),
      stars: new Map(), medals: new Map(), flips: new Map(),
      creatorId: ctx.id,
      over: false, started: false, createdAt: Date.now(), endsAt: null,
    };
    rooms.set(code, room);
    joinRoom(room, ws, ctx, cleanName(msg.name));
    console.log(`[planet-hop] room ${code} created by ${cleanName(msg.name)}`);
    return;
  }

  if (msg.t === 'join') {
    if (!ctx.id) return;
    const room = rooms.get(String(msg.code ?? '').toUpperCase().slice(0, 8));
    if (!room) {
      ws.send(JSON.stringify({ t: 'error', message: 'Room not found. Check the code.' }));
      return;
    }
    if (room.players.size >= MAX_PLAYERS) {
      ws.send(JSON.stringify({ t: 'error', message: 'Room is full (5 max).' }));
      return;
    }
    if (room.over) {
      ws.send(JSON.stringify({ t: 'error', message: 'Round finished. Ask for a rematch.' }));
      return;
    }
    joinRoom(room, ws, ctx, cleanName(msg.name));
    return;
  }

  const room: Room | null = ctx.room;
  const id: string | null = ctx.id;
  if (!room || !id) return;

  if (msg.t === 'ready') {
    if (id !== room.creatorId || room.over || room.started) return;
    room.started = true;
    room.endsAt = Date.now() + ROUND_DURATION_MS;
    broadcast(room, { t: 'go', seed: room.seed, durationMs: ROUND_DURATION_MS });
    return;
  }

  if (msg.t === 'flip') {
    const planet = msg.planet;
    if (!Number.isInteger(planet) || planet < 0) return;
    const prev = room.flips.get(planet);
    const n = (prev?.n || 0) + 1;
    const rot = isNum(msg.rot) ? msg.rot : 0;
    const speed = isNum(msg.speed) ? msg.speed : 0;
    room.flips.set(planet, { n, rot, speed });
    const who = room.players.get(id);
    broadcast(room, { t: 'flipped', planet, n, rot, speed, by: id, name: who?.name || '' });
    return;
  }

  if (msg.t === 'sync') {
    ws.send(JSON.stringify({
      t: 'syncState',
      flips: [...room.flips.entries()].map(([planet, f]) => ({ planet, n: f.n, rot: f.rot, speed: f.speed })),
    }));
    return;
  }

  if (msg.t === 'pos') {
    const p = room.players.get(id);
    if (!p || room.over) return;
    if (isNum(msg.x) && isNum(msg.y) && Math.abs(msg.x) < 1e5 && Math.abs(msg.y) < 1e6) {
      p.x = msg.x;
      p.y = msg.y;
    }
    if (isNum(msg.w) && msg.w > 0) p.w = Math.min(msg.w, 5000);
    if (isNum(msg.alt) && msg.alt > p.alt) p.alt = Math.min(msg.alt, 9999);
    if (isNum(msg.score) && Math.abs(msg.score) <= 1e6) p.score = msg.score;
    p.planet = Number.isInteger(msg.planet) ? msg.planet : null;
    p.angle = isNum(msg.angle) ? msg.angle : 0;
    p.air = msg.air === true;
    p.dead = msg.dead === true;
    checkMedals(room, p);
    return;
  }

  if (msg.t === 'star') {
    const planet = msg.planet;
    if (!Number.isInteger(planet) || planet < 0) return;
    const p = room.players.get(id);
    if (!p || room.over) return;
    if (room.stars.has(planet)) return;
    room.stars.set(planet, p.name);
    p.score += 5;
    broadcast(room, { t: 'starTaken', planet, by: p.name, score: p.score });
    announcePlayers(room);
    return;
  }

  if (msg.t === 'rematch') {
    if (id !== room.creatorId || !room.over) return;
    room.seed = (Math.random() * 0x7fffffff) | 0;
    room.stars.clear();
    room.medals.clear();
    room.flips.clear();
    room.over = false;
    room.started = false;
    room.endsAt = null;
    for (const p of room.players.values()) {
      p.score = 0; p.alt = 0; p.dead = false;
    }
    broadcast(room, { t: 'reset', seed: room.seed });
    announcePlayers(room);
    console.log(`[planet-hop] room ${room.code} rematch (seed ${room.seed})`);
    return;
  }
}

export function wsClose(ws: any) {
  const ctx = ws.data;
  const room: Room | null = ctx?.room;
  const id: string | null = ctx?.id;
  if (!room || !id) return;
  room.sockets.delete(id);
  room.players.delete(id);
  broadcast(room, { t: 'bye', id });
  announcePlayers(room);
  if (room.sockets.size === 0) {
    rooms.delete(room.code);
    console.log(`[planet-hop] room ${room.code} closed (empty)`);
  }
}

let loopsStarted = false;

export function startLoops() {
  if (loopsStarted) return;
  loopsStarted = true;
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.sockets.size === 0 && now - room.createdAt > 60_000) {
        rooms.delete(code);
        console.log(`[planet-hop] room ${code} swept (empty)`);
      }
    }
  }, 60_000);

  setInterval(() => {
    for (const room of rooms.values()) {
      finishTimedRound(room);
      if (room.sockets.size === 0) continue;
      broadcast(room, {
        t: 'states',
      states: [...room.players.values()].map((p) => ({
        id: p.id,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        w: p.w,
          planet: p.planet,
          angle: Math.round(p.angle * 1000) / 1000,
          air: p.air,
          score: p.score,
          dead: p.dead,
        })),
      });
    }
  }, 1000 / POS_PER_SECOND);
}
