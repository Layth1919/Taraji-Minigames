/**
 * Football Bingo — page du jeu
 *
 *   game.html    Quick Play : grille et joueurs différents à chaque partie
 *   daily.html   Daily Challenge : même partie pour tout le monde chaque jour,
 *                un seul essai par jour, série de jours, résultat à partager
 *
 * Fichiers attendus à côté : generator.js, players.json, criteres.json,
 * style.css, images/criteres/*.png
 *
 * Paramètres d'URL (Quick Play seulement, utiles pour tester) :
 *   ?seed=abc       rejoue exactement la même partie
 *   ?seconds=3      durée par joueur (1 à 60), 10 par défaut
 */
(function () {
  "use strict";

  // ---------- Réglages (valeurs provisoires, à ajuster) ----------
  const CONFIG = {
    secondsPerPlayer: 10,
    pointsPerBox: 10,          // case remplie
    pointsPerSecondLeft: 1,    // bonus de rapidité : 1 point par seconde restante
    pointsPerLine: 30,         // bonus pour chaque ligne, colonne ou diagonale complète
    wrongPenalty: 5,           // mauvaise case : le joueur est passé (score jamais sous 0)
    nextDelayMs: 700,          // pause avant le joueur suivant
    skipDelayMs: 300,          // pause plus courte quand on passe soi-même un joueur
    endWhenGridFull: true,     // la partie s'arrête dès que les 16 cases sont remplies
  };

  const FB = window.FootballBingo;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const params = new URLSearchParams(location.search);
  const daily = document.body.dataset.mode === "daily" || params.get("mode") === "daily";
  const dayKey = daily ? FB.dailySeed() : null;            // "2026-10-31", heure de Tunisie
  const seed = daily
    ? dayKey
    : (params.get("seed") || Math.random().toString(36).slice(2) + Date.now().toString(36));
  if (!daily) {
    const s = parseInt(params.get("seconds"), 10);
    if (s >= 1 && s <= 60) CONFIG.secondsPerPlayer = s;
  }
  const TOTAL_MS = CONFIG.secondsPerPlayer * 1000;

  // lignes, colonnes et diagonales de la grille 4x4 (positions 0 à 15)
  const LINES = [];
  for (let r = 0; r < 4; r++) LINES.push([0, 1, 2, 3].map((c) => r * 4 + c));
  for (let c = 0; c < 4; c++) LINES.push([0, 1, 2, 3].map((r) => r * 4 + c));
  LINES.push([0, 5, 10, 15], [3, 6, 9, 12]);

  // ---------- Sauvegarde locale du Daily (un essai par jour) ----------
  const STORE_KEY = "footballBingo.daily.v1";

  function readStore() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && s.days) return s;
    } catch (e) { /* stockage indisponible ou vide */ }
    return { days: {} };
  }

  function writeStore(s) {
    try {
      const keys = Object.keys(s.days).sort();
      keys.slice(0, Math.max(0, keys.length - 120)).forEach((k) => delete s.days[k]);   // garde 120 jours
      localStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch (e) { /* tant pis : le jeu marche sans sauvegarde */ }
  }

  // calcul de dates sur des chaînes "AAAA-MM-JJ", sans dépendre du fuseau
  function shiftDay(key, delta) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
  }

  function prettyDay(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
      .format(new Date(Date.UTC(y, m - 1, d)));
  }

  function streakInfo(days, today) {
    const done = new Set(Object.keys(days).filter((k) => days[k].status === "done"));
    let current = 0;
    let d = done.has(today) ? today : shiftDay(today, -1);
    while (done.has(d)) { current++; d = shiftDay(d, -1); }
    let best = 0, run = 0, prev = null;
    [...done].sort().forEach((k) => {
      run = prev && shiftDay(prev, 1) === k ? run + 1 : 1;
      best = Math.max(best, run);
      prev = k;
    });
    return { current, best };
  }

  function secondsToNextGrid() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Tunis", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date());
    const g = (t) => Number(parts.find((p) => p.type === t).value);
    return 86400 - (g("hour") * 3600 + g("minute") * 60 + g("second"));
  }

  const pad = (n) => String(n).padStart(2, "0");
  const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

  // ---------- État ----------
  let game, prepared, byId;
  let phase = "loading";            // loading | ready | playing | between | over
  let idx = -1;                     // joueur courant
  let remaining = TOTAL_MS;
  let lastTick = 0;
  let tickId = null;
  let countdownId = null;
  let filled = new Map();           // position -> nom du joueur placé
  let doneLines = new Set();        // numéros de lignes complètes (voir LINES)
  const stats = { score: 0, wrong: 0, skipped: 0 };
  const tiles = [];

  const dom = {
    mode: $("mode"), date: $("date"), score: $("score"), filled: $("filled"), progress: $("progress"),
    name: $("name"), status: $("status"), grid: $("grid"), pick: $("pick"),
    arc: $("arc"), sec: $("sec"), overlay: $("overlay"), panel: $("panel"), skip: $("skip"),
  };
  dom.mode.textContent = daily ? "Daily Challenge" : "Quick Play";

  function save(status, resolved) {
    if (!daily) return;
    const s = readStore();
    s.days[dayKey] = {
      status, idx, resolved: !!resolved,
      score: stats.score, wrong: stats.wrong, skipped: stats.skipped,
      filled: Object.fromEntries(filled), lines: [...doneLines],
    };
    writeStore(s);
  }

  // ---------- Affichage ----------
  function setStatus(text, kind) {
    dom.status.textContent = text || "";
    dom.status.className = "status" + (kind ? " status--" + kind : "");
  }

  // le bouton Skip n'est actif que pendant qu'un joueur est affiché
  function setPhase(p) {
    phase = p;
    dom.skip.disabled = p !== "playing";
  }

  function updateStats() {
    dom.score.textContent = stats.score;
    dom.filled.textContent = filled.size + "/" + game.grid.length;
    dom.progress.textContent = Math.min(idx + 1, game.players.length) + "/" + game.players.length;
  }

  function updateTimer() {
    const pct = Math.max(0, remaining / TOTAL_MS) * 100;
    dom.arc.style.strokeDasharray = pct + " 100";
    dom.sec.textContent = Math.max(0, Math.ceil(remaining / 1000));
    dom.pick.classList.toggle("is-low", remaining <= 3000 && phase === "playing");
  }

  function buildGrid() {
    dom.grid.textContent = "";
    game.grid.forEach((cell, pos) => {
      const c = byId.get(cell.id);
      const tile = el("button", "tile");
      tile.type = "button";
      tile.title = c.texte;
      tile.setAttribute("aria-label", c.texte);
      tile.dataset.pos = pos;

      const media = el("span", "tile__media" + (c.images.length > 1 ? " tile__media--pair" : ""));
      c.images.forEach((src) => {
        const img = new Image();
        img.src = src;
        img.alt = "";
        img.decoding = "async";
        img.onerror = () => { img.style.display = "none"; };
        media.appendChild(img);
      });
      tile.appendChild(media);
      tile.appendChild(el("span", "tile__name"));
      tile.appendChild(el("span", "tile__label", c.texte));

      tile.addEventListener("click", () => tryPlace(pos));
      tile.addEventListener("animationend", () => tile.classList.remove("is-wrong"));
      dom.grid.appendChild(tile);
      tiles.push(tile);
    });
  }

  function markFilled(pos, name) {
    const tile = tiles[pos];
    tile.classList.add("is-filled");
    tile.querySelector(".tile__name").textContent = name;
    tile.setAttribute("aria-label", game.grid[pos].texte + ": " + name);
  }

  function markLines() {
    doneLines.forEach((i) => LINES[i].forEach((p) => tiles[p].classList.add("is-line")));
  }

  // ---------- Jeu ----------
  function showPlayer() {
    const p = game.players[idx];
    dom.name.textContent = p.nom;
    remaining = TOTAL_MS;
    setPhase("playing");
    setStatus("");
    updateStats();
    updateTimer();
    save("playing", false);
    lastTick = performance.now();
    clearInterval(tickId);
    tickId = setInterval(tick, 100);
  }

  function tick() {
    if (phase !== "playing") return;
    const now = performance.now();
    if (!document.hidden) remaining -= now - lastTick;   // le chrono s'arrête si l'onglet est caché
    lastTick = now;
    if (remaining <= 0) {
      remaining = 0;
      updateTimer();
      timeUp();
    } else {
      updateTimer();
    }
  }

  document.addEventListener("visibilitychange", () => { lastTick = performance.now(); });

  function timeUp() {
    clearInterval(tickId);
    setPhase("between");
    stats.skipped++;
    setStatus("Time's up. Next player.", "bad");
    dom.pick.classList.remove("is-low");
    save("playing", true);
    setTimeout(advance, CONFIG.nextDelayMs);
  }

  function tryPlace(pos) {
    if (phase !== "playing") return;
    const tile = tiles[pos];
    const cell = game.grid[pos];

    if (filled.has(pos)) {
      setStatus("That box is already taken.", "bad");
      shake(tile);
      return;
    }

    const player = game.players[idx];
    if (!byId.get(cell.id).test(player)) {
      // mauvaise case : le joueur est passé automatiquement
      clearInterval(tickId);
      setPhase("between");
      stats.wrong++;
      stats.score = Math.max(0, stats.score - CONFIG.wrongPenalty);
      setStatus("Not this box. Next player." + (CONFIG.wrongPenalty ? " -" + CONFIG.wrongPenalty : ""), "bad");
      dom.pick.classList.remove("is-low");
      shake(tile);
      updateStats();
      save("playing", true);
      setTimeout(advance, CONFIG.nextDelayMs);
      return;
    }

    // bon placement
    clearInterval(tickId);
    setPhase("between");
    const speed = Math.floor(remaining / 1000) * CONFIG.pointsPerSecondLeft;
    let gain = CONFIG.pointsPerBox + speed;
    filled.set(pos, player.nom);
    markFilled(pos, player.nom);

    let newLines = 0;
    LINES.forEach((line, i) => {
      if (!doneLines.has(i) && line.every((p) => filled.has(p))) {
        doneLines.add(i);
        newLines++;
      }
    });
    markLines();
    gain += newLines * CONFIG.pointsPerLine;
    stats.score += gain;

    setStatus(newLines ? "Line complete! +" + gain : "Placed! +" + gain, "ok");
    dom.pick.classList.remove("is-low");
    updateStats();
    save("playing", true);
    setTimeout(advance, CONFIG.nextDelayMs);
  }

  function shake(tile) {
    tile.classList.remove("is-wrong");
    void tile.offsetWidth;            // relance l'animation
    tile.classList.add("is-wrong");
  }

  function skipPlayer() {
    if (phase !== "playing") return;
    clearInterval(tickId);
    setPhase("between");
    stats.skipped++;
    dom.pick.classList.remove("is-low");
    setStatus("Skipped.");
    save("playing", true);
    setTimeout(advance, CONFIG.skipDelayMs);
  }

  dom.skip.addEventListener("click", skipPlayer);

  function advance() {
    idx++;
    const gridFull = filled.size === game.grid.length;
    if (idx >= game.players.length || (CONFIG.endWhenGridFull && gridFull)) {
      idx = Math.min(idx, game.players.length);
      endGame();
    } else {
      showPlayer();
    }
  }

  // ---------- Écrans (départ, reprise, fin, erreur) ----------
  function showPanel(build) {
    clearInterval(countdownId);
    dom.panel.textContent = "";
    build(dom.panel);
    dom.overlay.hidden = false;
    const primary = dom.panel.querySelector("button, a.btn");
    if (primary) primary.focus();
  }

  function button(label, cls, onClick) {
    const b = el("button", "btn " + cls, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  function link(label, cls, href) {
    const a = el("a", "btn " + cls, label);
    a.href = href;
    return a;
  }

  function titleEl(text) {
    const t = el("h2", "panel__title", text);
    t.id = "overlay-title";
    return t;
  }

  function showStart() {
    setPhase("ready");
    dom.name.textContent = "Ready?";
    updateStats();
    updateTimer();
    showPanel((p) => {
      const actions = el("div", "panel__actions");
      actions.append(button("Start", "btn--red", () => {
        dom.overlay.hidden = true;
        idx = 0;
        showPlayer();
      }));
      p.append(
        titleEl("Ready?"),
        el("p", "panel__text",
          game.grid.length + " boxes, " + game.players.length + " players, " + CONFIG.secondsPerPlayer +
          " seconds each. Place every player in a box that fits. One player per box. A wrong box skips that player."),
        ...(daily ? [el("p", "panel__text", "Everyone gets the same grid today, and you get one attempt. If you reload, your game is saved.")] : []),
        actions
      );
    });
  }

  function showResume() {
    setPhase("ready");
    dom.name.textContent = "Welcome back";
    updateStats();
    updateTimer();
    showPanel((p) => {
      const actions = el("div", "panel__actions");
      actions.append(button("Resume", "btn--red", () => {
        dom.overlay.hidden = true;
        showPlayer();
      }));
      p.append(
        titleEl("Welcome back"),
        el("p", "panel__text", "Your game is saved. The player on screen when you left was skipped."),
        actions
      );
    });
  }

  function endGame() {
    setPhase("over");
    clearInterval(tickId);
    updateStats();
    dom.name.textContent = "Full time";
    dom.sec.textContent = "0";
    dom.arc.style.strokeDasharray = "0 100";
    dom.pick.classList.remove("is-low");
    setStatus("");
    save("done", true);
    showResults(false);
  }

  // emojis du résultat : jaune = case dans une ligne complète, vert = case remplie, noir = vide
  function shareText() {
    const inLine = new Set();
    doneLines.forEach((i) => LINES[i].forEach((p) => inLine.add(p)));
    const rows = [];
    for (let r = 0; r < 4; r++) {
      let row = "";
      for (let c = 0; c < 4; c++) {
        const p = r * 4 + c;
        row += inLine.has(p) ? "🟨" : filled.has(p) ? "🟩" : "⬛";
      }
      rows.push(row);
    }
    const streak = streakInfo(readStore().days, dayKey).current;
    const head = [
      "Football Bingo Daily " + dayKey,
      "Score " + stats.score + ", " + filled.size + "/" + game.grid.length + " boxes, " + plural(doneLines.size, "line"),
    ];
    if (streak > 1) head.push("Streak " + plural(streak, "day"));
    return head.concat(rows, [new URL(".", location.href).href]).join("\n");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = el("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch (e2) {
        return false;
      }
    }
  }

  function shareButton(panel) {
    const btn = button("Share result", "btn--red", async () => {
      const text = shareText();
      if (navigator.share) {
        try { await navigator.share({ text }); return; }
        catch (e) { if (e && e.name === "AbortError") return; }
      }
      if (await copyText(text)) {
        btn.textContent = "Copied";
        setTimeout(() => { btn.textContent = "Share result"; }, 2000);
      } else {
        // dernier recours : on affiche le texte pour qu'il le copie à la main
        const box = el("textarea", "panel__copy");
        box.readOnly = true;
        box.value = text;
        panel.appendChild(box);
        box.focus();
        box.select();
      }
    });
    return btn;
  }

  function showResults(returning) {
    const complete = filled.size === game.grid.length;
    const info = daily ? streakInfo(readStore().days, dayKey) : null;
    if (daily) (window.dailyScores = window.dailyScores || []).push(["bingo", stats.score]);

    showPanel((p) => {
      const rows = el("dl", "panel__rows");
      const data = [
        ["Boxes filled", filled.size + "/" + game.grid.length],
        ["Lines", String(doneLines.size)],
        ["Players skipped", String(stats.skipped)],
        ["Wrong boxes", String(stats.wrong)],
      ];
      if (daily) data.push(["Streak", plural(info.current, "day")], ["Best streak", plural(info.best, "day")]);
      data.forEach(([k, v]) => {
        const row = el("div", "panel__row");
        row.append(el("dt", null, k), el("dd", null, v));
        rows.appendChild(row);
      });

      const actions = el("div", "panel__actions");
      if (daily) {
        actions.append(shareButton(p));
      } else {
        actions.append(button("Play again", "btn--red", () => { location.href = location.pathname; }));
      }
      actions.append(link("Menu", "btn--ghost", "index.html"));

      p.append(
        titleEl(returning ? "Come back tomorrow" : complete ? "Grid complete" : "Full time"),
        el("p", "panel__label", daily ? "Your score for " + prettyDay(dayKey) : "Score"),
        el("p", "panel__score", String(stats.score)),
        rows
      );

      if (daily) p.append(el("p", "panel__next"));
      p.append(actions);
    });
    if (daily) startCountdown();
  }

  // compte à rebours jusqu'à la prochaine grille (minuit, heure de Tunisie)
  function startCountdown() {
    clearInterval(countdownId);
    const next = dom.panel.querySelector(".panel__next");
    if (!next) return;
    const refresh = () => {
      if (FB.dailySeed() !== dayKey) { location.reload(); return; }
      const s = secondsToNextGrid();
      next.textContent = "Next grid in " + pad(Math.floor(s / 3600)) + ":" + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
    };
    refresh();
    countdownId = setInterval(refresh, 1000);
  }

  function showError(message) {
    setPhase("over");
    showPanel((p) => {
      const actions = el("div", "panel__actions");
      actions.append(link("Menu", "btn--ghost", "index.html"));
      p.append(titleEl("Can't load the game"), el("p", "panel__text", message), actions);
    });
  }

  // ---------- Démarrage ----------
  async function load() {
    const [pRes, cRes] = await Promise.all([fetch("players.json"), fetch("criteres.json")]);
    if (!pRes.ok || !cRes.ok) throw new Error("missing files");
    return Promise.all([pRes.json(), cRes.json()]);
  }

  function restore(rec) {
    Object.entries(rec.filled || {}).forEach(([pos, name]) => {
      filled.set(Number(pos), name);
      markFilled(Number(pos), name);
    });
    doneLines = new Set(rec.lines || []);
    markLines();
    stats.score = rec.score || 0;
    stats.wrong = rec.wrong || 0;
    stats.skipped = rec.skipped || 0;
  }

  load()
    .then(([players, criteres]) => {
      prepared = FB.prepareCriteria(criteres);
      byId = new Map(prepared.map((c) => [c.id, c]));
      game = FB.generateGame({ seed, criteres: prepared, prepared: true, players });
      buildGrid();

      if (daily) {
        dom.date.textContent = prettyDay(dayKey);
        const rec = readStore().days[dayKey];
        if (rec) {
          restore(rec);
          if (rec.status === "done") {          // déjà joué aujourd'hui : on montre le résultat
            idx = rec.idx;
            setPhase("over");
            dom.name.textContent = "Full time";
            dom.sec.textContent = "0";
            dom.arc.style.strokeDasharray = "0 100";
            updateStats();
            showResults(true);
            return;
          }
          // partie en cours : le joueur affiché au moment du départ est passé
          idx = rec.idx + 1;
          if (!rec.resolved) stats.skipped++;
          if (idx >= game.players.length || (CONFIG.endWhenGridFull && filled.size === game.grid.length)) {
            idx = Math.min(idx, game.players.length);
            endGame();
          } else {
            showResume();
          }
          return;
        }
      }
      showStart();
    })
    .catch(() => {
      showError(
        location.protocol === "file:"
          ? "Open the game through a web server instead of double-clicking the file. In VS Code, the Live Server extension does this."
          : "players.json or criteres.json is missing or unreadable."
      );
    });
})();
