import { WebSocketServer } from "ws";
import { randomBytes } from "node:crypto";

const W = 400;
const H = 700;
const SHIP_R = 16;
const SHIP_SPEED = 280;
const BULLET_SPEED = 460;
const FIRE_COOLDOWN = 0.22;
const HIT_INVULN = 0.9;
const MAX_HP = 3;
const TICK_HZ = 30;
const TICK = 1 / TICK_HZ;
const ROOM_TTL_MS = 30 * 60_000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const rooms = new Map();

function makeCode() {
  for (let attempt = 0; attempt < 40; attempt++) {
    const bytes = randomBytes(4);
    let code = "";
    for (let i = 0; i < 4; i++) code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
    if (!rooms.has(code)) return code;
  }
  throw new Error("room_code_exhausted");
}

function normalizeName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 12);
}

function emptyPlayer(slot, name) {
  return {
    slot,
    name: normalizeName(name) || (slot === 0 ? "Host" : "Gast"),
    x: W / 2,
    y: slot === 0 ? H - 70 : 70,
    hp: MAX_HP,
    invuln: 0,
    fireCd: 0,
    left: false,
    right: false,
    fire: false,
    ready: false,
    connected: true
  };
}

function publicPlayer(player) {
  return {
    slot: player.slot,
    name: player.name,
    x: Math.round(player.x * 10) / 10,
    y: Math.round(player.y * 10) / 10,
    hp: player.hp,
    invuln: player.invuln > 0,
    ready: player.ready,
    connected: player.connected
  };
}

function snapshot(room) {
  return {
    type: "state",
    code: room.code,
    phase: room.phase,
    countdown: Math.ceil(Math.max(0, room.countdown)),
    winner: room.winner,
    reason: room.reason || null,
    players: room.players.filter(Boolean).map(publicPlayer),
    shots: room.shots.map(shot => ({
      x: Math.round(shot.x * 10) / 10,
      y: Math.round(shot.y * 10) / 10,
      owner: shot.owner
    }))
  };
}

function broadcast(room, message) {
  const raw = JSON.stringify(message);
  for (const socket of room.sockets.keys()) {
    if (socket.readyState === 1) socket.send(raw);
  }
}

function send(socket, message) {
  if (socket.readyState === 1) socket.send(JSON.stringify(message));
}

function resetMatch(room) {
  room.shots = [];
  room.countdown = 3;
  room.winner = null;
  room.reason = null;
  for (const player of room.players) {
    if (!player) continue;
    player.x = W / 2;
    player.y = player.slot === 0 ? H - 70 : 70;
    player.hp = MAX_HP;
    player.invuln = 0;
    player.fireCd = 0;
    player.left = false;
    player.right = false;
    player.fire = false;
  }
}

function maybeStart(room) {
  if (room.phase !== "lobby") return;
  if (!room.players[0]?.connected || !room.players[1]?.connected) return;
  if (!room.players[0].ready || !room.players[1].ready) return;
  resetMatch(room);
  room.phase = "countdown";
  broadcast(room, snapshot(room));
}

function endMatch(room, winnerSlot, reason) {
  room.phase = "ended";
  room.winner = winnerSlot;
  room.reason = reason;
  for (const player of room.players) {
    if (player) player.ready = false;
  }
  broadcast(room, snapshot(room));
}

function tickRoom(room, dt) {
  if (room.phase === "countdown") {
    room.countdown -= dt;
    if (room.countdown <= 0) {
      room.countdown = 0;
      room.phase = "playing";
    }
    broadcast(room, snapshot(room));
    return;
  }

  if (room.phase !== "playing") return;

  for (const player of room.players) {
    if (!player || !player.connected) continue;
    let vx = 0;
    if (player.left) vx -= SHIP_SPEED;
    if (player.right) vx += SHIP_SPEED;
    player.x = Math.max(SHIP_R + 4, Math.min(W - SHIP_R - 4, player.x + vx * dt));
    player.invuln = Math.max(0, player.invuln - dt);
    player.fireCd = Math.max(0, player.fireCd - dt);
    if (player.fire && player.fireCd <= 0) {
      player.fireCd = FIRE_COOLDOWN;
      const dir = player.slot === 0 ? -1 : 1;
      room.shots.push({
        x: player.x,
        y: player.y + dir * 22,
        vy: dir * BULLET_SPEED,
        owner: player.slot
      });
    }
  }

  const nextShots = [];
  for (const shot of room.shots) {
    shot.y += shot.vy * dt;
    if (shot.y < -20 || shot.y > H + 20) continue;
    let hit = false;
    for (const player of room.players) {
      if (!player || !player.connected || player.slot === shot.owner) continue;
      if (player.invuln > 0 || player.hp <= 0) continue;
      const dx = player.x - shot.x;
      const dy = player.y - shot.y;
      if (dx * dx + dy * dy <= SHIP_R * SHIP_R) {
        player.hp -= 1;
        player.invuln = HIT_INVULN;
        hit = true;
        if (player.hp <= 0) {
          endMatch(room, shot.owner, "ko");
          return;
        }
        break;
      }
    }
    if (!hit) nextShots.push(shot);
  }
  room.shots = nextShots;

  if (!room.players[0]?.connected && room.players[1]?.connected) {
    endMatch(room, 1, "disconnect");
    return;
  }
  if (!room.players[1]?.connected && room.players[0]?.connected) {
    endMatch(room, 0, "disconnect");
    return;
  }

  broadcast(room, snapshot(room));
}

function destroyRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  clearInterval(room.timer);
  rooms.delete(code);
}

function createRoom(hostSocket, name) {
  const code = makeCode();
  const room = {
    code,
    phase: "lobby",
    countdown: 0,
    winner: null,
    reason: null,
    shots: [],
    players: [emptyPlayer(0, name), null],
    sockets: new Map([[hostSocket, 0]]),
    createdAt: Date.now(),
    timer: null
  };
  room.timer = setInterval(() => {
    if (Date.now() - room.createdAt > ROOM_TTL_MS) {
      broadcast(room, { type: "error", error: "Duel verlopen." });
      destroyRoom(code);
      return;
    }
    if (room.phase === "countdown" || room.phase === "playing") tickRoom(room, TICK);
  }, 1000 / TICK_HZ);
  rooms.set(code, room);
  hostSocket.roomCode = code;
  hostSocket.slot = 0;
  send(hostSocket, { type: "joined", code, slot: 0, arena: { w: W, h: H } });
  broadcast(room, snapshot(room));
  return room;
}

function joinRoom(socket, code, name) {
  const room = rooms.get(String(code || "").toUpperCase());
  if (!room) {
    send(socket, { type: "error", error: "Duel niet gevonden." });
    return;
  }
  if (room.players[1]?.connected) {
    send(socket, { type: "error", error: "Duel is al vol." });
    return;
  }
  if (room.phase !== "lobby" && room.phase !== "ended") {
    send(socket, { type: "error", error: "Duel is al bezig." });
    return;
  }
  room.players[1] = emptyPlayer(1, name);
  room.sockets.set(socket, 1);
  socket.roomCode = room.code;
  socket.slot = 1;
  if (room.phase === "ended") {
    room.phase = "lobby";
    room.winner = null;
    room.reason = null;
    for (const player of room.players) {
      if (player) {
        player.ready = false;
        player.hp = MAX_HP;
      }
    }
  }
  send(socket, { type: "joined", code: room.code, slot: 1, arena: { w: W, h: H } });
  broadcast(room, snapshot(room));
}

function leaveSocket(socket) {
  const code = socket.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  if (!room) return;
  const slot = room.sockets.get(socket);
  room.sockets.delete(socket);
  if (slot === undefined) return;
  const player = room.players[slot];
  if (player) player.connected = false;
  if (room.phase === "playing" || room.phase === "countdown") {
    const other = slot === 0 ? 1 : 0;
    if (room.players[other]?.connected) endMatch(room, other, "disconnect");
  } else {
    broadcast(room, snapshot(room));
  }
  const anyone = [...room.sockets.keys()].some(ws => ws.readyState === 1);
  if (!anyone) destroyRoom(code);
}

function handleMessage(socket, raw) {
  let msg;
  try {
    msg = JSON.parse(raw.toString());
  } catch {
    send(socket, { type: "error", error: "Ongeldig bericht." });
    return;
  }
  const type = msg.type;
  if (type === "create") {
    if (socket.roomCode) leaveSocket(socket);
    createRoom(socket, msg.name);
    return;
  }
  if (type === "join") {
    if (socket.roomCode) leaveSocket(socket);
    joinRoom(socket, msg.code, msg.name);
    return;
  }
  const room = rooms.get(socket.roomCode);
  if (!room) {
    send(socket, { type: "error", error: "Geen actieve duel." });
    return;
  }
  const player = room.players[socket.slot];
  if (!player) return;

  if (type === "ready") {
    if (room.phase === "lobby" || room.phase === "ended") {
      if (room.phase === "ended") {
        room.phase = "lobby";
        room.winner = null;
        room.reason = null;
        room.shots = [];
        for (const p of room.players) {
          if (!p) continue;
          p.hp = MAX_HP;
          p.ready = false;
        }
      }
      player.ready = true;
      player.name = normalizeName(msg.name) || player.name;
      broadcast(room, snapshot(room));
      maybeStart(room);
    }
    return;
  }

  if (type === "unready") {
    if (room.phase === "lobby") {
      player.ready = false;
      broadcast(room, snapshot(room));
    }
    return;
  }

  if (type === "input" && (room.phase === "playing" || room.phase === "countdown")) {
    player.left = Boolean(msg.left);
    player.right = Boolean(msg.right);
    player.fire = Boolean(msg.fire);
    return;
  }

  if (type === "leave") {
    leaveSocket(socket);
    send(socket, { type: "left" });
  }
}

export function attachDuelServer(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: "/duel" });
  wss.on("connection", socket => {
    socket.roomCode = null;
    socket.slot = null;
    send(socket, { type: "hello", mode: "duel", arena: { w: W, h: H }, maxHp: MAX_HP });
    socket.on("message", data => {
      try {
        handleMessage(socket, data);
      } catch (error) {
        console.error("duel message error", error);
        send(socket, { type: "error", error: "Serverfout in duel." });
      }
    });
    socket.on("close", () => leaveSocket(socket));
    socket.on("error", () => leaveSocket(socket));
  });
  return wss;
}

export function duelHealth() {
  return { rooms: rooms.size };
}
