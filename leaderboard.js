/* Leaderboard de la page principale, mis à jour en direct. */
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { auth, db, isVerified } from "./firebase-config.js";
import { ranking, sorted } from "./leaderboard-data.js";

const $ = (id) => document.getElementById(id);
let scores = null, period = "today", stop = null;
let avatars = {}, shown = "";

function line(rank, row, me, i) {
  const li = document.createElement("li");
  const place = document.createElement("span"), photo = document.createElement("img");
  const name = document.createElement("span"), points = document.createElement("b");
  place.className = "rank";
  place.textContent = ["🥇", "🥈", "🥉"][rank - 1] || rank;
  const data = avatars[row.uid];
  photo.src = typeof data === "string" && data.startsWith("data:image/") ? data : "icons/est-logo.png";
  photo.alt = "";
  name.className = "who";
  name.textContent = row.name;
  points.textContent = Math.floor(row[period] / 100) + " pts";   // affiché arrondi vers le bas
  if (row.uid === me) li.className = "me";
  li.style.setProperty("--i", i);
  li.append(place, photo, name, points);
  return li;
}

function render() {
  if (!scores) return;
  const me = auth.currentUser && auth.currentUser.uid;
  const rows = ranking(scores, Date.now());
  const list = sorted(rows, period);
  const items = list.slice(0, 10).map((r, i) => line(i + 1, r, me, i));
  const mine = list.findIndex((r) => r.uid === me);
  if (mine >= 10) items.push(line(mine + 1, list[mine], me, 10));
  // animation seulement au premier affichage et au changement de période
  $("board").classList.toggle("enter", shown !== period);
  shown = period;
  $("board").replaceChildren(...items);
  $("board-empty").textContent = list.length ? "" : "No points yet. Play a daily!";
  const own = rows.find((r) => r.uid === me);
  $("streak").textContent = "🔥 Streak: " + (own ? own.streak : 0) + " day(s)";
}

document.querySelectorAll("[data-period]").forEach((button) => {
  button.onclick = () => {
    period = button.dataset.period;
    document.querySelectorAll("[data-period]").forEach((b) => b.setAttribute("aria-pressed", b === button));
    render();
  };
});

onAuthStateChanged(auth, (user) => {
  if (stop || !isVerified(user)) return;
  onValue(ref(db, "avatars"), (snap) => { avatars = snap.val() || {}; render(); },
    (error) => console.warn("Avatars:", error.message));
  stop = onValue(ref(db, "scores"), (snap) => { scores = snap.val() || {}; render(); },
    (error) => { console.error(error); $("board-empty").textContent = "Leaderboard unavailable."; });
});
setInterval(render, 60000);   // changement de jour
