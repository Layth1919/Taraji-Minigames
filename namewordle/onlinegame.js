import * as net from "./firebase.js";
const W = window.NameWordle, U = window.UI;
const code = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
const msg = document.getElementById("msg");
const max = W.CONFIG.onlineMaxTries;
let uid, names, seed = null, room, mine = null, hidden = false;
const goMenu = ["Leave room", async () => { await net.leaveRoom(code, false); location.href = "online.html"; }];

function start() {
  seed = room.seed; mine = null; hidden = false;
  U.close();
  const nom = W.randomPlayer(names, seed), answer = U.answerOf(nom), round = seed;
  U.game({ answer, max, onEnd: (list) => {
    mine = { nom, round };
    net.saveResult(code, round, W.score(list, answer, max)).catch((e) => { console.error(e); msg.textContent = "Result not sent. Check the database rules."; });
  } });
}

function ranking() {
  const players = room.players || {}, res = room.results || {};
  const done = Object.keys(players).filter((id) => res[id] && res[id].seed === room.seed);
  const all = done.length === Object.keys(players).length;
  const ordered = W.rank(done.map((id) => ({ ...res[id], id, ms: res[id].finishedAt - room.startedAt })));
  const list = U.el("ol", "rank");
  const row = (id, text) => {
    const li = U.el("li", "rank__item" + (id === uid ? " rank__item--me" : ""));
    li.append(U.el("span", "rank__name", String(players[id].nickname)), U.el("span", "rank__score", text));
    list.append(li);
  };
  ordered.forEach((r) => row(r.id, (r.solved ? r.tries + " tries" : "not found") + ", " + Math.round(r.ms / 1000) + "s, " + r.points + " pts"));
  Object.keys(players).filter((id) => !done.includes(id)).forEach((id) => row(id, "playing…"));
  const host = players[room.host] ? room.host : Object.keys(players).sort((a, b) => players[a].joinedAt - players[b].joinedAt)[0];
  const actions = [];
  if (all && host === uid) actions.push(["Replay", () => net.replayRoom(code)]);
  actions.push(["View my grid", () => { hidden = true; U.close(); }], goMenu);
  U.panel(all ? "Full time" : "Waiting for the others", [mine.nom, list], actions);
}

async function boot() {
  uid = await net.signIn();
  names = await U.names();
  let joined = false;
  net.watchRoom(code, (r, err) => {
    room = r;
    if (err || !r || !r.players || !r.players[uid]) {
      seed = null;
      U.panel("You left this room", ["Join a new room to play again."], [["Back", () => { location.href = "online.html"; }]]);
      return;
    }
    if (r.status !== "playing") { location.replace("online.html?room=" + code); return; }
    if (!joined) { joined = true; net.armLeave(code); }
    if (r.seed !== seed) start();
    if (mine && mine.round === r.seed && !hidden) ranking();
  });
}
boot().catch((e) => { console.error(e); msg.textContent = "Can't reach the server."; });
