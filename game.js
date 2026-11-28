(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const canvas = byId("game");
  const ctx = canvas.getContext("2d");
  const background = document.createElement("canvas");
  const bg = background.getContext("2d");
  const arena = byId("arena");
  const overlay = byId("overlay");
  const play = byId("play");
  const pause = byId("pause");
  const sound = byId("sound");
  const install = byId("install");
  const notice = byId("notice");
  const nickForm = byId("nick-form");
  const nickInput = byId("nick-input");
  const nickSave = byId("nick-save");
  const nickEdit = byId("nick-edit");
  const playLabel = byId("play-label");
  const pilot = byId("pilot");
  const pilotName = byId("pilot-name");
  const boardList = byId("board");
  const boardEmpty = byId("board-empty");
  const boardStatus = byId("board-status");
  const boardOpen = byId("board-open");
  const boardDialog = byId("board-dialog");
  const height = 500;
  const apiBase = (() => {
    const configured = String(window.NEON_API_BASE || "").trim().replace(/\/$/, "");
    if (configured && configured !== "/") return configured;
    if (location.protocol === "http:" || location.protocol === "https:") return "";
    return "";
  })();
  const shipY = height - 43;
  const colors = ["#71ffcc", "#fa77c1", "#a590ff", "#ffbe78", "#ff5e6c", "#ffe566"];
  const powerMeta = {
    life: { label: "LEVEN +1", color: "#fa77c1", glyph: "♥" },
    boost: { label: "BOOSTER", color: "#ffbe78", glyph: "ϟ" },
    shield: { label: "SCHILD", color: "#80deff", glyph: "⬡" },
    slow: { label: "TIJDREMMER", color: "#a590ff", glyph: "✶" },
    nova: { label: "NOVA BOM", color: "#fff0a8", glyph: "✸" }
  };
  const ship = [
    "     w     ", "    wmw    ", "    mmm    ", "   mmBmm   ",
    "   mBBBm   ", "  mmmmmmm  ", " mmmpppmmm ",
    "mmmmpppmmmm", "mmm mmm mmm", "p   www   p", "    p p    "
  ];
  const drones = [
    ["  p     p  ", "   p   p   ", "  ppppppp  ", " pppwppwpp ", "ppppppppppp", "p ppppppp p", "p p     p p", "   pp pp   "],
    ["    ppp    ", "  ppppppp  ", " ppwpppwpp ", "ppppppppppp", " ppppppppp ", "p  ppppp  p", "pp       pp"],
    ["  p     p  ", " pp ppp pp ", "ppppppppppp", "ppwpppppwpp", "ppppppppppp", "   ppppp   ", "    p p    "],
    [" p       p ", "  ppppppp  ", " pppwppwppp", "ppppppppppp", "pppwpppwppp", " ppppppppp ", "p  p   p  p", "pp       pp"],
    ["    p p    ", "   ppppp   ", "  ppwpwpp  ", " ppppppppp ", "ppppppppppp", " p ppppp p ", "p   p p   p", "  p     p  "]
  ];
  const enemyKinds = [
    { hp: 1, score: 100, scale: 3, color: colors[1], aim: .55, dual: false, speed: 1, radius: 19 },
    { hp: 1, score: 150, scale: 3, color: colors[2], aim: .6, dual: false, speed: 1.05, radius: 19 },
    { hp: 2, score: 200, scale: 3, color: colors[3], aim: .7, dual: false, speed: 1, radius: 20 },
    { hp: 4, score: 400, scale: 4, color: colors[4], aim: .35, dual: true, speed: .72, radius: 24 },
    { hp: 3, score: 320, scale: 3, color: colors[5], aim: 1.05, dual: false, speed: 1.35, radius: 18 }
  ];

  function stored(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, value); } catch { /* Storage is optional. */ }
  }

  const db = () => window.idbKeyval || null;

  async function loadValue(key, fallback) {
    try {
      const api = db();
      if (api) {
        const value = await api.get(key);
        if (value !== undefined) return value;
      }
    } catch { /* IndexedDB is optional. */ }
    const raw = stored(key);
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch { return raw; }
  }

  async function saveValue(key, value) {
    try {
      const api = db();
      if (api) await api.set(key, value);
    } catch { /* IndexedDB is optional. */ }
    save(key, typeof value === "string" ? value : JSON.stringify(value));
  }

  let width = 980;
  let state = "menu";
  let mode = "solo";
  let score = 0;
  let best = Math.max(0, Number(stored("neon-best")) || 0);
  let nickname = "";
  let board = [];
  let lives = 3;
  let wave = 1;
  let playerX = width / 2;
  let invulnerable = 0;
  let fireCooldown = 0;
  let waveDelay = 0;
  let enemyCooldown = 0;
  let waveTime = 0;
  let nextWave = 0;
  let boostTime = 0;
  let shieldTime = 0;
  let slowTime = 0;
  let pickupFlash = 0;
  let enemies = [];
  let shots = [];
  let bolts = [];
  let particles = [];
  let pickups = [];
  let lastFrame = 0;
  let muted = stored("neon-audio-muted") === "1";
  let audio;
  let audioReady = false;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const keys = new Set();
  const pointers = new Map();
  let dragId = null;

  function seededRandom(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function paintBackground() {
    background.width = width;
    background.height = height;
    const night = bg.createLinearGradient(0, 0, width, height);
    night.addColorStop(0, "#0b1028");
    night.addColorStop(.48, "#0c0b21");
    night.addColorStop(1, "#1b102b");
    bg.fillStyle = night;
    bg.fillRect(0, 0, width, height);

    const random = seededRandom(95);
    const starCount = Math.round(width / 4.8);
    for (let i = 0; i < starCount; i++) {
      const x = Math.floor(random() * width);
      const y = Math.floor(random() * height);
      const size = 1 + Math.floor(random() * 2);
      bg.fillStyle = ["#64597d", "#413d67", "#b395bd", "#5a85a6"][i % 4];
      bg.fillRect(x, y, size, size);
      if (i % 19 === 0) {
        bg.fillRect(x - 3, y + 1, 8, 1);
        bg.fillRect(x + 1, y - 3, 1, 8);
        bg.fillStyle = "#ddd1f3";
        bg.fillRect(x, y, 2, 2);
      }
    }

    const radius = width < 600 ? 162 : 232;
    const planetX = Math.round(width * .87);
    const planetY = width < 600 ? 518 : 494;
    const glow = bg.createRadialGradient(planetX, planetY, radius - 15, planetX, planetY, radius + 50);
    glow.addColorStop(0, "#8f55b773");
    glow.addColorStop(1, "#8949ac00");
    bg.fillStyle = glow;
    bg.fillRect(planetX - radius - 50, planetY - radius - 50, (radius + 50) * 2, (radius + 50) * 2);
    const bands = ["#675085", "#533a72", "#48325d", "#3b294f", "#322448", "#291e3f", "#251a39"];
    for (let y = planetY - radius; y < height && y < planetY + radius; y += 3) {
      const depth = (y - planetY + radius) / (radius * 2);
      const half = Math.floor(Math.sqrt(radius ** 2 - (planetY - y) ** 2));
      const left = planetX - half;
      const length = half * 2;
      const band = Math.min(bands.length - 1, Math.floor(depth * 12));
      bg.fillStyle = bands[band];
      bg.fillRect(left, y, length, 3);
      bg.fillStyle = y % 5 === 0 ? "#18132960" : "#df8aba20";
      bg.fillRect(left + Math.round(length * random() * .56), y, Math.round(length * .44 * random()), 2);
      if (half > 5) {
        bg.fillStyle = depth < .08 ? "#a874a5" : "#745585";
        bg.fillRect(left, y, 2, 3);
      }
    }

    bg.strokeStyle = "#9f6aa174";
    bg.lineWidth = 1.5;
    bg.beginPath();
    bg.ellipse(planetX, planetY - 8, radius * 1.57, radius * .24, -.27, 0, Math.PI);
    bg.stroke();

    bg.strokeStyle = "#8f619038";
    bg.beginPath();
    bg.ellipse(planetX, planetY - 8, radius * 1.66, radius * .29, -.27, 0, Math.PI);
    bg.stroke();
  }

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.height) return;
    const newWidth = Math.max(245, Math.round(height * box.width / box.height));
    if (newWidth === width && canvas.height === height) return;
    const ratio = newWidth / width;
    playerX *= ratio;
    for (const object of [...enemies, ...shots, ...bolts, ...particles, ...pickups]) object.x *= ratio;
    width = newWidth;
    canvas.width = width;
    canvas.height = height;
    paintBackground();
  }

  function sprite(pattern, x, y, scale, primary) {
    const palette = { p: primary, m: colors[0], B: "#3a6ba0", w: "#fff0fd" };
    const left = Math.round(x - pattern[0].length * scale / 2);
    const top = Math.round(y - pattern.length * scale / 2);
    pattern.forEach((row, rowIndex) => {
      for (let column = 0; column < row.length; column++) {
        const color = palette[row[column]];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(left + column * scale, top + rowIndex * scale, scale, scale);
      }
    });
  }

  function hud() {
    byId("score").textContent = String(score).padStart(6, "0");
    byId("best").textContent = String(best).padStart(6, "0");
    byId("wave").textContent = String(wave).padStart(2, "0");
    const shown = Math.max(3, Math.min(5, lives));
    byId("lives").textContent = Array.from({ length: shown }, (_, i) => i < lives ? "♥" : "♡").join(" ");
    byId("lives").setAttribute("aria-label", lives === 1 ? "1 leven" : lives + " levens");
  }

  function updateSoundButton() {
    sound.setAttribute("aria-pressed", String(!muted));
    sound.setAttribute("aria-label", muted ? "Geluid aanzetten" : "Geluid uitzetten");
    sound.title = muted ? "Geluid aanzetten" : "Geluid uitzetten";
    sound.classList.toggle("is-muted", muted);
  }

  function ensureAudio() {
    if (!AudioCtx) return null;
    audio ??= new AudioCtx();
    return audio;
  }

  function primeAudio() {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      audioReady = true;
    } catch { /* Some browsers reject empty buffers; resume still helps. */ }
  }

  function unlockAudio() {
    if (muted || !AudioCtx) return Promise.resolve();
    const ctx = ensureAudio();
    if (!ctx) return Promise.resolve();
    primeAudio();
    if (ctx.state === "suspended") {
      return ctx.resume().then(() => {
        primeAudio();
        audioReady = true;
      }).catch(() => {});
    }
    audioReady = true;
    return Promise.resolve();
  }

  function beep(from, to, duration, volume, type = "square") {
    if (muted || !AudioCtx) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const tone = () => {
      if (muted || !audio || audio.state !== "running") return;
      try {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        const now = audio.currentTime;
        const level = Math.max(0.0008, volume);
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(Math.max(40, from), now);
        oscillator.frequency.linearRampToValueAtTime(Math.max(40, to), now + duration);
        gain.gain.setValueAtTime(level, now);
        gain.gain.linearRampToValueAtTime(0.0008, now + duration);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(now);
        oscillator.stop(now + duration + 0.02);
      } catch { /* Ignore transient audio glitches. */ }
    };
    if (ctx.state === "suspended") {
      ctx.resume().then(() => {
        primeAudio();
        tone();
      }).catch(() => {});
    } else {
      tone();
    }
  }

  function clearInput() {
    keys.clear();
    pointers.clear();
    dragId = null;
  }

  function normalizeNick(value) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, 12);
  }

  function syncPilotUI(uiMode = "ready") {
    const editing = uiMode === "edit" || !nickname;
    const showNick = editing && (state === "menu" || uiMode === "edit");
    const duelBtn = byId("duel");
    nickForm.hidden = !showNick;
    play.hidden = showNick || mode !== "solo";
    if (duelBtn) duelBtn.hidden = showNick || !nickname || state !== "menu" || mode !== "solo";
    pilot.hidden = showNick || !nickname;
    nickEdit.hidden = !nickname || state !== "menu" || showNick || mode !== "solo";
    if (nickname) pilotName.textContent = nickname;
    if (showNick) {
      nickInput.value = nickname;
      nickSave.innerHTML = nickname
        ? "<span aria-hidden=\"true\">✦</span> Opslaan"
        : "<span aria-hidden=\"true\">✦</span> Opslaan en starten";
    }
  }

  function apiUrl(path) {
    return (apiBase || "") + path;
  }

  async function fetchGlobalBoard() {
    const response = await fetch(apiUrl("/api/scores?limit=25"), { cache: "no-store" });
    if (!response.ok) throw new Error("board_http_" + response.status);
    const data = await response.json();
    if (!Array.isArray(data.scores)) throw new Error("board_bad_payload");
    return data.scores.map(entry => ({
      name: entry.name,
      score: Number(entry.score) || 0,
      wave: Number(entry.wave) || 1,
      at: Number(entry.at) || Date.now()
    }));
  }

  async function postGlobalScore(points, waveReached) {
    const response = await fetch(apiUrl("/api/scores"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: nickname, score: points, wave: waveReached })
    });
    if (!response.ok) throw new Error("score_http_" + response.status);
    return response.json();
  }

  function renderBoard() {
    const rows = board.slice(0, 25);
    boardList.replaceChildren();
    boardEmpty.hidden = rows.length > 0;
    rows.forEach((entry, index) => {
      const item = document.createElement("li");
      if (nickname && entry.name.toLowerCase() === nickname.toLowerCase()) item.className = "me";
      item.innerHTML = "<span class=\"rank\">" + String(index + 1).padStart(2, "0") +
        "</span><span class=\"name\"></span><span class=\"score\"></span>";
      item.querySelector(".name").textContent = entry.name;
      item.querySelector(".score").textContent = String(entry.score).padStart(6, "0");
      boardList.appendChild(item);
    });
  }

  async function refreshBoard(statusText) {
    try {
      board = await fetchGlobalBoard();
      await saveValue("neon-board", board);
      if (boardStatus) boardStatus.textContent = statusText || "Gedeelde scores van alle spelers.";
    } catch {
      if (boardStatus) boardStatus.textContent = "Globale ranglijst offline — lokale cache getoond.";
    }
    renderBoard();
  }

  async function openBoard() {
    if (state === "playing") togglePause();
    if (boardStatus) boardStatus.textContent = "Ranglijst laden…";
    renderBoard();
    if (!boardDialog.open) boardDialog.showModal();
    await refreshBoard();
  }

  async function persistNick(value) {
    nickname = normalizeNick(value);
    if (nickname.length < 2) return false;
    await saveValue("neon-nick", nickname);
    syncPilotUI("ready");
    renderBoard();
    return true;
  }

  async function submitScore(points, waveReached) {
    if (!nickname || points <= 0) {
      renderBoard();
      return null;
    }
    const key = nickname.toLowerCase();
    try {
      const result = await postGlobalScore(points, waveReached);
      if (Array.isArray(result.scores)) {
        board = result.scores.map(entry => ({
          name: entry.name,
          score: Number(entry.score) || 0,
          wave: Number(entry.wave) || 1,
          at: Number(entry.at) || Date.now()
        }));
        await saveValue("neon-board", board);
      } else {
        await refreshBoard();
      }
      renderBoard();
      return { rank: result.rank || null, improved: Boolean(result.improved) };
    } catch {
      const list = board.slice();
      const existing = list.find(entry => entry.name.toLowerCase() === key);
      let improved = false;
      if (existing) {
        if (points > existing.score) {
          existing.score = points;
          existing.wave = waveReached;
          existing.at = Date.now();
          existing.name = nickname;
          improved = true;
        }
      } else {
        list.push({ name: nickname, score: points, wave: waveReached, at: Date.now() });
        improved = true;
      }
      list.sort((a, b) => b.score - a.score || a.at - b.at);
      board = list.slice(0, 25);
      await saveValue("neon-board", board);
      renderBoard();
      const rank = board.findIndex(entry => entry.name.toLowerCase() === key) + 1;
      return { rank: rank || null, improved, offline: true };
    }
  }

  function setState(next) {
    state = next;
    const duelBtn = byId("duel");
    if (mode === "duel" || mode === "duel-play") {
      overlay.hidden = mode === "duel-play";
      pause.disabled = true;
      if (duelBtn) duelBtn.hidden = true;
      return;
    }
    overlay.hidden = next === "playing";
    pause.disabled = next === "menu" || next === "over";
    pause.setAttribute("aria-label", next === "paused" ? "Hervatten" : "Pauze");
    pause.title = pause.getAttribute("aria-label");
    pause.firstElementChild.textContent = next === "paused" ? "▶" : "Ⅱ";
    const title = byId("title");
    title.classList.toggle("compact", next === "paused" || next === "over");
    if (next === "paused" || next === "over") {
      clearInput();
      notice.textContent = "";
      byId("eyebrow").textContent = next === "paused" ? "MISSIE GESTOPT" : "MISSIE AFGELOPEN";
      title.textContent = next === "paused" ? "PAUZE" : "GAME OVER";
      playLabel.textContent = next === "paused" ? "Verder spelen" : "Speel opnieuw";
      nickForm.hidden = true;
      play.hidden = false;
      if (duelBtn) duelBtn.hidden = true;
      if (nickname) {
        pilot.hidden = false;
        pilotName.textContent = nickname;
      }
      nickEdit.hidden = true;
      if (next === "paused") {
        byId("intro").textContent = "Klaar om verder te gaan?";
        play.focus({ preventScroll: true });
      } else {
        byId("intro").textContent = "Score " + score + " · Golf " + wave;
        submitScore(score, wave).then(result => {
          const rankText = result && result.rank ? " · #" + result.rank + " op de ranglijst" : "";
          const better = result && result.improved ? " · nieuw record voor " + nickname : "";
          byId("intro").textContent = "Score " + score + " · Golf " + wave + rankText + better;
          nickForm.hidden = true;
          play.hidden = false;
          renderBoard();
          play.focus({ preventScroll: true });
        });
      }
    } else if (next === "menu") {
      byId("eyebrow").textContent = "RUIMTESCHIETER";
      title.innerHTML = "NEON <em>SECTOR</em>";
      byId("intro").textContent = "Overleef de aanvalsgolven en pak power-ups die meteen activeren.";
      playLabel.textContent = "Start missie";
      syncPilotUI(nickname ? "ready" : "edit");
      if (duelBtn) duelBtn.hidden = !nickname;
      renderBoard();
    } else {
      syncPilotUI("ready");
      if (duelBtn) duelBtn.hidden = true;
    }
  }

  function makeEnemy(type, column, columns, row) {
    const kind = enemyKinds[type];
    return {
      x: 0, y: -30, origin: (column + .5) / columns,
      spawn: row * .44 + column * .06,
      type, hp: kind.hp, maxHp: kind.hp,
      score: kind.score, scale: kind.scale, color: kind.color,
      aim: kind.aim, dual: kind.dual, speed: kind.speed, radius: kind.radius
    };
  }

  function eliteBudgetForWave() {
    if (wave < 5) return 0;
    if (wave === 5) return Math.random() < .55 ? 1 : 0;
    if (wave === 6) return 1;
    if (wave === 7) return 1 + (Math.random() < .4 ? 1 : 0);
    if (wave <= 9) return 2;
    if (wave <= 11) return 2 + (Math.random() < .5 ? 1 : 0);
    return Math.min(5, 3 + Math.floor((wave - 12) / 2));
  }

  function beginWave() {
    waveTime = 0;
    waveDelay = .75;
    enemyCooldown = Math.max(.55, 1.35 - wave * .04);
    nextWave = 0;
    notice.textContent = "GOLF " + String(wave).padStart(2, "0");
    const rows = Math.min(5, 2 + Math.floor((wave - 1) / 2));
    const columns = Math.min(9, 5 + Math.floor(wave * .85));
    enemies = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        enemies.push(makeEnemy(Math.floor(Math.random() * 3), column, columns, row));
      }
    }

    let elites = Math.min(eliteBudgetForWave(), Math.max(0, Math.floor(enemies.length / 5)));
    const slots = enemies.map((_, index) => index);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    for (let i = 0; i < elites; i++) {
      const tankChance = wave < 7 ? 0 : wave < 9 ? .28 : .5;
      const type = Math.random() < tankChance ? 3 : 4;
      const kind = enemyKinds[type];
      const enemy = enemies[slots[i]];
      enemy.type = type;
      enemy.hp = kind.hp;
      enemy.maxHp = kind.hp;
      enemy.score = kind.score;
      enemy.scale = kind.scale;
      enemy.color = kind.color;
      enemy.aim = kind.aim;
      enemy.dual = kind.dual;
      enemy.speed = kind.speed;
      enemy.radius = kind.radius;
    }
    hud();
  }

  function start() {
    score = 0;
    wave = 1;
    lives = 3;
    invulnerable = 0;
    fireCooldown = 0;
    boostTime = 0;
    shieldTime = 0;
    slowTime = 0;
    pickupFlash = 0;
    playerX = width / 2;
    shots = [];
    bolts = [];
    particles = [];
    pickups = [];
    clearInput();
    setState("playing");
    beginWave();
    beep(270, 570, .18, .12, "triangle");
  }

  function togglePause() {
    if (mode !== "solo") return;
    if (state === "playing") setState("paused");
    else if (state === "paused") {
      setState("playing");
      if (waveDelay > 0) notice.textContent = "GOLF " + String(wave).padStart(2, "0");
    }
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 30 + Math.random() * 140;
      particles.push({ x, y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, ttl: .24 + Math.random() * .32, color });
    }
  }

  function dropChance() {
    return Math.min(.22, .04 + wave * .015);
  }

  function maybeDrop(x, y) {
    if (Math.random() > dropChance()) return;
    const roll = Math.random();
    let type = "slow";
    if (wave >= 5 && roll < .07) type = "nova";
    else if (roll < .28) type = "life";
    else if (roll < .54) type = "boost";
    else if (roll < .76) type = "shield";
    pickups.push({ x, y, type, bob: Math.random() * Math.PI * 2 });
  }

  function flashPickup(label) {
    notice.textContent = label;
    pickupFlash = 1.15;
  }

  function detonateNova() {
    let gained = 0;
    for (const enemy of enemies) {
      if (enemy.hp <= 0) continue;
      gained += enemy.score;
      burst(enemy.x, enemy.y, enemy.color, 22);
      enemy.hp = 0;
    }
    enemies = [];
    bolts = [];
    for (let i = 0; i < 28; i++) {
      burst(Math.random() * width, 40 + Math.random() * (height - 80), powerMeta.nova.color, 3);
    }
    score += gained;
    if (score > best) {
      best = score;
      save("neon-best", best);
    }
    invulnerable = Math.max(invulnerable, 1.4);
    shieldTime = Math.max(shieldTime, .8);
    beep(120, 40, .35, .2, "sawtooth");
    beep(520, 120, .28, .16, "square");
  }

  function collectPickup(pickup) {
    const meta = powerMeta[pickup.type];
    burst(pickup.x, pickup.y, meta.color, 12);
    if (pickup.type === "life") {
      if (lives < 5) lives++;
      else {
        score += 75;
        if (score > best) {
          best = score;
          save("neon-best", best);
        }
      }
      beep(360, 720, .16, .14, "triangle");
    } else if (pickup.type === "boost") {
      boostTime = Math.max(boostTime, 3.4);
      fireCooldown = 0;
      beep(480, 880, .14, .14, "square");
    } else if (pickup.type === "shield") {
      shieldTime = Math.max(shieldTime, 3.2);
      invulnerable = Math.max(invulnerable, shieldTime);
      beep(300, 540, .18, .13, "triangle");
    } else if (pickup.type === "slow") {
      slowTime = Math.max(slowTime, 4.2);
      beep(220, 140, .2, .13, "triangle");
    } else if (pickup.type === "nova") {
      detonateNova();
    }
    flashPickup(meta.label);
    hud();
  }

  function damage() {
    if (invulnerable > 0 || shieldTime > 0) {
      if (shieldTime > 0) {
        shieldTime = 0;
        invulnerable = .7;
        burst(playerX, shipY, powerMeta.shield.color, 18);
        beep(180, 90, .18, .16, "sawtooth");
      }
      return;
    }
    lives--;
    invulnerable = 1.35;
    burst(playerX, shipY, colors[3], 22);
    beep(140, 55, .32, .18, "sawtooth");
    hud();
    if (lives === 0) setState("over");
  }

  function near(ax, ay, bx, by, distance) {
    return (ax - bx) ** 2 + (ay - by) ** 2 < distance ** 2;
  }

  function steerTo(x) {
    playerX = Math.min(width - 23, Math.max(23, x));
  }

  function fireShot() {
    const interval = boostTime > 0 ? .12 : .15;
    if (fireCooldown > 0) return;
    if (boostTime > 0) {
      shots.push({ x: playerX - 8, y: shipY - 18 });
      shots.push({ x: playerX + 8, y: shipY - 18 });
    } else {
      shots.push({ x: playerX, y: shipY - 19 });
    }
    fireCooldown = interval;
    beep(520, 260, .07, boostTime > 0 ? .1 : .08);
  }

  function update(dt) {
    invulnerable -= dt;
    fireCooldown -= dt;
    if (boostTime > 0) boostTime = Math.max(0, boostTime - dt);
    if (slowTime > 0) slowTime = Math.max(0, slowTime - dt);
    if (shieldTime > 0) {
      shieldTime = Math.max(0, shieldTime - dt);
      invulnerable = Math.max(invulnerable, shieldTime);
    }
    if (pickupFlash > 0) {
      pickupFlash = Math.max(0, pickupFlash - dt);
      if (pickupFlash === 0 && waveDelay <= 0) notice.textContent = "";
    }

    const held = new Set([...Array.from(keys, key => keyControls[key]), ...pointers.values()]);
    const direction = Number(held.has("right")) - Number(held.has("left"));
    steerTo(playerX + direction * 365 * dt);
    if (held.has("fire")) fireShot();

    for (const particle of particles) {
      particle.x += particle.dx * dt;
      particle.y += particle.dy * dt;
      particle.ttl -= dt;
    }
    particles = particles.filter(particle => particle.ttl > 0);

    for (const shot of shots) shot.y -= 540 * dt;
    shots = shots.filter(shot => shot.y > -15 && !shot.hit);

    for (const pickup of pickups) {
      pickup.y += 118 * dt;
      pickup.bob += dt * 5;
      if (near(pickup.x, pickup.y + Math.sin(pickup.bob) * 3, playerX, shipY, 24)) {
        pickup.taken = true;
        collectPickup(pickup);
      }
    }
    pickups = pickups.filter(pickup => !pickup.taken && pickup.y < height + 20);

    if (waveDelay > 0) {
      waveDelay -= dt;
      if (waveDelay <= 0) notice.textContent = "";
      return;
    }

    const tempo = slowTime > 0 ? .52 : 1;
    waveTime += dt * tempo;
    enemyCooldown -= dt * tempo;
    const descent = Math.min(84, 26 + (wave - 1) * 4.4);
    const sway = Math.min(width * .08, 48);
    for (const enemy of enemies) {
      const age = waveTime - enemy.spawn;
      if (age < 0) continue;
      const wobble = enemy.type === 4 ? 3.1 : enemy.type === 3 ? 1.2 : 2;
      enemy.y = -19 + age * descent * enemy.speed + Math.sin(age * wobble + enemy.origin * 6) * Math.min(14, age * 5);
      enemy.x = width * (.065 + .87 * enemy.origin) + Math.sin(age * (enemy.type === 4 ? 3.4 : 2) + enemy.origin * 5) * sway * (enemy.type === 4 ? 1.35 : 1);
      enemy.x = Math.max(22, Math.min(width - 22, enemy.x));
      for (const shot of shots) {
        if (shot.hit || !near(shot.x, shot.y, enemy.x, enemy.y, enemy.radius)) continue;
        shot.hit = true;
        enemy.hp--;
        if (enemy.hp <= 0) {
          score += enemy.score;
          if (score > best) {
            best = score;
            save("neon-best", best);
          }
          hud();
          burst(enemy.x, enemy.y, enemy.color, enemy.type >= 3 ? 24 : 16);
          beep(enemy.type >= 3 ? 180 : 240, 80, .13, .12, "triangle");
          maybeDrop(enemy.x, enemy.y);
          break;
        }
        burst(shot.x, shot.y, enemy.color, 5);
      }
      if (enemy.hp > 0 && (enemy.y > height + 12 || near(enemy.x, enemy.y, playerX, shipY, enemy.radius + 3))) {
        enemy.hp = 0;
        damage();
        if (state !== "playing") return;
      }
    }
    enemies = enemies.filter(enemy => enemy.hp > 0);

    const shooters = enemies.filter(enemy => enemy.y > 25 && enemy.y < shipY - 50);
    if (enemyCooldown <= 0 && shooters.length) {
      const elites = shooters.filter(enemy => enemy.type >= 3);
      const pool = elites.length && Math.random() < .55 ? elites : shooters;
      const shooter = pool[Math.floor(Math.random() * pool.length)];
      const aim = Math.max(-120, Math.min(120, (playerX - shooter.x) * shooter.aim));
      if (shooter.dual) {
        bolts.push({ x: shooter.x - 8, y: shooter.y + 14, dx: aim - 35, heavy: true });
        bolts.push({ x: shooter.x + 8, y: shooter.y + 14, dx: aim + 35, heavy: true });
      } else {
        bolts.push({ x: shooter.x, y: shooter.y + 12, dx: aim, heavy: shooter.type >= 4 });
      }
      enemyCooldown = Math.max(.28, 1.12 - wave * .08 - (shooter.type >= 3 ? .08 : 0));
    }
    for (const bolt of bolts) {
      bolt.x += bolt.dx * dt * tempo;
      bolt.y += Math.min(300, (bolt.heavy ? 175 : 150) + wave * 11) * dt * tempo;
      if (near(bolt.x, bolt.y, playerX, shipY, bolt.heavy ? 15 : 13)) {
        bolt.hit = true;
        damage();
        if (state !== "playing") return;
      }
    }
    bolts = bolts.filter(bolt => bolt.y < height + 10 && !bolt.hit);

    if (enemies.length === 0 && (nextWave += dt) >= 1.05) {
      wave++;
      bolts = [];
      beginWave();
      beep(430, 760, .2, .14, "triangle");
    }
  }

  function drawPickup(pickup) {
    const meta = powerMeta[pickup.type];
    const y = pickup.y + Math.sin(pickup.bob) * 3;
    ctx.fillStyle = meta.color + "55";
    ctx.fillRect(Math.round(pickup.x - 11), Math.round(y - 11), 22, 22);
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(pickup.x - 11) + .5, Math.round(y - 11) + .5, 21, 21);
    ctx.fillStyle = meta.color;
    ctx.font = "14px Space Mono, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(meta.glyph, pickup.x, y + 1);
  }

  function render(time) {
    ctx.drawImage(background, 0, 0);
    if (mode !== "solo") {
      if (window.NeonDuel && window.NeonDuel.render(ctx, width, height, time)) return;
      if (state === "menu" || mode === "duel") {
        sprite(ship, width * .5, height - 41, 3, colors[1]);
        sprite(ship, width * .5, 60, 3, colors[2]);
      }
      return;
    }
    if (state === "menu") {
      sprite(drones[0], width * .14, 111, 3, colors[1]);
      sprite(drones[3], width * .82, 98, 4, colors[4]);
      sprite(drones[4], width * .91, 146, 3, colors[5]);
      if (width > 620) sprite(drones[2], width * .23, 151, 3, colors[3]);
      sprite(ship, width * .5, height - 41, 3, colors[1]);
      return;
    }

    for (const enemy of enemies) {
      if (enemy.y <= -16) continue;
      sprite(drones[enemy.type], enemy.x, enemy.y, enemy.scale, enemy.color);
      if (enemy.maxHp > 1 && enemy.hp < enemy.maxHp) {
        const widthBar = 18 + enemy.maxHp * 3;
        const left = Math.round(enemy.x - widthBar / 2);
        const top = Math.round(enemy.y - enemy.scale * 7);
        ctx.fillStyle = "#1a1730";
        ctx.fillRect(left, top, widthBar, 3);
        ctx.fillStyle = enemy.color;
        ctx.fillRect(left, top, Math.round(widthBar * enemy.hp / enemy.maxHp), 3);
      }
    }
    for (const pickup of pickups) drawPickup(pickup);
    for (const shot of shots) {
      if (shot.hit) continue;
      ctx.fillStyle = boostTime > 0 ? colors[3] : colors[0];
      ctx.fillRect(Math.round(shot.x - 2), Math.round(shot.y - 8), 4, 16);
      ctx.fillStyle = "#e7fff3";
      ctx.fillRect(Math.round(shot.x - 1), Math.round(shot.y - 8), 2, 7);
    }
    for (const bolt of bolts) {
      if (bolt.hit) continue;
      ctx.fillStyle = bolt.heavy ? colors[4] : colors[1];
      ctx.fillRect(Math.round(bolt.x - (bolt.heavy ? 3 : 2)), Math.round(bolt.y - 5), bolt.heavy ? 6 : 4, bolt.heavy ? 12 : 10);
    }
    for (const particle of particles) {
      ctx.globalAlpha = Math.min(1, particle.ttl * 3);
      ctx.fillStyle = particle.color;
      ctx.fillRect(Math.round(particle.x), Math.round(particle.y), 3, 3);
    }
    ctx.globalAlpha = 1;
    if (lives > 0 && (invulnerable <= 0 || shieldTime > 0 || Math.floor(invulnerable * 13) % 2 === 0)) {
      if (shieldTime > 0) {
        ctx.strokeStyle = powerMeta.shield.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = .55 + .35 * Math.sin(time / 90);
        ctx.beginPath();
        ctx.arc(playerX, shipY, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (slowTime > 0) {
        ctx.strokeStyle = powerMeta.slow.color;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = .4 + .25 * Math.sin(time / 120);
        ctx.beginPath();
        ctx.arc(playerX, shipY, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      sprite(ship, playerX, shipY, 3, boostTime > 0 ? colors[3] : colors[1]);
      ctx.fillStyle = colors[Math.floor(time / 75) % 2];
      ctx.fillRect(Math.round(playerX - 2), shipY + 17, 4, 4 + Math.floor(time / 75) % 4);
    }
  }

  document.addEventListener("gesturestart", event => event.preventDefault());
  document.addEventListener("gesturechange", event => event.preventDefault());
  document.addEventListener("dblclick", event => event.preventDefault());
  document.addEventListener("touchmove", event => {
    if (event.touches.length > 1) event.preventDefault();
  }, { passive: false });

  const keyControls = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "fire" };
  boardOpen.addEventListener("click", () => {
    openBoard().catch(() => {});
  });

  window.addEventListener("keydown", event => {
    if (byId("install-dialog").open || boardDialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target === nickInput || (event.target && event.target.closest && event.target.closest(".nick-form"))) return;
    if (event.code === "Escape") {
      event.preventDefault();
      if (!event.repeat) togglePause();
      return;
    }
    if (state !== "playing" || !keyControls[event.code]) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => { if (mode === "solo" && state === "playing") togglePause(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && mode === "solo" && state === "playing") togglePause();
  });

  function drag(event) {
    const box = canvas.getBoundingClientRect();
    steerTo((event.clientX - box.left) * width / box.width);
  }

  canvas.addEventListener("pointerdown", event => {
    if (state !== "playing" || event.pointerType === "mouse" || dragId !== null) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    dragId = event.pointerId;
    drag(event);
    pointers.set(event.pointerId, "fire");
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerId === dragId) drag(event);
  });
  canvas.addEventListener("lostpointercapture", event => {
    if (event.pointerId !== dragId) return;
    dragId = null;
    pointers.delete(event.pointerId);
  });

  function armAudioFromGesture() {
    if (muted) return;
    unlockAudio();
    beep(520, 700, .05, .05, "triangle");
  }

  play.addEventListener("pointerdown", armAudioFromGesture);
  nickSave.addEventListener("pointerdown", armAudioFromGesture);
  canvas.addEventListener("pointerdown", () => {
    if (!muted) unlockAudio();
  }, { capture: true });

  play.addEventListener("click", () => {
    armAudioFromGesture();
    if (mode !== "solo") return;
    if (!nickname) {
      syncPilotUI("edit");
      nickInput.focus();
      return;
    }
    if (state === "paused") togglePause();
    else start();
  });
  nickForm.addEventListener("submit", event => {
    event.preventDefault();
    armAudioFromGesture();
    persistNick(nickInput.value).then(ok => {
      if (!ok) {
        nickInput.setCustomValidity("Minimaal 2 tekens");
        nickInput.reportValidity();
        nickInput.setCustomValidity("");
        return;
      }
      nickForm.hidden = true;
      if (window.NeonDuel && window.NeonDuel.joinPending) {
        window.NeonDuel.joinPending();
        if (mode !== "solo") return;
      }
      const pending = new URLSearchParams(location.search).get("duel");
      if (pending && window.NeonDuel && window.NeonDuel.bootFromQuery) {
        window.NeonDuel.bootFromQuery();
        return;
      }
      play.hidden = false;
      if (byId("duel")) byId("duel").hidden = false;
      if (state === "paused") togglePause();
      else if (state === "menu") start();
      else if (state === "over") start();
      else syncPilotUI("ready");
    });
  });
  nickEdit.addEventListener("click", () => {
    if (state !== "menu") return;
    syncPilotUI("edit");
    nickInput.focus();
  });
  pause.addEventListener("click", togglePause);
  sound.addEventListener("click", () => {
    muted = !muted;
    save("neon-audio-muted", muted ? "1" : "0");
    updateSoundButton();
    if (!muted) {
      unlockAudio();
      primeAudio();
      beep(470, 610, .14, .18, "triangle");
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !muted) unlockAudio();
  });

  let installPrompt;
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener("appinstalled", () => { install.hidden = true; });
  if (navigator.standalone) install.hidden = true;
  install.addEventListener("click", () => {
    if (state === "playing") togglePause();
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      prompt.prompt().catch(() => byId("install-dialog").showModal());
    } else {
      byId("install-dialog").showModal();
    }
  });

  if ("serviceWorker" in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });
    navigator.serviceWorker.register("./sw.js")
      .then(registration => {
        registration.update().catch(() => {});
        setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
        return navigator.serviceWorker.ready;
      })
      .then(() => { byId("offline").hidden = false; })
      .catch(error => console.warn("Offline spelen kon niet worden ingeschakeld.", error));
  }
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
    install.hidden = true;
  }

  function frame(time) {
    const dt = Math.min(.04, (time - lastFrame) / 1000);
    lastFrame = time;
    if (mode !== "solo") {
      if (window.NeonDuel) window.NeonDuel.onFrame(dt);
    } else if (state === "playing") {
      update(dt);
    }
    render(time);
    requestAnimationFrame(frame);
  }

  window.NeonSector = {
    apiBase: () => apiBase,
    getNickname: () => nickname,
    promptNickname: () => {
      syncPilotUI("edit");
      nickInput.focus({ preventScroll: true });
    },
    setMode: next => {
      mode = next;
      if (next === "duel" || next === "duel-play") {
        state = next === "duel-play" ? "playing" : "menu";
        clearInput();
        enemies = [];
        shots = [];
        bolts = [];
        particles = [];
        pickups = [];
        pause.disabled = true;
      }
      setState(state);
    },
    isDuelMode: () => mode === "duel" || mode === "duel-play",
    isDuelPlaying: () => mode === "duel-play",
    returnToMenu: () => {
      mode = "solo";
      notice.textContent = "";
      setState("menu");
    }
  };

  hud();
  updateSoundButton();
  resize();
  new ResizeObserver(resize).observe(arena);
  requestAnimationFrame(frame);

  loadValue("neon-nick", "").then(async value => {
    nickname = normalizeNick(typeof value === "string" ? value : "");
    if (!nickname) nickname = normalizeNick(stored("neon-nick") || "");
    if (nickname) await saveValue("neon-nick", nickname);
    const savedBoard = await loadValue("neon-board", []);
    board = Array.isArray(savedBoard) ? savedBoard : [];
    if (!board.length) {
      try {
        const legacy = JSON.parse(stored("neon-board") || "[]");
        if (Array.isArray(legacy)) board = legacy;
      } catch { /* ignore broken legacy data */ }
    }
    if (!best) {
      const personal = board.find(entry => entry.name.toLowerCase() === nickname.toLowerCase());
      if (personal) best = personal.score;
    }
    hud();
    setState("menu");
    refreshBoard().catch(() => {});
    if (window.NeonDuel && window.NeonDuel.bootFromQuery) {
      requestAnimationFrame(() => window.NeonDuel.bootFromQuery());
    }
  });
})();
