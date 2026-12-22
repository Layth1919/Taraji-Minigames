/**
 * Online Game : entrée (pseudo, code), salle d'attente, lancement.
 * Les échanges avec Firebase sont dans firebase.js.
 */
import * as net from "./firebase.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const dom = {
  lobby: $("view-lobby"), room: $("view-room"), started: $("view-started"),
  nick: $("nick"), code: $("code"), join: $("join"), create: $("create"), msg: $("lobby-msg"),
  roomCode: $("room-code"), copyCode: $("copy-code"), copyLink: $("copy-link"),
  count: $("count"), roster: $("roster"), start: $("start"), hint: $("room-hint"),
  leave: $("leave"), leave2: $("leave2"), roomMsg: $("room-msg"), startedText: $("started-text"),
};

const NICK_KEY = window.CONFIG.id + ".nickname";
const CODE_CHARS = new RegExp("[^" + net.CODE_ALPHABET + "]", "g");
const MIN_TO_START = window.CONFIG.minPlayers;

let uid = null;
let current = null;          // { code, isHost }
let unwatch = null;
let busy = false;
let leaving = false;       // la partie démarre : on passe à la page de jeu

// ---------- Champs ----------
const cleanNick = () => dom.nick.value.replace(/\s+/g, " ").trim().slice(0, 20);
const cleanCode = () => dom.code.value.toUpperCase().replace(CODE_CHARS, "").slice(0, net.CODE_LENGTH);

function syncButtons() {
  const nickOk = cleanNick().length >= 1;
  dom.join.disabled = busy || !nickOk || cleanCode().length !== net.CODE_LENGTH;
  dom.create.disabled = busy || !nickOk;
}

function setMsg(text) { dom.msg.textContent = text || ""; }

function explain(e) {
  const c = String((e && (e.code || e.message)) || "");
  if (c === "ROOM_NOT_FOUND") return "No room with this code. Check it and try again.";
  if (c === "ROOM_STARTED") return "This game has already started.";
  if (c === "ROOM_FULL") return "This room is full (" + net.MAX_PLAYERS + " players).";
  if (c === "ROOM_NEEDS_TWO_PLAYERS") return "Two players are required to start the match.";
  if (c === "NICK_TAKEN") return "Someone in this room already uses this nickname. Pick another one.";
  if (/operation-not-allowed|admin-restricted/i.test(c)) {
    return "Anonymous sign-in is off. In Firebase, open Authentication, then Sign-in method, and enable Anonymous.";
  }
  if (/permission[_ -]denied/i.test(c)) return "The server refused the request. Check that the database rules are published.";
  return "Can't reach the server. Check your connection and try again.";
}

async function guarded(fn) {
  busy = true;
  setMsg("");
  syncButtons();
  try { await fn(); }
  catch (e) { console.error(e); setMsg(explain(e)); }
  finally { busy = false; syncButtons(); }
}

dom.nick.addEventListener("input", () => {
  syncButtons();
  try { localStorage.setItem(NICK_KEY, cleanNick()); } catch (e) { /* pas grave */ }
});

dom.code.addEventListener("input", () => {
  dom.code.value = cleanCode();
  syncButtons();
});

dom.lobby.addEventListener("submit", (e) => {
  e.preventDefault();
  if (dom.join.disabled) return;
  const nick = cleanNick(), code = cleanCode();
  guarded(async () => {
    await net.joinRoom(code, nick);
    enterRoom(code, false);
  });
});

dom.create.addEventListener("click", () => {
  if (dom.create.disabled) return;
  const nick = cleanNick();
  guarded(async () => {
    const code = await net.createRoom(nick);
    enterRoom(code, true);
  });
});

// ---------- Salle d'attente ----------
function show(view) {
  dom.lobby.hidden = view !== "lobby";
  dom.room.hidden = view !== "room";
  dom.started.hidden = view !== "started";
}

