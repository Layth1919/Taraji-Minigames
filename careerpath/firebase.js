/**
 * Connexion à Firebase pour l'Online Game : connexion anonyme + rooms en temps réel.
 * Chargé en module ES depuis les serveurs de Google, rien à installer.
 *
 * Données dans la Realtime Database :
 *   rooms/{CODE}/host, hostName, status ("waiting" | "playing" | "finished"), createdAt, seed, startedAt
 *   rooms/{CODE}/players/{uid}/nickname, joinedAt
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getDatabase, ref, get, set, update, remove, onValue, onDisconnect, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyDzr6kJXaiK5bVynrHxgsb8NCszvzm8hBM",
  authDomain: "bingo-tn.firebaseapp.com",
  databaseURL: "https://bingo-tn-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "bingo-tn",
  storageBucket: "bingo-tn.firebasestorage.app",
  messagingSenderId: "475648910930",
  appId: "1:475648910930:web:7c4af0e33aea71733ba18b",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

export const MAX_PLAYERS = 10;

// pas de I, O, 0 ni 1 : on ne les confond pas quand on dicte un code
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 5;

const fail = (code) => new Error(code);

export function makeCode() {
  const n = new Uint32Array(CODE_LENGTH);
  crypto.getRandomValues(n);
  return Array.from(n, (x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join("");
}

let uidPromise = null;

/** Connexion anonyme : renvoie l'identifiant du joueur (le même tant que le navigateur le garde). */
export function signIn() {
  if (!uidPromise) {
    uidPromise = (async () => {
      await auth.authStateReady();
      if (!auth.currentUser) await signInAnonymously(auth);
      return auth.currentUser.uid;
    })().catch((e) => { uidPromise = null; throw e; });
  }
  return uidPromise;
}

const roomRef = (code) => ref(db, "wordleRooms/" + code);
const playerRef = (code, uid) => ref(db, "wordleRooms/" + code + "/players/" + uid);

/** Crée une room dont on devient l'hôte. Renvoie le code. */
export async function createRoom(nickname) {
  const uid = await signIn();
  for (let i = 0; i < 6; i++) {
    const code = makeCode();
    const r = roomRef(code);
    if ((await get(r)).exists()) continue;                       // code déjà pris, on en tire un autre
    await set(r, {
      host: uid,
      hostName: nickname,
      status: "waiting",
      createdAt: serverTimestamp(),
      players: { [uid]: { nickname, joinedAt: serverTimestamp() } },
    });
    onDisconnect(r).remove();                                     // l'hôte part : la room se ferme
    return code;
  }
  throw fail("CODE_COLLISION");
}

/** Rejoint une room en attente. */
export async function joinRoom(code, nickname) {
  const uid = await signIn();
  const snap = await get(roomRef(code));
  if (!snap.exists()) throw fail("ROOM_NOT_FOUND");
  const room = snap.val();
  if (room.status !== "waiting") throw fail("ROOM_STARTED");

  const players = room.players || {};
  const taken = Object.entries(players).some(
    ([id, p]) => id !== uid && String(p.nickname).toLowerCase() === nickname.toLowerCase()
  );
  if (taken) throw fail("NICK_TAKEN");
  if (!players[uid] && Object.keys(players).length >= MAX_PLAYERS) throw fail("ROOM_FULL");

  const me = playerRef(code, uid);
  await set(me, { nickname, joinedAt: serverTimestamp() });
  onDisconnect(me).remove();                                      // fermer l'onglet te retire de la salle

  // si deux joueurs sont arrivés en même temps sur la dernière place, le dernier arrivé repart
  const after = (await get(ref(db, "wordleRooms/" + code + "/players"))).val() || {};
  const order = Object.entries(after).sort(
    (a, b) => (a[1].joinedAt - b[1].joinedAt) || (a[0] < b[0] ? -1 : 1)
  );
  if (order.findIndex(([id]) => id === uid) >= MAX_PLAYERS) {
    await remove(me);
    throw fail("ROOM_FULL");
  }
}

/** Suit la room en direct. callback(room) reçoit null si la room n'existe plus. */
export function watchRoom(code, callback) {
  return onValue(
    roomRef(code),
    (snap) => callback(snap.val(), null),
    (err) => callback(null, err)
  );
}

/** Lancement par l'hôte. La graine servira à générer la même grille pour tout le monde. */
export async function startRoom(code) {
  const seed = Math.random().toString(36).slice(2, 10);
  await update(roomRef(code), { status: "playing", seed, startedAt: serverTimestamp() });
  await onDisconnect(roomRef(code)).cancel();                     // la partie continue même si l'hôte part
}

/** Appelé avant de changer de page : on reste dans la salle même si la connexion se coupe un instant. */
export async function keepPlayer(code) {
  const uid = await signIn();
  await onDisconnect(playerRef(code, uid)).cancel();
}

/** Enregistre le résultat de ce joueur (visible par toute la room pour le classement). */
export async function submitResult(code, result) {
  const uid = await signIn();
  await set(ref(db, "wordleRooms/" + code + "/results/" + uid), {
    score: result.score, right: result.right, wrong: result.wrong, finishedAt: serverTimestamp(),
  });
}

export async function leaveRoom(code, isHost) {
  const uid = await signIn();
  if (isHost) {
    await onDisconnect(roomRef(code)).cancel();
    await remove(roomRef(code));
  } else {
    await onDisconnect(playerRef(code, uid)).cancel();
    await remove(playerRef(code, uid));
  }
}

/** Si ce joueur ferme ou recharge la page, il est retiré de la room. */
export async function armLeave(code) {
  const uid = await signIn();
  await onDisconnect(playerRef(code, uid)).remove();
}
export async function saveResult(code, seed, r) {
  const uid = await signIn();
  await set(ref(db, "wordleRooms/" + code + "/results/" + uid),
    { seed, solved: r.solved, tries: r.tries, points: r.points, finishedAt: serverTimestamp() });
}
/** Nouvelle manche : nouvelle graine, les anciens résultats sont ignorés. */
export async function replayRoom(code) {
  await update(roomRef(code), { seed: Math.random().toString(36).slice(2, 10), startedAt: serverTimestamp() });
}
