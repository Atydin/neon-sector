(function () {
  const byId = id => document.getElementById(id);
  const canvas = byId("game");
  const overlay = byId("overlay");
  const play = byId("play");
  const playLabel = byId("play-label");
  const notice = byId("notice");
  const duelBtn = byId("duel");
  const duelLeave = byId("duel-leave");
  const duelCopy = byId("duel-copy");
  const duelReady = byId("duel-ready");
  const duelPanel = byId("duel-panel");
  const duelCodeEl = byId("duel-code");
  const duelLinkEl = byId("duel-link");
  const duelStatus = byId("duel-status");
  const duelHp = byId("duel-hp");

  if (!duelBtn || !window.NeonSector) return;

  const colors = ["#ffffff", "#63e7ff", "#ff5ec8", "#ffe566", "#9d7bff", "#ff8f5a"];
  const ship = [
    "0010100",
    "0111110",
    "1111111",
    "1100011",
    "0111110"
  ];

  let socket = null;
  let slot = null;
  let code = null;
  let arena = { w: 400, h: 700 };
  let phase = "idle";
  let remoteState = null;
  let input = { left: false, right: false, fire: false };
  let inputTimer = 0;
  let keys = new Set();
  let dragId = null;
  let lastError = "";

  function apiBase() {
    return window.NeonSector.apiBase();
  }

  function wsUrl() {
    const base = apiBase();
    if (!base) {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      return `${proto}//${location.host}/duel`;
    }
    const url = new URL(base);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = "/duel";
    url.search = "";
    url.hash = "";
    return url.toString();
  }

  function shareUrl(roomCode) {
    const url = new URL(location.href);
    url.searchParams.set("duel", roomCode);
    url.hash = "";
    return url.toString();
  }

  function showPanel(show) {
    if (duelPanel) duelPanel.hidden = !show;
    if (duelLeave) duelLeave.hidden = !show;
    if (duelReady) duelReady.hidden = !show;
    if (duelCopy) duelCopy.hidden = !show;
    if (duelHp) duelHp.hidden = !show;
  }

  function setLobbyUi() {
    const neon = window.NeonSector;
    neon.setMode("duel");
    overlay.hidden = false;
    play.hidden = true;
    byId("nick-form").hidden = true;
    byId("nick-edit").hidden = true;
    byId("eyebrow").textContent = "LIVE DUEL";
    byId("title").classList.add("compact");
    byId("title").textContent = "1v1 ARENA";
    byId("intro").textContent = lastError || "Deel de link. Jij onderaan, je tegenstander bovenaan. Eerste met 3 treffers wint.";
    showPanel(true);
    if (duelCodeEl) duelCodeEl.textContent = code || "----";
    if (duelLinkEl) duelLinkEl.textContent = code ? shareUrl(code) : "";
    updateReadyLabel();
    updateStatus();
    updateHpHud();
  }

  function updateReadyLabel() {
    if (!duelReady || !remoteState) {
      if (duelReady) duelReady.textContent = "Klaar";
      return;
    }
    const me = remoteState.players?.find(p => p.slot === slot);
    duelReady.textContent = me?.ready ? "Wachten op tegenstander…" : "Ik ben klaar";
    duelReady.disabled = Boolean(me?.ready) && remoteState.phase === "lobby";
  }

  function updateStatus() {
    if (!duelStatus) return;
    if (!remoteState) {
      duelStatus.textContent = lastError || "Verbinden…";
      return;
    }
    const players = remoteState.players || [];
    const names = players.map(p => p.name + (p.ready ? " ✓" : "")).join(" vs ");
    if (remoteState.phase === "lobby") {
      duelStatus.textContent = players.length < 2
        ? "Wachten tot je vriend de link opent…"
        : `Lobby: ${names}`;
    } else if (remoteState.phase === "countdown") {
      duelStatus.textContent = `Start over ${remoteState.countdown}…`;
    } else if (remoteState.phase === "playing") {
      duelStatus.textContent = `${names} · vecht!`;
    } else if (remoteState.phase === "ended") {
      const winner = players.find(p => p.slot === remoteState.winner);
      const youWin = remoteState.winner === slot;
      const why = remoteState.reason === "disconnect" ? " (tegenstander weg)" : "";
      duelStatus.textContent = (youWin ? "Jij wint" : (winner ? winner.name + " wint" : "Einde")) + why;
    } else {
      duelStatus.textContent = names || "Duel";
    }
  }

  function updateHpHud() {
    if (!duelHp || !remoteState) {
      if (duelHp) duelHp.textContent = "";
      return;
    }
    const a = remoteState.players?.find(p => p.slot === 0);
    const b = remoteState.players?.find(p => p.slot === 1);
    const hearts = hp => "♥".repeat(Math.max(0, hp || 0)) || "—";
    duelHp.textContent = `${a?.name || "P1"} ${hearts(a?.hp)}  ·  ${b?.name || "P2"} ${hearts(b?.hp)}`;
  }

  function closeSocket() {
    if (socket) {
      try { socket.close(); } catch { /* ignore */ }
    }
    socket = null;
  }

  function leaveDuel(backToMenu = true) {
    phase = "idle";
    code = null;
    slot = null;
    remoteState = null;
    lastError = "";
    input = { left: false, right: false, fire: false };
    keys.clear();
    showPanel(false);
    notice.textContent = "";
    closeSocket();
    const url = new URL(location.href);
    if (url.searchParams.has("duel")) {
      url.searchParams.delete("duel");
      history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
    if (backToMenu) window.NeonSector.returnToMenu();
  }

  function connect(onOpen) {
    closeSocket();
    lastError = "";
    const url = wsUrl();
    socket = new WebSocket(url);
    socket.addEventListener("open", () => onOpen(socket));
    socket.addEventListener("message", event => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.type === "error") {
        lastError = msg.error || "Duel-fout";
        if (phase === "idle" || phase === "connecting") {
          setLobbyUi();
        } else {
          updateStatus();
          byId("intro").textContent = lastError;
        }
        return;
      }
      if (msg.type === "joined") {
        code = msg.code;
        slot = msg.slot;
        if (msg.arena) arena = msg.arena;
        phase = "lobby";
        setLobbyUi();
        return;
      }
      if (msg.type === "state") {
        remoteState = msg;
        phase = msg.phase;
        if (msg.phase === "playing" || msg.phase === "countdown") {
          overlay.hidden = true;
          window.NeonSector.setMode("duel-play");
          if (msg.phase === "countdown") notice.textContent = String(msg.countdown || "");
          else notice.textContent = "";
        } else {
          setLobbyUi();
          if (msg.phase === "ended") {
            overlay.hidden = false;
            play.hidden = false;
            playLabel.textContent = "Opnieuw klaarzetten";
          }
        }
        updateReadyLabel();
        updateStatus();
        updateHpHud();
        return;
      }
      if (msg.type === "left") leaveDuel(true);
    });
    socket.addEventListener("close", () => {
      if (phase === "idle") return;
      lastError = "Verbinding verbroken.";
      phase = "idle";
      showPanel(true);
      overlay.hidden = false;
      byId("intro").textContent = lastError;
      duelStatus.textContent = lastError;
    });
    socket.addEventListener("error", () => {
      lastError = "Kon niet verbinden met de duel-server.";
    });
  }

  function ensureNick() {
    const nick = window.NeonSector.getNickname();
    if (nick) return nick;
    window.NeonSector.promptNickname();
    return "";
  }

  function createDuel() {
    const nick = ensureNick();
    if (!nick) return;
    phase = "connecting";
    setLobbyUi();
    duelStatus.textContent = "Room maken…";
    connect(ws => ws.send(JSON.stringify({ type: "create", name: nick })));
  }

  function joinDuel(roomCode) {
    const nick = ensureNick();
    if (!nick) {
      pendingJoin = roomCode;
      return;
    }
    pendingJoin = null;
    phase = "connecting";
    code = String(roomCode || "").toUpperCase();
    setLobbyUi();
    duelStatus.textContent = "Joinen…";
    connect(ws => ws.send(JSON.stringify({ type: "join", code, name: nick })));
  }

  let pendingJoin = null;

  function sendInput() {
    if (!socket || socket.readyState !== 1) return;
    if (phase !== "playing" && phase !== "countdown") return;
    socket.send(JSON.stringify({ type: "input", ...input }));
  }

  function sprite(ctx, pattern, x, y, scale, primary, flip) {
    const h = pattern.length * scale;
    const w = pattern[0].length * scale;
    for (let row = 0; row < pattern.length; row++) {
      for (let col = 0; col < pattern[row].length; col++) {
        if (pattern[row][col] !== "1") continue;
        const drawRow = flip ? pattern.length - 1 - row : row;
        ctx.fillStyle = primary;
        ctx.fillRect(Math.round(x - w / 2 + col * scale), Math.round(y - h / 2 + drawRow * scale), scale, scale);
      }
    }
  }

  function renderDuel(ctx, width, height, time) {
    if (!remoteState || (phase !== "playing" && phase !== "countdown" && phase !== "ended")) return false;
    const sx = width / arena.w;
    const sy = height / arena.h;
    ctx.save();
    ctx.scale(sx, sy);

    for (const shot of remoteState.shots || []) {
      ctx.fillStyle = shot.owner === 0 ? colors[1] : colors[2];
      ctx.fillRect(shot.x - 2, shot.y - 6, 4, 12);
    }

    for (const player of remoteState.players || []) {
      const mine = player.slot === slot;
      const flash = player.invuln && Math.floor(time / 60) % 2 === 0;
      if (flash) continue;
      const color = player.slot === 0 ? colors[1] : colors[2];
      sprite(ctx, ship, player.x, player.y, 3, color, player.slot === 1);
      if (mine) {
        ctx.strokeStyle = "#ffffff55";
        ctx.strokeRect(player.x - 18, player.y - 18, 36, 36);
      }
    }
    ctx.restore();
    return true;
  }

  function syncInputFromKeys() {
    input.left = keys.has("ArrowLeft") || keys.has("KeyA");
    input.right = keys.has("ArrowRight") || keys.has("KeyD");
    input.fire = keys.has("Space") || keys.has("PointerFire");
  }

  function onFrame(dt) {
    if (phase !== "playing" && phase !== "countdown") return;
    syncInputFromKeys();
    inputTimer += dt;
    if (inputTimer >= 1 / 30) {
      inputTimer = 0;
      sendInput();
    }
  }

  duelBtn.addEventListener("click", () => {
    if (!ensureNick()) return;
    createDuel();
  });

  duelReady?.addEventListener("click", () => {
    if (!socket || socket.readyState !== 1) return;
    const nick = window.NeonSector.getNickname();
    socket.send(JSON.stringify({ type: "ready", name: nick }));
  });

  duelLeave?.addEventListener("click", () => {
    if (socket && socket.readyState === 1) socket.send(JSON.stringify({ type: "leave" }));
    leaveDuel(true);
  });

  duelCopy?.addEventListener("click", async () => {
    if (!code) return;
    const link = shareUrl(code);
    try {
      await navigator.clipboard.writeText(link);
      duelStatus.textContent = "Link gekopieerd.";
    } catch {
      duelStatus.textContent = link;
    }
  });

  play.addEventListener("click", () => {
    if (!window.NeonSector.isDuelMode()) return;
    if (phase === "ended" && socket && socket.readyState === 1) {
      socket.send(JSON.stringify({ type: "ready", name: window.NeonSector.getNickname() }));
    }
  });

  window.addEventListener("keydown", event => {
    if (!window.NeonSector.isDuelMode()) return;
    if (event.target && event.target.closest && event.target.closest(".nick-form")) return;
    if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "Space"].includes(event.code)) {
      event.preventDefault();
      keys.add(event.code);
      syncInputFromKeys();
      sendInput();
    }
  });
  window.addEventListener("keyup", event => {
    if (!window.NeonSector.isDuelMode()) return;
    keys.delete(event.code);
    syncInputFromKeys();
    sendInput();
  });

  canvas.addEventListener("pointerdown", event => {
    if (!window.NeonSector.isDuelPlaying()) return;
    if (event.pointerType === "mouse" || dragId !== null) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    dragId = event.pointerId;
    keys.add("PointerFire");
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) * arena.w / box.width;
    const me = remoteState?.players?.find(p => p.slot === slot);
    if (me) {
      input.left = x < me.x - 8;
      input.right = x > me.x + 8;
      input.fire = true;
      sendInput();
    }
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerId !== dragId || !window.NeonSector.isDuelPlaying()) return;
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) * arena.w / box.width;
    const me = remoteState?.players?.find(p => p.slot === slot);
    if (!me) return;
    input.left = x < me.x - 8;
    input.right = x > me.x + 8;
    input.fire = true;
    sendInput();
  });
  canvas.addEventListener("lostpointercapture", event => {
    if (event.pointerId !== dragId) return;
    dragId = null;
    keys.delete("PointerFire");
    input.left = false;
    input.right = false;
    input.fire = false;
    sendInput();
  });

  window.NeonDuel = {
    render: renderDuel,
    onFrame,
    isActive: () => phase !== "idle",
    joinPending: () => {
      if (pendingJoin && window.NeonSector.getNickname()) joinDuel(pendingJoin);
    },
    bootFromQuery: () => {
      const room = new URLSearchParams(location.search).get("duel");
      if (room) joinDuel(room);
    }
  };
})();
