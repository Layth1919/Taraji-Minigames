/**
 * Football Bingo — Online Game
 *
 * Tous les joueurs d'une room reçoivent la même grille et la même liste (graine de la room).
 * Chacun joue à son rythme. Un placement est enregistré sans correction : les cases
 * ne passent en vert (juste) ou rouge (faux) qu'à la fin, puis le classement s'affiche.
 */
import * as net from "./firebase.js";

const CONFIG = {
  secondsPerPlayer: 10,
  pointsPerBox: 10,          // case juste
  pointsPerSecondLeft: 1,    // bonus de rapidité (calculé à la révélation)
  pointsPerLine: 30,         // ligne, colonne ou diagonale 100 % juste
  wrongPenalty: 5,           // case fausse (le score final ne descend pas sous 0)
  nextDelayMs: 400,
  startCountdown: 10 ,
};
const TOTAL_MS = CONFIG.secondsPerPlayer * 1000;
const FB = window.FootballBingo;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const LINES = [];
for (let r = 0; r < 4; r++) LINES.push([0, 1, 2, 3].map((c) => r * 4 + c));
for (let c = 0; c < 4; c++) LINES.push([0, 1, 2, 3].map((r) => r * 4 + c));
LINES.push([0, 5, 10, 15], [3, 6, 9, 12]);

const code = (new URLSearchParams(location.search).get("room") || "").toUpperCase();

const dom = {
  score: $("score"), filled: $("filled"), progress: $("progress"), name: $("name"), status: $("status"),
  grid: $("grid"), pick: $("pick"), arc: $("arc"), sec: $("sec"), overlay: $("overlay"),
  panel: $("panel"), skip: $("skip"), date: $("date"), back: $("back"),
};
$("score").closest(".stat").hidden = true;          // le score reste secret jusqu'à la fin
dom.date.textContent = code;

let game, byId, uid, latestRoom = null;
let phase = "loading";            // loading | playing | between | over
let idx = 0;
let remaining = TOTAL_MS, lastTick = 0, tickId = null;
const placed = new Map();         // position -> { i: index du joueur, left: secondes restantes }
const tiles = [];
let storeKey = "";
let summary = null;               // résultat calculé à la fin
let rankEl = null;

// ---------- Utilitaires d'affichage ----------
function setStatus(text, kind) {
  dom.status.textContent = text || "";
  dom.status.className = "status" + (kind ? " status--" + kind : "");
}

function setPhase(p) {
  phase = p;
  dom.skip.disabled = p !== "playing" && p !== "over";
}

function updateStats() {
  dom.filled.textContent = placed.size + "/" + game.grid.length;
  dom.progress.textContent = Math.min(idx + 1, game.players.length) + "/" + game.players.length;
}

function updateTimer() {
  const pct = Math.max(0, remaining / TOTAL_MS) * 100;
  dom.arc.style.strokeDasharray = pct + " 100";
  dom.sec.textContent = Math.max(0, Math.ceil(remaining / 1000));
  dom.pick.classList.toggle("is-low", remaining <= 3000 && phase === "playing");
}

