/* Partie online : grille privée par joueur, score partagé en temps réel. */
import * as net from "./firebase.js";

const G = window.Game;
const U = window.UI;
const C = window.CONFIG;
const code = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
const msg = document.getElementById("msg");
const board = document.getElementById("board");
const LOCAL_PREFIX = C.id + ".online.";

let uid = null;
let data = null;
let room = null;
let game = null;
let currentSeed = null;
let currentNickname = "Player";
let opponentId = null;
let finalShown = false;
let localSaved = null;
let progressQueue = Promise.resolve();

function readSaved() {
  try {
    const raw = localStorage.getItem(LOCAL_PREFIX + code + "." + uid);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_) { return null; }
}

function saveLocal(state) {
  try { localStorage.setItem(LOCAL_PREFIX + code + "." + uid, JSON.stringify(state)); }
  catch (error) { console.warn("Progression locale indisponible", error); }
}

function triesCount(state) {
  return Object.values(state.attempts || {}).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
}

function firebaseStatus(state) {
  if (!state.ended) return "playing";
  if (state.endReason === "abandon") return "abandoned";
  if (state.endReason === "timeout") return "timeout";
  return "completed";
}

function sendProgress(state) {
  saveLocal(state);
  const nickname = currentNickname;
  const payload = {
    nickname,
    points: state.points,
    found: state.found.length,
    tries: triesCount(state),
    status: firebaseStatus(state),
  };
  /* Garde l'ordre des écritures : le dernier coup ne doit pas être écrasé par un ancien état "playing". */
  progressQueue = progressQueue
    .catch(() => {})
    .then(() => net.publishProgress(code, payload))
    .catch((error) => {
      console.error(error);
      msg.textContent = "Score non synchronisé. Vérifie les règles Firebase et ta connexion.";
    });
  return progressQueue;
}

function getParticipants(source) {
  const participants = source.participants || source.players || {};
  return Object.entries(participants).map(([id, player]) => ({
    id,
    nickname: String(player.nickname || "Player"),
  }));
}

function otherProgress(source) {
  const progress = source.progress || {};
  return opponentId ? progress[opponentId] || null : null;
}

function allPlayersFinished(source) {
  const participants = getParticipants(source);
  if (participants.length < 2) return false;
  const progress = source.progress || {};
  return participants.every(({ id }) => progress[id] && progress[id].status && progress[id].status !== "playing");
}

function showRanking(source) {
  if (finalShown) return;
  finalShown = true;
  const participants = getParticipants(source);
  const progress = source.progress || {};
  const entries = participants.map((person) => {
    const result = progress[person.id] || {};
    return {
      ...person,
      points: Number(result.points) || 0,
      found: Number(result.found) || 0,
      status: result.status || "playing",
      scoreAt: Number(result.scoreAt) || Number(result.updatedAt) || Number.MAX_SAFE_INTEGER,
      tries: Number(result.tries) || 0,
    };
  });
  entries.sort((a, b) => (b.points - a.points) || (a.scoreAt - b.scoreAt));

  const list = U.el("ol", "rank");
  entries.forEach((entry) => {
    const li = U.el("li", "rank__item" + (entry.id === uid ? " rank__item--me" : ""));
    const status = entry.status === "completed" ? "Terminé" : entry.status === "abandoned" ? "Abandon" : entry.status === "timeout" ? "Temps écoulé" : "Dernier score";
    li.append(
      U.el("span", "rank__name", entry.nickname + " · " + status),
      U.el("strong", "rank__score", entry.points + " pts")
    );
    list.append(li);
  });

  const winner = entries.length > 1 ? entries[0] : null;
  const tied = entries.length > 1 && entries[0].points === entries[1].points;
  const exactTimeTie = tied && entries[0].scoreAt === entries[1].scoreAt;
  const summary = winner
    ? (exactTimeTie
      ? "Égalité parfaite : mêmes points et même instant d'atteinte du score."
      : tied
        ? "Égalité aux points : " + winner.nickname + " passe devant car son score final a été atteint en premier."
        : "Vainqueur : " + winner.nickname + ".")
    : "Partie terminée.";
  const showEnd = () => U.panel("Fin du match", [summary, list], [
    ["Voir ma compo", () => {
      /* Le classement est affiché : on fige la grille et on révèle les réponses. */
      if (game && !game.getState().ended) game.finish("timeout");
      U.view(showEnd);
    }],
    ["Retour au menu", async () => {
      try { await net.leaveRoom(code, false); } catch (error) { console.warn(error); }
      location.href = "index.html";
    }],
  ]);
  showEnd();
}

