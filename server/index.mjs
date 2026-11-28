import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { attachDuelServer, duelHealth } from "./duel.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH || path.join(ROOT, "data", "neon-sector.db");
const CORS_ORIGINS = String(process.env.CORS_ORIGINS || "https://atydin.github.io,http://localhost:8080,http://127.0.0.1:8080")
  .split(",")
  .map(value => value.trim())
  .filter(Boolean);

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");
db.exec(`
  CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE,
    name_key TEXT NOT NULL UNIQUE,
    score INTEGER NOT NULL,
    wave INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS scores_score_idx ON scores(score DESC, updated_at ASC);
`);

const selectTop = db.prepare(`
  SELECT name, score, wave, updated_at AS at
  FROM scores
  ORDER BY score DESC, updated_at ASC
  LIMIT ?
`);
const selectOne = db.prepare(`SELECT name, score, wave, updated_at AS at FROM scores WHERE name_key = ?`);
const insertScore = db.prepare(`
  INSERT INTO scores (name, name_key, score, wave, updated_at)
  VALUES (@name, @name_key, @score, @wave, @updated_at)
`);
const updateScore = db.prepare(`
  UPDATE scores
  SET name = @name, score = @score, wave = @wave, updated_at = @updated_at
  WHERE name_key = @name_key AND score < @score
`);

const recentPosts = new Map();
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};

function normalizeName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 12);
}

function nameKey(value) {
  return normalizeName(value).toLowerCase();
}

function sendJson(res, status, body, origin) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  };
  if (origin && CORS_ORIGINS.some(allowed => origin === allowed || origin.startsWith(allowed + "/"))) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET,POST,OPTIONS";
    headers["access-control-allow-headers"] = "content-type";
    headers.vary = "Origin";
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > 4096) {
        reject(new Error("too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) return forwarded.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

function rateLimit(ip) {
  const now = Date.now();
  const hits = (recentPosts.get(ip) || []).filter(time => now - time < 60_000);
  if (hits.length >= 20) return false;
  hits.push(now);
  recentPosts.set(ip, hits);
  return true;
}

function safePublicPath(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  const relative = clean === "/" ? "/index.html" : clean;
  const resolved = path.normalize(path.join(ROOT, relative));
  if (!resolved.startsWith(ROOT)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  return resolved;
}

async function handleApi(req, res, url, origin) {
  if (req.method === "OPTIONS") {
    sendJson(res, 204, {}, origin);
    return;
  }

  if (url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, duel: duelHealth() }, origin);
    return;
  }

  if (url.pathname === "/api/scores" && req.method === "GET") {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 25));
    sendJson(res, 200, { scores: selectTop.all(limit) }, origin);
    return;
  }

  if (url.pathname === "/api/scores" && req.method === "POST") {
    if (!rateLimit(clientIp(req))) {
      sendJson(res, 429, { error: "Te veel pogingen. Probeer zo opnieuw." }, origin);
      return;
    }
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch {
      sendJson(res, 400, { error: "Ongeldige JSON." }, origin);
      return;
    }
    const name = normalizeName(payload.name);
    const score = Math.floor(Number(payload.score));
    const wave = Math.max(1, Math.floor(Number(payload.wave) || 1));
    if (name.length < 2 || !Number.isFinite(score) || score < 1 || score > 9_999_999) {
      sendJson(res, 400, { error: "Ongeldige score of nickname." }, origin);
      return;
    }
    const key = nameKey(name);
    const existing = selectOne.get(key);
    const now = Date.now();
    let improved = false;
    if (!existing) {
      insertScore.run({ name, name_key: key, score, wave, updated_at: now });
      improved = true;
    } else if (score > existing.score) {
      updateScore.run({ name, name_key: key, score, wave, updated_at: now });
      improved = true;
    }
    const scores = selectTop.all(25);
    const rank = scores.findIndex(entry => nameKey(entry.name) === key) + 1;
    sendJson(res, 200, { ok: true, improved, rank: rank || null, scores }, origin);
    return;
  }

  sendJson(res, 404, { error: "Niet gevonden." }, origin);
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url, origin);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }

    const filePath = safePublicPath(url.pathname);
    if (!filePath) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": ext === ".html" || ext === ".js" || ext === ".css" || ext === ".webmanifest"
        ? "no-cache"
        : "public, max-age=86400"
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) sendJson(res, 500, { error: "Serverfout." }, origin);
  }
});

attachDuelServer(server);

server.listen(PORT, () => {
  console.log(`Neon Sector listening on :${PORT} db=${DB_PATH} duel=/duel`);
});