function button(label, cls, onClick) {
  const b = el("button", "btn " + cls, label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

function showPanel(build) {
  dom.panel.textContent = "";
  build(dom.panel);
  dom.overlay.hidden = false;
  const primary = dom.panel.querySelector("button, a.btn");
  if (primary) primary.focus();
}

function titleEl(text) {
  const t = el("h2", "panel__title", text);
  t.id = "overlay-title";
  return t;
}

function fatal(message) {
  phase = "over";
  dom.name.textContent = "Oops";
  showPanel((p) => {
    const a = el("a", "btn btn--red", "Back to Online Game");
    a.href = "online.html";
    const actions = el("div", "panel__actions");
    actions.append(a);
    p.append(titleEl("Can't start"), el("p", "panel__text", message), actions);
  });
}

// ---------- Grille ----------
function buildGrid() {
  dom.grid.textContent = "";
  game.grid.forEach((cell, pos) => {
    const c = byId.get(cell.id);
    const tile = el("button", "tile");
    tile.type = "button";
    tile.title = c.texte;
    tile.setAttribute("aria-label", c.texte);

    const media = el("span", "tile__media" + (c.images.length > 1 ? " tile__media--pair" : ""));
    c.images.forEach((src) => {
      const img = new Image();
      img.src = src; img.alt = ""; img.decoding = "async";
      img.onerror = () => { img.style.display = "none"; };
      media.appendChild(img);
    });
    tile.append(media, el("span", "tile__name"), el("span", "tile__label", c.texte));
    tile.addEventListener("click", () => tryPlace(pos));
    tile.addEventListener("animationend", () => tile.classList.remove("is-wrong"));
    dom.grid.appendChild(tile);
    tiles.push(tile);
  });
}

function lockTile(pos) {
  const tile = tiles[pos];
  const name = game.players[placed.get(pos).i].nom;
  tile.classList.add("is-filled", "is-locked");
  tile.querySelector(".tile__name").textContent = name;
  tile.setAttribute("aria-label", game.grid[pos].texte + ": " + name);
}

// ---------- Sauvegarde locale (un rechargement ne remet pas la partie à zéro) ----------
function save(done, resolved) {
  try {
    localStorage.setItem(storeKey, JSON.stringify({
      idx, resolved: !!resolved, done: !!done,
      placed: Object.fromEntries(placed),
    }));
  } catch (e) { /* tant pis */ }
}

function readSave() {
  try { return JSON.parse(localStorage.getItem(storeKey)); } catch (e) { return null; }
}

// ---------- Déroulement ----------
function showPlayer() {
  dom.name.textContent = game.players[idx].nom;
  remaining = TOTAL_MS;
  setPhase("playing");
  setStatus("");
  updateStats();
  updateTimer();
  save(false, false);
  lastTick = performance.now();
  clearInterval(tickId);
  tickId = setInterval(tick, 100);
}

function tick() {
  if (phase !== "playing") return;
  const now = performance.now();
  if (!document.hidden) remaining -= now - lastTick;
  lastTick = now;
  if (remaining <= 0) {
    remaining = 0;
    updateTimer();
    clearInterval(tickId);
    setPhase("between");
    setStatus("Time's up.", "bad");
    dom.pick.classList.remove("is-low");
    save(false, true);
    setTimeout(advance, CONFIG.nextDelayMs);
  } else {
    updateTimer();
  }
}
document.addEventListener("visibilitychange", () => { lastTick = performance.now(); });

function tryPlace(pos) {
  if (phase !== "playing") return;
  if (placed.has(pos)) {
    setStatus("That box is already taken.", "bad");
    const t = tiles[pos];
    t.classList.remove("is-wrong"); void t.offsetWidth; t.classList.add("is-wrong");
    return;
  }
  clearInterval(tickId);
  setPhase("between");
  placed.set(pos, { i: idx, left: Math.floor(remaining / 1000) });
  lockTile(pos);
  setStatus("Answer saved.");
  dom.pick.classList.remove("is-low");
  updateStats();
  save(false, true);
  setTimeout(advance, CONFIG.nextDelayMs);
}

function skipPlayer() {
  if (phase !== "playing") return;
  clearInterval(tickId);
  setPhase("between");
  dom.pick.classList.remove("is-low");
  setStatus("Skipped.");
  save(false, true);
  setTimeout(advance, 250);
}

dom.skip.addEventListener("click", () => {
  if (phase === "over") showSummary(); else skipPlayer();
});

function isOver() {
  return idx >= game.players.length || placed.size === game.grid.length;
}

function advance() {
  idx++;
  if (isOver()) { idx = Math.min(idx, game.players.length); endGame(); }
  else showPlayer();
}

// ---------- Fin : correction et révélation ----------
function evaluate() {
  const ok = new Set();
  let score = 0, right = 0, wrong = 0;
  placed.forEach((v, pos) => {
    if (byId.get(game.grid[pos].id).test(game.players[v.i])) {
      ok.add(pos); right++;
      score += CONFIG.pointsPerBox + v.left * CONFIG.pointsPerSecondLeft;
    } else {
      wrong++;
      score -= CONFIG.wrongPenalty;
    }
  });
  let lines = 0;
  LINES.forEach((l) => { if (l.every((p) => ok.has(p))) lines++; });
  score = Math.max(0, score + lines * CONFIG.pointsPerLine);
  return { ok, score, right, wrong, lines, empty: game.grid.length - placed.size };
}

function reveal(res, animate) {
  tiles.forEach((tile, pos) => {
    const apply = () => {
      if (!placed.has(pos)) { tile.classList.add("is-empty"); }
      else {
        tile.classList.remove("is-locked");
        tile.classList.add(res.ok.has(pos) ? "is-right" : "is-bad");
      }
      if (!res.ok.has(pos)) {
        const ex = game.solution && game.solution[game.grid[pos].id];
        if (ex) tile.title = game.grid[pos].texte + " — e.g. " + ex;
      }
    };
    if (animate) setTimeout(apply, pos * 90); else apply();
  });
}

function endGame(returning) {
  clearInterval(tickId);
  setPhase("over");
  dom.skip.textContent = "Ranking";
  dom.name.textContent = "Full time";
  dom.sec.textContent = "0";
  dom.arc.style.strokeDasharray = "0 100";
  dom.pick.classList.remove("is-low");
  setStatus("");
  updateStats();
  summary = evaluate();
  save(true, true);
  reveal(summary, !returning);
  net.submitResult(code, summary).catch((e) => console.error(e));
  setTimeout(showSummary, returning ? 0 : game.grid.length * 90 + 700);
}

function renderRank() {
  if (!rankEl) return;
  rankEl.textContent = "";
  const room = latestRoom || {};
  const results = room.results || {};
  const rows = Object.entries(room.players || {}).map(([id, p]) => ({
    id, nick: String(p.nickname), r: results[id] || null, joinedAt: p.joinedAt || 0,
  }));
  rows.sort((a, b) => {
    if (!!a.r !== !!b.r) return a.r ? -1 : 1;
    if (a.r && b.r && a.r.score !== b.r.score) return b.r.score - a.r.score;
    if (a.r && b.r && a.r.finishedAt !== b.r.finishedAt) return a.r.finishedAt - b.r.finishedAt;
    return a.joinedAt - b.joinedAt;
  });
  rows.forEach((row) => {
    const li = el("li", "rank__item" + (row.id === uid ? " rank__item--me" : "") + (row.r ? "" : " rank__item--wait"));
    li.append(
      el("span", "rank__name", row.nick + (row.id === uid ? " (you)" : "")),
      el("span", "rank__score", row.r ? row.r.score + " pts" : "playing…")
    );
    rankEl.appendChild(li);
  });
}

function showSummary() {
  if (!summary) return;
  showPanel((p) => {
    const rows = el("dl", "panel__rows");
    [["Correct", summary.right], ["Wrong", summary.wrong], ["Empty", summary.empty], ["Lines", summary.lines]].forEach(([k, v]) => {
      const r = el("div", "panel__row");
      r.append(el("dt", null, k), el("dd", null, String(v)));
      rows.appendChild(r);
    });
    rankEl = el("ol", "rank");
    const actions = el("div", "panel__actions");
    const menu = el("a", "btn btn--ghost", "Menu");
    menu.href = "index.html";
    actions.append(button("View my grid", "btn--red", () => { dom.overlay.hidden = true; rankEl = null; }), menu);
    p.append(
      titleEl("Full time"),
      el("p", "panel__label", "Your score"),
      el("p", "panel__score", String(summary.score)),
      rows,
      el("p", "panel__label", "Ranking"),
      rankEl,
      actions
    );
  });
  renderRank();
}

// ---------- Départ ----------
function showCountdown(done) {
  setPhase("ready");
  dom.name.textContent = "Get ready";
  updateStats();
  updateTimer();
  let n = CONFIG.startCountdown;
  const text = el("p", "panel__score", String(n));
  showPanel((p) => {
    p.append(
      titleEl("Same grid for everyone"),
      el("p", "panel__text",
        game.grid.length + " boxes, " + game.players.length + " players, " + CONFIG.secondsPerPlayer +
        " seconds each. Your answers are saved without correction. Right and wrong boxes are revealed at the end."),
      text
    );
  });
  const id = setInterval(() => {
    n--;
    if (n <= 0) { clearInterval(id); dom.overlay.hidden = true; done(); }
    else text.textContent = String(n);
  }, 1000);
}

function showResume() {
  setPhase("ready");
  dom.name.textContent = "Welcome back";
  updateStats();
  updateTimer();
  showPanel((p) => {
    const actions = el("div", "panel__actions");
    actions.append(button("Resume", "btn--red", () => { dom.overlay.hidden = true; showPlayer(); }));
    p.append(titleEl("Welcome back"), el("p", "panel__text", "Your answers are saved. The player on screen when you left was skipped."), actions);
  });
}

async function boot() {
  if (!/^[A-Z2-9]{5}$/.test(code)) return fatal("This page needs a room code.");

  let resolveFirst;
  const first = new Promise((r) => { resolveFirst = r; });
  const filesP = Promise.all([fetch("players.json"), fetch("criteres.json")]).then(async ([a, b]) => {
    if (!a.ok || !b.ok) throw new Error("files");
    return [await a.json(), await b.json()];
  });

  uid = await net.signIn();
  net.watchRoom(code, (room, err) => {
    latestRoom = room;
    if (resolveFirst) { resolveFirst({ room, err }); resolveFirst = null; }
    if (rankEl) renderRank();
  });
  const { room, err } = await first;
  if (err || !room) return fatal("This room doesn't exist or was closed.");
  if (room.status !== "playing") { location.replace("online.html?room=" + code); return; }
  if (!room.players || !room.players[uid]) return fatal("You are not part of this game.");

  let players, criteres;
  try { [players, criteres] = await filesP; }
  catch (e) { return fatal("Game files are missing. Open the game from a web server, not from a file."); }

  const prepared = FB.prepareCriteria(criteres);
  byId = new Map(prepared.map((c) => [c.id, c]));
  game = FB.generateGame({ seed: room.seed, criteres: prepared, prepared: true, players });
  storeKey = "footballBingo.online." + code + "." + room.seed + "." + uid;
  buildGrid();

  const rec = readSave();
  if (rec) {
    Object.entries(rec.placed || {}).forEach(([pos, v]) => { placed.set(Number(pos), v); lockTile(Number(pos)); });
    if (rec.done) { idx = rec.idx; endGame(true); return; }
    idx = rec.idx + 1;
    if (isOver()) { idx = Math.min(idx, game.players.length); endGame(); }
    else showResume();
    return;
  }
  showCountdown(() => { idx = 0; showPlayer(); });
}

boot().catch((e) => { console.error(e); fatal("Can't reach the server. Check your connection and try again."); });
