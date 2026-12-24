/* Protège une page : sans compte complet, on va sur login.html. */
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { ref, get, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { auth, db, isVerified } from "./firebase-config.js";
import { syncDaily, startGame } from "./sync.js";

let started = false;

function toLogin() {
  const url = new URL("login.html", import.meta.url);
  url.searchParams.set("next", location.href);
  location.replace(url);
}

// Les jeux ajoutent leur score Daily ici : (window.dailyScores ||= []).push([jeu, score])
function sendScores(uid, name) {
  const send = ([game, score]) => {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    // les règles refusent un 2e score pour le même jeu le même jour
    set(ref(db, "scores/" + uid + "/" + day + "/" + game), { score: Math.max(0, Math.round(score)), name, at: serverTimestamp() })
      .catch((e) => console.warn("Score not saved:", e.message));
  };
  const waiting = window.dailyScores || [];
  window.dailyScores = { push: send };
  if (Array.isArray(waiting)) waiting.forEach(send);
}

function linkProfile() {
  const page = new URL("profile.html", import.meta.url).href;
  document.querySelectorAll(".nav a, header nav a").forEach((a) => {
    if (a.textContent !== "Trophies") return;
    a.href = page + "#trophies";
    a.removeAttribute("data-soon");
  });
}

function addLogout(username) {
  const bar = document.querySelector(".nav, header .wrap");
  if (!bar || document.getElementById("logout")) return;
  const profile = document.createElement("a");
  profile.href = new URL("profile.html", import.meta.url).href;
  profile.textContent = "👤 " + username;
  profile.style.cssText = "font:600 14px Barlow,sans-serif;color:#ffcc12";
  bar.appendChild(profile);
  const button = document.createElement("button");
  button.id = "logout";
  button.type = "button";
  button.textContent = "Log out";
  button.style.cssText = "background:none;border:1px solid #2d303c;border-radius:99px;padding:6px 14px;color:#f5f3ee;font:600 14px Barlow,sans-serif;cursor:pointer";
  button.onclick = () => signOut(auth);   // onAuthStateChanged redirige ensuite
  bar.appendChild(button);
}

onAuthStateChanged(auth, async (user) => {
  if (!isVerified(user)) return toLogin();
  try {
    const name = (await get(ref(db, "users/" + user.uid + "/username"))).val();
    if (!name) return toLogin();
    addLogout(name);
    linkProfile();
    sendScores(user.uid, name);
    if (!started) {                        // la partie du compte est chargée avant le jeu
      started = true;
      await syncDaily(user.uid);
      startGame();
    }
    document.documentElement.style.visibility = "";
  } catch (e) {
    toLogin();                            // login.html affiche l'erreur
  }
});
