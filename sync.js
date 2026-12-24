/* La partie Daily appartient au compte : copie entre le navigateur et users/{uid}/daily. */
import { ref, get, set } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { db } from "./firebase-config.js";

// clés localStorage des jeux (les clés Firebase n'acceptent pas les points)
const KEYS = ["footballBingo.daily.v1", "careerpath.daily", "missing11.daily", "missing11.dailyStats", "nameWordle.daily"];
const dbKey = (k) => k.replace(/\./g, "_");
const OWNER = "daily.owner", TIMES = "daily.times";

export async function syncDaily(uid) {
  let saveLocal, send;
  try {
    const path = "users/" + uid + "/daily";
    const owner = localStorage.getItem(OWNER);
    const cloud = (await Promise.race([
      get(ref(db, path)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
    ])).val() || {};
    const times = JSON.parse(localStorage.getItem(TIMES) || "{}");
    send = (key, v, t) => set(ref(db, path + "/" + dbKey(key)), { v, t })
      .catch((e) => console.warn("Game not saved to account:", e.message));
    saveLocal = Storage.prototype.setItem.bind(localStorage);

    KEYS.forEach((key) => {
      const remote = cloud[dbKey(key)];
      const local = localStorage.getItem(key);
      // le local n'est gardé que s'il est à ce compte (ou à personne) et plus récent
      const keepLocal = local !== null && (owner === uid || owner === null) && (!remote || (times[key] || 0) > remote.t);
      if (keepLocal) send(key, local, times[key] || Date.now());
      else if (remote) { saveLocal(key, remote.v); times[key] = remote.t; }
      else { localStorage.removeItem(key); delete times[key]; }   // partie d'un autre compte
    });
    saveLocal(OWNER, uid);
    saveLocal(TIMES, JSON.stringify(times));

    // ensuite, chaque sauvegarde d'un jeu part aussi dans le compte
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      original.call(this, key, value);
      if (this !== localStorage || !KEYS.includes(key)) return;
      times[key] = Date.now();
      saveLocal(TIMES, JSON.stringify(times));
      send(key, String(value), times[key]);
    };
  } catch (e) {
    console.warn("Account sync unavailable:", e.message);   // le jeu reste jouable en local
  }
}

/** Lance, dans l'ordre, les scripts marqués type="text/x-game". */
export function startGame() {
  document.querySelectorAll('script[type="text/x-game"]').forEach((waiting) => {
    const script = document.createElement("script");
    script.src = waiting.getAttribute("src");
    script.async = false;
    document.body.appendChild(script);
  });
}
