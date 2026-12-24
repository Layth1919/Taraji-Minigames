import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { ref, get, set, remove } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { auth, db, isVerified } from "./firebase-config.js";
import { ranking, sorted, trophies } from "./leaderboard-data.js";

const $ = (id) => document.getElementById(id);
const DEFAULT = "icons/est-logo.png";
const say = (text) => { $("message").textContent = text; };
const points = (units) => Math.floor(units / 100);
let uid = null;

function box(container, value, label, cls) {
  const div = document.createElement("div"), strong = document.createElement("strong");
  div.className = "box " + (cls || "");
  strong.textContent = value;
  div.append(strong, label);
  $(container).appendChild(div);
}

function show(name, rows) {
  const me = rows.find((r) => r.uid === uid) ||
    { today: 0, week: 0, all: 0, streak: 0, bestStreak: 0, days: new Map(), games: {} };
  const rank = sorted(rows, "all").findIndex((r) => r.uid === uid) + 1;
  $("name").textContent = name;
  $("total").textContent = points(me.all) + " pts";
  ["stats", "games", "cups"].forEach((id) => $(id).replaceChildren());

  box("stats", "🔥 " + me.streak, "Current streak");
  box("stats", me.bestStreak, "Best streak");
  box("stats", rank ? "#" + rank : "-", "Rank (all time)");
  box("stats", points(me.today), "Points today");
  box("stats", points(me.week), "Points this week");
  box("stats", me.days.size, "Days played");

  [["missing11", "Missing 11"], ["careerpath", "Career Path"], ["bingo", "EST Bingo"], ["wordle", "Name Wordle"]]
    .forEach(([id, label]) => box("games", me.games[id] ?? "-", label));

  trophies(me, rows).forEach(([file, label, count]) => {
    box("cups", "×" + count, label, count ? "on" : "off");
    const card = $("cups").lastChild, icon = document.createElement("img");
    card.querySelector("strong").className = "count";
    icon.src = "icons/trophies/" + file + ".png";       // remplace ces fichiers par tes icônes
    icon.alt = "";
    card.prepend(icon);
  });

  if (location.hash === "#trophies") $("trophies").scrollIntoView();
}

/** Recadre en carré et réduit à 192 px, pour garder une image légère. */
async function shrink(file) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, 192, 192);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 192, 192);
  return canvas.toDataURL("image/jpeg", 0.85);
}

$("change").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file) return;
  try {
    const data = await shrink(file);
    await set(ref(db, "users/" + uid + "/avatar"), data);
    await set(ref(db, "avatars/" + uid), data).catch((e) => console.warn(e.message));
    $("avatar").src = data;
    const chip = document.querySelector(".me-chip img");
    if (chip) chip.src = data;
    say("Photo saved.");
  } catch (e) { console.error(e); say("Could not save this photo."); }
};
$("reset").onclick = async () => {
  try {
    await remove(ref(db, "users/" + uid + "/avatar"));
    await remove(ref(db, "avatars/" + uid)).catch((e) => console.warn(e.message));
    $("avatar").src = DEFAULT;
    const chip = document.querySelector(".me-chip img");
    if (chip) chip.src = DEFAULT;
    say("");
  } catch (e) { console.error(e); say("Could not change the photo."); }
};

onAuthStateChanged(auth, async (user) => {
  if (uid || !isVerified(user)) return;
  uid = user.uid;
  const created = user.metadata && user.metadata.creationTime;
  if (created) $("since").textContent = "Member since " + new Date(created).toLocaleDateString("en-GB");
  try {
    const [name, avatar, scores] = await Promise.all(
      ["users/" + uid + "/username", "users/" + uid + "/avatar", "scores"].map(async (p) => (await get(ref(db, p))).val()));
    if (avatar) $("avatar").src = avatar;
    show(name || "", ranking(scores, Date.now()));
  } catch (e) { console.error(e); say("Profile unavailable."); }
});
