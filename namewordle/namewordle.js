/**
 * Name Wordle — moteur du jeu (sans interface, sans Firebase).
 * Marche dans le navigateur (window.NameWordle) et dans Node (require).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NameWordle = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ===== TOUS LES RÉGLAGES ICI =====
  const CONFIG = {
    dailyMaxTries: 8,
    quickMaxTries: 8,
    onlineMaxTries: 15,
    onlineMaxPlayers: 10,
    // Points
    pointsPerLetterSolved: 10,   // trouvé : nb de lettres x ça
    bonusPerEmptyLine: 20,       // trouvé : chaque ligne non utilisée x ça
    pointsPerGreenNotSolved: 5,  // pas trouvé : chaque lettre à la bonne place (distincte) x ça
  };

  /** "Tlemçani" -> "TLEMCANI" (lettres A-Z seulement). */
  function normalize(name) {
    return String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toUpperCase().replace(/[^A-Z]/g, "");
  }

  /** Réponse à deviner : "full" = nom complet, "last" = dernier mot seulement. */
  function toAnswer(name, how) {
    const parts = String(name).trim().split(/\s+/);
    return normalize(how === "last" ? parts[parts.length - 1] : name);
  }

  /** Couleur de chaque lettre : "green" | "orange" | "gray" (règle du Wordle pour les doublons). */
  function evaluate(guess, answer) {
    const g = normalize(guess).split(""), a = answer.split("");
    const res = new Array(g.length).fill("gray");
    const left = {};
    a.forEach((ch, i) => { if (g[i] === ch) res[i] = "green"; else left[ch] = (left[ch] || 0) + 1; });
    g.forEach((ch, i) => {
      if (res[i] !== "green" && left[ch] > 0) { res[i] = "orange"; left[ch]--; }
    });
    return res;
  }

  /** Points d'une manche. guesses = liste de mots essayés. */
  function score(guesses, answer, maxTries, cfg) {
    cfg = Object.assign({}, CONFIG, cfg || {});
    const solved = guesses.some((g) => normalize(g) === answer);
    if (solved) {
      const used = guesses.findIndex((g) => normalize(g) === answer) + 1;
      return { solved: true, tries: used,
        points: answer.length * cfg.pointsPerLetterSolved + (maxTries - used) * cfg.bonusPerEmptyLine };
    }
    const greens = new Set();
    guesses.forEach((g) => evaluate(g, answer).forEach((c, i) => { if (c === "green") greens.add(i); }));
    return { solved: false, tries: guesses.length, points: greens.size * cfg.pointsPerGreenNotSolved };
  }

  /**
   * Classement en ligne. results = [{ id, solved, tries, ms }].
   * Trouvé : moins d'essais d'abord, puis le plus rapide. Pas trouvé : toujours après, du plus rapide au plus lent.
   */
  function rank(results) {
    return results.slice().sort((x, y) => {
      if (x.solved !== y.solved) return x.solved ? -1 : 1;
      if (x.solved && x.tries !== y.tries) return x.tries - y.tries;
      return x.ms - y.ms;
    });
  }

  // ---- Joueur du jour (change à 00:00 heure de Tunisie, pas de répétition avant d'avoir fait le tour de la liste) ----
  function dailyKey(date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" })
      .format(date || new Date());
  }
  function hash(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function rng(seed) {
    let a = hash(String(seed));
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  /** Nom du joueur du jour (même résultat pour tout le monde). */
  function dailyPlayer(names, date) {
    const day = Math.floor(Date.parse(dailyKey(date) + "T00:00:00Z") / 86400000);
    const cycle = Math.floor(day / names.length);          // nouveau mélange à chaque tour complet
    return shuffled(names, rng("daily-" + cycle))[day % names.length];
  }
  /** Joueur au hasard (quick game) ; avec une graine : même joueur pour tous (room en ligne). */
  function randomPlayer(names, seed) {
    const r = seed == null ? Math.random : rng(seed);
    return names[Math.floor(r() * names.length)];
  }

  return { CONFIG, normalize, toAnswer, evaluate, score, rank, dailyKey, dailyPlayer, randomPlayer };
});
