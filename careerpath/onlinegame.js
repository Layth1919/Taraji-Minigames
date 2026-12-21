/* Partie en ligne : même graine pour toute la room, puis classement. */
import * as net from "./firebase.js";
const G = window.Game, U = window.UI;
const code = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
const msg = document.getElementById("msg");
let uid, data, room, seed = null, mine = null, hidden = false, joined = false;
const goMenu = ["Leave room", async () => { await net.leaveRoom(code, false); location.href = "online.html"; }];

function start() {
  seed = room.seed; mine = null; hidden = false;
  U.close();
  const round = seed;
  G.mount(document.getElementById("board"), {
    data, rnd: U.rng(round),
    onEnd: (r) => {
      mine = { answer: r.answer, round };
      net.saveResult(code, round, r)
        .catch((e) => { console.error(e); msg.textContent = "Result not sent. Check the database rules."; });
    },
  });
}

/* Trouvé d'abord, puis le plus de points, puis le plus rapide. */
function ranking() {
  const players = room.players || {}, res = room.results || {};
  const done = Object.keys(players).filter((id) => res[id] && res[id].seed === room.seed);
  const all = done.length === Object.keys(players).length;
  done.sort((a, b) => (res[b].solved - res[a].solved) || (res[b].points - res[a].points) || (res[a].finishedAt - res[b].finishedAt));
  const list = U.el("ol", "rank");
  const row = (id, text) => {
    const li = U.el("li", "rank__item" + (id === uid ? " rank__item--me" : ""));
    li.append(U.el("span", "rank__name", String(players[id].nickname)), U.el("span", "rank__score", text));
    list.append(li);
  };
  done.forEach((id) => row(id, res[id].tries + " tries, " + Math.round((res[id].finishedAt - room.startedAt) / 1000) + "s, " + res[id].points + " pts"));
  Object.keys(players).filter((id) => !done.includes(id)).forEach((id) => row(id, "playing…"));
  const host = players[room.host] ? room.host : Object.keys(players).sort((a, b) => players[a].joinedAt - players[b].joinedAt)[0];
  const actions = [];
  if (all && host === uid) actions.push(["Replay", () => net.replayRoom(code)]);
  actions.push(["View my game", () => { hidden = true; U.close(); }], goMenu);
  U.panel(all ? "Full time" : "Waiting for the others", [mine.answer, list], actions);
}

async function boot() {
  uid = await net.signIn();
  data = await G.load();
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