function updateOpponent(source) {
  if (!game) return;
  const progress = otherProgress(source);
  const person = getParticipants(source).find((item) => item.id === opponentId);
  game.setOpponentScore(progress ? Number(progress.points) || 0 : 0, person ? person.nickname : "Adversaire");
  if (progress && progress.status && progress.status !== "playing") {
    msg.textContent = person.nickname + " a terminé sa grille. Tu peux continuer.";
  } else if (game.getState().ended) {
    msg.textContent = "Ta grille est terminée. En attente de l'adversaire…";
  }
}

function startRound(source) {
  currentSeed = source.seed;
  finalShown = false;
  const participants = getParticipants(source);
  opponentId = participants.find((person) => person.id !== uid)?.id || null;
  const myPerson = participants.find((person) => person.id === uid) || (source.players && source.players[uid]);
  currentNickname = String((myPerson && myPerson.nickname) || "Player");
  localSaved = readSaved();

  const startedAt = Number(source.startedAt) || Date.now();
  const deadline = startedAt + 120000;
  game = G.mount(board, {
    data,
    rnd: U.rng("lineup-online-" + source.seed),
    saved: localSaved,
    mode: "online",
    deadline,
    onProgress: (state) => sendProgress(state),
    onEnd: (result) => {
      const summary = result.abandoned
        ? "Tu as abandonné. Tes points sont gardés ; l'adversaire continue."
        : result.reason === "timeout"
          ? "Temps écoulé. Ton score est enregistré."
          : "Tu as trouvé les 11 joueurs ! L'adversaire peut continuer.";
      msg.textContent = summary;
    },
  });

  if (localSaved && localSaved.ended) {
    sendProgress(localSaved);
  } else {
    sendProgress(game.getState());
  }
  updateOpponent(source);
}

function onRoom(nextRoom, error) {
  if (error) {
    msg.textContent = "Connexion perdue. Recharge la page pour te reconnecter.";
    return;
  }
  if (!nextRoom) {
    msg.textContent = "Cette salle n'existe plus.";
    return;
  }
  room = nextRoom;
  const participants = getParticipants(room);
  if (!participants.some((person) => person.id === uid)) {
    msg.textContent = "Ce compte ne fait pas partie de cette salle.";
    U.panel("Salle introuvable", ["Rejoins la salle depuis le lobby."], [["Retour", () => { location.href = "online.html"; }]]);
    return;
  }
  if (room.status === "waiting") {
    location.replace("online.html?room=" + code);
    return;
  }
  if (!room.seed || !room.startedAt) {
    msg.textContent = "En attente du démarrage de la partie…";
    return;
  }

  if (room.seed !== currentSeed) startRound(room);
  else updateOpponent(room);

  const deadline = (Number(room.startedAt) || Date.now()) + 120000;
  const timeExpired = Date.now() >= deadline;
  const everyoneDone = allPlayersFinished(room);
  if ((everyoneDone || timeExpired) && !finalShown) showRanking(room);
}

async function boot() {
  if (!code) {
    location.replace("online.html");
    return;
  }
  uid = await net.signIn();
  data = await G.load();
  net.watchRoom(code, onRoom);
}

boot().catch((error) => {
  console.error(error);
  msg.textContent = "Impossible de lancer la partie. Vérifie Firebase et les fichiers JSON.";
});
