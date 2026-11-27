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
  const inventoryButtons = Array.from(document.querySelectorAll("[data-power]"));
  const height = 500;
  const shipY = height - 43;
  const colors = ["#71ffcc", "#fa77c1", "#a590ff", "#ffbe78"];
  const powerMeta = {
    life: { label: "Leven", color: "#fa77c1", glyph: "♥" },
    boost: { label: "Booster", color: "#ffbe78", glyph: "ϟ" },
    shield: { label: "Schild", color: "#80deff", glyph: "⬡" }
  };
  const powerKeys = { Digit1: "life", Numpad1: "life", Digit2: "boost", Numpad2: "boost", Digit3: "shield", Numpad3: "shield" };
  const ship = [
    "     w     ", "    wmw    ", "    mmm    ", "   mmBmm   ",
    "   mBBBm   ", "  mmmmmmm  ", " mmmpppmmm ",
    "mmmmpppmmmm", "mmm mmm mmm", "p   www   p", "    p p    "
  ];
  const drones = [
    ["  p     p  ", "   p   p   ", "  ppppppp  ", " pppwppwpp ", "ppppppppppp", "p ppppppp p", "p p     p p", "   pp pp   "],
    ["    ppp    ", "  ppppppp  ", " ppwpppwpp ", "ppppppppppp", " ppppppppp ", "p  ppppp  p", "pp       pp"],
    ["  p     p  ", " pp ppp pp ", "ppppppppppp", "ppwpppppwpp", "ppppppppppp", "   ppppp   ", "    p p    "]
  ];

  function stored(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, value); } catch { /* Storage is optional. */ }
  }

  let width = 980;
  let state = "menu";
  let score = 0;
  let best = Math.max(0, Number(stored("neon-best")) || 0);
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
  let enemies = [];
  let shots = [];
  let bolts = [];
  let particles = [];
  let pickups = [];
  let bag = { life: 0, boost: 0, shield: 0 };
  let lastFrame = 0;
  let muted = stored("neon-sound") !== "on";
  let audio;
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

  function syncInventory() {
    for (const button of inventoryButtons) {
      const type = button.dataset.power;
      const count = bag[type] || 0;
      const ready = count > 0 && state === "playing";
      const active = (type === "boost" && boostTime > 0) || (type === "shield" && shieldTime > 0);
      button.disabled = !ready;
      button.dataset.ready = String(ready);
      button.dataset.active = String(active);
      button.querySelector(".power-count").textContent = String(count);
      button.setAttribute("aria-label", powerMeta[type].label + ": " + count + " bewaard" + (active ? ", actief" : ""));
    }
  }

  function hud() {
    byId("score").textContent = String(score).padStart(6, "0");
    byId("best").textContent = String(best).padStart(6, "0");
    byId("wave").textContent = String(wave).padStart(2, "0");
    const shown = Math.max(3, Math.min(5, lives));
    byId("lives").textContent = Array.from({ length: shown }, (_, i) => i < lives ? "♥" : "♡").join(" ");
    byId("lives").setAttribute("aria-label", lives === 1 ? "1 leven" : lives + " levens");
    syncInventory();
  }

  function updateSoundButton() {
    sound.setAttribute("aria-pressed", String(!muted));
    sound.setAttribute("aria-label", muted ? "Geluid aanzetten" : "Geluid uitzetten");
    sound.title = muted ? "Geluid aanzetten" : "Geluid uitzetten";
  }

  function unlockAudio() {
    if (muted || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume().catch(() => {});
  }

  function beep(from, to, duration, volume, type = "square") {
    if (muted || !audio || audio.state !== "running") return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function clearInput() {
    keys.clear();
    pointers.clear();
    dragId = null;
  }

  function setState(next) {
    state = next;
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
      byId("intro").textContent = next === "paused" ? "Klaar om verder te gaan?" : "Score " + score + " · Golf " + wave;
      byId("play-label").textContent = next === "paused" ? "Verder spelen" : "Speel opnieuw";
      play.focus({ preventScroll: true });
    }
    syncInventory();
  }

  function beginWave() {
    waveTime = 0;
    waveDelay = .75;
    enemyCooldown = 1.35;
    nextWave = 0;
    notice.textContent = "GOLF " + String(wave).padStart(2, "0");
    const rows = Math.min(4, 2 + Math.floor((wave - 1) / 2));
    const columns = Math.min(8, 5 + wave);
    enemies = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const type = (row + Math.floor((wave - 1) / 2)) % drones.length;
        enemies.push({
          x: 0, y: -30, origin: (column + .5) / columns,
          spawn: row * .44 + column * .06,
          type, hp: type === 2 ? 2 : 1
        });
      }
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
    playerX = width / 2;
    shots = [];
    bolts = [];
    particles = [];
    pickups = [];
    bag = { life: 0, boost: 0, shield: 0 };
    clearInput();
    setState("playing");
    beginWave();
    beep(270, 570, .17, .035, "triangle");
  }

  function togglePause() {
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
    return Math.min(.42, .08 + wave * .035);
  }

  function maybeDrop(x, y) {
    if (Math.random() > dropChance()) return;
    const roll = Math.random();
    const type = roll < .34 ? "life" : roll < .67 ? "boost" : "shield";
    pickups.push({ x, y, type, bob: Math.random() * Math.PI * 2 });
  }

  function collectPickup(pickup) {
    if (bag[pickup.type] >= 3) {
      score += 50;
      if (score > best) {
        best = score;
        save("neon-best", best);
      }
    } else {
      bag[pickup.type]++;
    }
    burst(pickup.x, pickup.y, powerMeta[pickup.type].color, 10);
    beep(620, 920, .12, .04, "triangle");
    hud();
  }

  function usePower(type) {
    if (state !== "playing" || bag[type] < 1) return false;
    if (type === "life") {
      if (lives >= 5) return false;
      bag.life--;
      lives++;
      burst(playerX, shipY, powerMeta.life.color, 14);
      beep(360, 720, .16, .05, "triangle");
      hud();
      return true;
    }
    if (type === "boost") {
      bag.boost--;
      boostTime = Math.max(boostTime, 7.5);
      fireCooldown = 0;
      beep(480, 880, .14, .05, "square");
      hud();
      return true;
    }
    if (type === "shield") {
      bag.shield--;
      shieldTime = Math.max(shieldTime, 5.5);
      invulnerable = Math.max(invulnerable, shieldTime);
      beep(300, 540, .18, .045, "triangle");
      hud();
      return true;
    }
    return false;
  }

  function damage() {
    if (invulnerable > 0 || shieldTime > 0) {
      if (shieldTime > 0) {
        shieldTime = 0;
        invulnerable = .7;
        burst(playerX, shipY, powerMeta.shield.color, 18);
        beep(180, 90, .18, .06, "sawtooth");
        syncInventory();
      }
      return;
    }
    lives--;
    invulnerable = 1.35;
    burst(playerX, shipY, colors[3], 22);
    beep(140, 39, .32, .09, "sawtooth");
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
    const interval = boostTime > 0 ? .08 : .15;
    if (fireCooldown > 0) return;
    if (boostTime > 0) {
      shots.push({ x: playerX - 10, y: shipY - 16 });
      shots.push({ x: playerX, y: shipY - 22 });
      shots.push({ x: playerX + 10, y: shipY - 16 });
    } else {
      shots.push({ x: playerX, y: shipY - 19 });
    }
    fireCooldown = interval;
    beep(520, 260, .08, boostTime > 0 ? .034 : .026);
  }

  function update(dt) {
    invulnerable -= dt;
    fireCooldown -= dt;
    if (boostTime > 0) {
      boostTime = Math.max(0, boostTime - dt);
      if (boostTime === 0) syncInventory();
    }
    if (shieldTime > 0) {
      shieldTime = Math.max(0, shieldTime - dt);
      invulnerable = Math.max(invulnerable, shieldTime);
      if (shieldTime === 0) syncInventory();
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
      pickup.y += 78 * dt;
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

    waveTime += dt;
    enemyCooldown -= dt;
    const descent = Math.min(77, 26 + (wave - 1) * 4);
    const sway = Math.min(width * .07, 42);
    for (const enemy of enemies) {
      const age = waveTime - enemy.spawn;
      if (age < 0) continue;
      enemy.y = -19 + age * descent + Math.sin(age * 2 + enemy.origin * 6) * Math.min(12, age * 5);
      enemy.x = width * (.065 + .87 * enemy.origin) + Math.sin(age * 2 + enemy.origin * 5) * sway;
      enemy.x = Math.max(19, Math.min(width - 19, enemy.x));
      for (const shot of shots) {
        if (shot.hit || !near(shot.x, shot.y, enemy.x, enemy.y, 19)) continue;
        shot.hit = true;
        enemy.hp--;
        if (enemy.hp <= 0) {
          score += 100 + enemy.type * 50;
          if (score > best) {
            best = score;
            save("neon-best", best);
          }
          hud();
          burst(enemy.x, enemy.y, colors[enemy.type + 1], 16);
          beep(240, 80, .13, .047, "triangle");
          maybeDrop(enemy.x, enemy.y);
          break;
        }
        burst(shot.x, shot.y, colors[3], 5);
      }
      if (enemy.hp > 0 && (enemy.y > height + 12 || near(enemy.x, enemy.y, playerX, shipY, 22))) {
        enemy.hp = 0;
        damage();
        if (state !== "playing") return;
      }
    }
    enemies = enemies.filter(enemy => enemy.hp > 0);

    const shooters = enemies.filter(enemy => enemy.y > 25 && enemy.y < shipY - 50);
    if (enemyCooldown <= 0 && shooters.length) {
      const shooter = shooters[Math.floor(Math.random() * shooters.length)];
      bolts.push({ x: shooter.x, y: shooter.y + 12, dx: Math.max(-90, Math.min(90, (playerX - shooter.x) * .55)) });
      enemyCooldown = Math.max(.35, 1.15 - wave * .085);
    }
    for (const bolt of bolts) {
      bolt.x += bolt.dx * dt;
      bolt.y += Math.min(270, 150 + wave * 10) * dt;
      if (near(bolt.x, bolt.y, playerX, shipY, 13)) {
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
      beep(430, 760, .2, .055, "triangle");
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
    if (state === "menu") {
      sprite(drones[0], width * .14, 111, 3, colors[1]);
      sprite(drones[1], width * .82, 102, 3, colors[2]);
      sprite(drones[2], width * .91, 146, 3, colors[3]);
      if (width > 620) sprite(drones[1], width * .23, 151, 2, colors[2]);
      sprite(ship, width * .5, height - 41, 3, colors[1]);
      return;
    }

    for (const enemy of enemies) {
      if (enemy.y > -16) sprite(drones[enemy.type], enemy.x, enemy.y, 3, colors[enemy.type + 1]);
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
      ctx.fillStyle = colors[1];
      ctx.fillRect(Math.round(bolt.x - 2), Math.round(bolt.y - 5), 4, 10);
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
  window.addEventListener("keydown", event => {
    if (byId("install-dialog").open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === "Escape") {
      event.preventDefault();
      if (!event.repeat) togglePause();
      return;
    }
    if (powerKeys[event.code]) {
      if (state === "playing" && !event.repeat) {
        event.preventDefault();
        usePower(powerKeys[event.code]);
      }
      return;
    }
    if (state !== "playing" || !keyControls[event.code]) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => { if (state === "playing") togglePause(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") togglePause();
  });

  for (const button of inventoryButtons) {
    button.addEventListener("click", () => {
      unlockAudio();
      usePower(button.dataset.power);
    });
  }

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

  play.addEventListener("click", () => {
    unlockAudio();
    if (state === "paused") togglePause();
    else start();
  });
  pause.addEventListener("click", togglePause);
  sound.addEventListener("click", () => {
    muted = !muted;
    save("neon-sound", muted ? "off" : "on");
    updateSoundButton();
    unlockAudio();
    beep(470, 610, .12, .05, "triangle");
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
    navigator.serviceWorker.register("./sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(() => { byId("offline").hidden = false; })
      .catch(error => console.warn("Offline spelen kon niet worden ingeschakeld.", error));
  }

  function frame(time) {
    const dt = Math.min(.04, (time - lastFrame) / 1000);
    lastFrame = time;
    if (state === "playing") update(dt);
    render(time);
    requestAnimationFrame(frame);
  }

  hud();
  updateSoundButton();
  resize();
  new ResizeObserver(resize).observe(arena);
  requestAnimationFrame(frame);
})();