function enterRoom(code, isHost) {
  current = { code, isHost };
  dom.roomCode.textContent = code;
  dom.roomMsg.textContent = "";
  dom.roster.textContent = "";
  show("room");
  unwatch = net.watchRoom(code, onRoom);
}

function backToLobby(message) {
  if (unwatch) { unwatch(); unwatch = null; }
  current = null;
  show("lobby");
  setMsg(message || "");
  syncButtons();
}

function onRoom(room, err) {
  if (!current) return;
  if (err) { backToLobby("Connection lost. Join the room again."); return; }
  if (!room) { backToLobby(current.isHost ? "" : "The host closed the room."); return; }

  const players = Object.entries(room.players || {})
    .map(([id, p]) => ({ id, nickname: String(p.nickname), joinedAt: p.joinedAt || 0 }))
    .sort((a, b) => (a.joinedAt - b.joinedAt) || a.nickname.localeCompare(b.nickname));
  const n = players.length;

  if (room.status === "playing") {
    if (!leaving) {
      leaving = true;
      dom.startedText.textContent = "The game is starting…";
      show("started");
      const code = current.code;
      if (unwatch) { unwatch(); unwatch = null; }
      net.keepPlayer(code)
        .catch((e) => console.error(e))
        .then(() => { location.href = "onlinegame.html?room=" + code; });
    }
    return;
  }

  show("room");
  dom.count.textContent = n + "/" + net.MAX_PLAYERS;

  dom.roster.textContent = "";
  players.forEach((p) => {
    const li = el("li", "roster__item" + (p.id === uid ? " roster__item--me" : ""));
    li.append(el("span", "roster__name", p.nickname + (p.id === uid ? " (you)" : "")));
    if (p.id === room.host) li.append(el("span", "roster__tag", "Host"));
    dom.roster.appendChild(li);
  });

  if (current.isHost) {
    const ready = n >= MIN_TO_START;
    dom.start.hidden = !ready;
    dom.hint.textContent = ready
      ? "Everyone in the list will play. Start when you're ready."
      : "Share the code. You need at least " + MIN_TO_START + " players to start.";
  } else {
    dom.start.hidden = true;
    dom.hint.textContent = "Waiting for the host to start the game.";
  }
}

dom.start.addEventListener("click", async () => {
  dom.start.disabled = true;
  try { await net.startRoom(current.code); }
  catch (e) { console.error(e); dom.roomMsg.textContent = explain(e); }
  finally { dom.start.disabled = false; }
});

async function leave() {
  if (!current) return;
  const { code, isHost } = current;
  backToLobby("");
  try { await net.leaveRoom(code, isHost); } catch (e) { console.error(e); }
}
dom.leave.addEventListener("click", leave);
dom.leave2.addEventListener("click", leave);

// ---------- Copier ----------
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    try {
      const ta = el("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e2) { return false; }
  }
}

function copyButton(btn, getText) {
  const label = btn.textContent;
  btn.addEventListener("click", async () => {
    btn.textContent = (await copyText(getText())) ? "Copied" : "Copy failed";
    setTimeout(() => { btn.textContent = label; }, 1800);
  });
}
copyButton(dom.copyCode, () => current ? current.code : "");
copyButton(dom.copyLink, () => location.origin + location.pathname + "?room=" + (current ? current.code : ""));

// ---------- Démarrage ----------
try { dom.nick.value = localStorage.getItem(NICK_KEY) || ""; } catch (e) { /* pas grave */ }

// lien d'invitation : online.html?room=ABCDE remplit le code
const invited = new URLSearchParams(location.search).get("room");
if (invited) dom.code.value = invited.toUpperCase().replace(CODE_CHARS, "").slice(0, net.CODE_LENGTH);
if (!dom.nick.value) dom.nick.focus();

syncButtons();

net.signIn().then((id) => { uid = id; }).catch((e) => { console.error(e); setMsg(explain(e)); });
