/**
 * Football Bingo — générateur de partie
 *
 * Une partie = une grille de 16 critères + une liste de 40 à 49 joueurs.
 * Garantie : il existe 16 joueurs DIFFÉRENTS dans la liste, un par critère,
 * donc la grille peut toujours être remplie à 100 %.
 *
 * Marche dans le navigateur (window.FootballBingo) et dans Node (require).
 * Même graine (seed) => exactement la même partie pour tout le monde.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FootballBingo = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DEFAULTS = {
    gridSize: 16,        // nombre de cases
    listMin: 40,         // taille minimale de la liste de joueurs
    listMaxExclusive: 50, // la liste a strictement moins de 50 joueurs
    maxCombos: 5,        // au plus 5 critères combinés (2 conditions) par grille
    maxGoalkeeper: 1,    // au plus 1 critère "Gardien" par grille
    maxAttempts: 500,
  };

  // ---------- Aléatoire à graine ----------
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeRng(seed) { return mulberry32(xmur3(String(seed))); }

  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Graine du défi quotidien : la date du jour en heure de Tunisie, ex. "2026-10-29". */
  function dailySeed(date) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(date || new Date());
  }

  // ---------- Règles des critères ----------
  // Exemples : "club=Club africain", "nat=Nigeria", "ligue=France", "poste=Gardien",
  // "trophee=Coupe de Tunisie", "clubs>=2", "etranger",
  // et les combinés : "club=Club africain & poste=Défenseur"
  function parseCondition(cond) {
    cond = cond.trim();
    let m;
    if ((m = cond.match(/^club=(.+)$/))) return (p) => p.clubs.includes(m[1]);
    if ((m = cond.match(/^nat=(.+)$/))) return (p) => p.nationalites.includes(m[1]);
    if ((m = cond.match(/^ligue=(.+)$/))) return (p) => (p.ligues || []).includes(m[1]);
    if ((m = cond.match(/^poste=(.+)$/))) return (p) => p.poste === m[1];
    if ((m = cond.match(/^trophee=(.+)$/))) return (p) => (p.trophees || []).includes(m[1]);
    if ((m = cond.match(/^clubs>=(\d+)$/))) return (p) => p.clubs.length >= +m[1];
    if ((m = cond.match(/^clubs==(\d+)$/))) return (p) => p.clubs.length === +m[1];
    if ((m = cond.match(/^nats>=(\d+)$/))) return (p) => p.nationalites.length >= +m[1];
    if ((m = cond.match(/^trophees>=(\d+)$/))) return (p) => (p.trophees || []).length >= +m[1];
    if (cond === "etranger") return (p) => p.nationalites.length > 0 && !p.nationalites.includes("Tunisie");
    throw new Error("Règle inconnue : " + cond);
  }
  function compileRule(rule) {
    const conds = rule.split("&").map((s) => s.trim());
    const fns = conds.map(parseCondition);
    return { conds, test: (p) => fns.every((f) => f(p)) };
  }
  /** Ajoute à chaque critère : test(), conds[], estCombine, estGardien. */
  function prepareCriteria(criteres) {
    return criteres.filter((c) => c.actif !== false).map((c) => {
      const { conds, test } = compileRule(c.regle);
      return Object.assign({}, c, {
        conds, test,
        estCombine: conds.length > 1,
        estGardien: conds.includes("poste=Gardien"),
      });
    });
  }
  // deux critères sont redondants si les conditions de l'un contiennent celles de l'autre
  function redondants(a, b) {
    const sa = new Set(a.conds), sb = new Set(b.conds);
    const aInB = a.conds.every((x) => sb.has(x));
    const bInA = b.conds.every((x) => sa.has(x));
    return aInB || bInA;
  }

  // ---------- Choix de la grille ----------
  function pickGrid(criteria, rnd, opt) {
    const grid = [];
    let combos = 0, gardiens = 0;
    // mélange pondéré : un critère de poids 2 a 2 fois plus de chances d'être tiré tôt
    const weighted = criteria
      .map((c) => ({ c, k: -Math.log(1 - rnd()) / (c.poids > 0 ? c.poids : 1) }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.c);
    for (const c of weighted) {
      if (grid.length === opt.gridSize) break;
      if (c.estCombine && combos >= opt.maxCombos) continue;
      if (c.estGardien && gardiens >= opt.maxGoalkeeper) continue;
      if (grid.some((g) => redondants(g, c))) continue;
      grid.push(c);
      if (c.estCombine) combos++;
      if (c.estGardien) gardiens++;
    }
    return grid.length === opt.gridSize ? grid : null;
  }

  // ---------- Couplage critères <-> joueurs (chemins augmentants) ----------
  // Renvoie, pour chaque critère (même ordre que la grille), un joueur différent, ou null.
  function matchPlayers(grid, players, rnd) {
    const cand = grid.map((c) => shuffle(players.filter((p) => c.test(p)), rnd));
    const owner = new Map(); // joueur -> index du critère
    function assign(ci, seen) {
      for (const p of cand[ci]) {
        if (seen.has(p)) continue;
        seen.add(p);
        if (!owner.has(p) || assign(owner.get(p), seen)) { owner.set(p, ci); return true; }
      }
      return false;
    }
    // critères les plus rares d'abord : moins de retours en arrière
    const order = grid.map((_, i) => i).sort((a, b) => cand[a].length - cand[b].length);
    for (const ci of order) if (!assign(ci, new Set())) return null;
    const result = new Array(grid.length);
    for (const [p, ci] of owner) result[ci] = p;
    return result;
  }

  // ---------- Génération d'une partie ----------
  function generateGame(params) {
    const opt = Object.assign({}, DEFAULTS, params.options || {});
    const criteria = params.prepared ? params.criteres : prepareCriteria(params.criteres);
    const players = params.players;
    const rnd = makeRng(params.seed);

    for (let attempt = 1; attempt <= opt.maxAttempts; attempt++) {
      const grid = pickGrid(criteria, rnd, opt);
      if (!grid) continue;
      const guaranteed = matchPlayers(grid, players, rnd);
      if (!guaranteed) continue; // grille impossible avec ces données -> on retire une autre

      const size = opt.listMin + Math.floor(rnd() * (opt.listMaxExclusive - opt.listMin));
      const chosen = new Set(guaranteed);
      const others = shuffle(players.filter((p) => !chosen.has(p)), rnd).slice(0, size - guaranteed.length);
      const list = shuffle(guaranteed.concat(others), rnd);

      const solution = {};
      grid.forEach((c, i) => { solution[c.id] = guaranteed[i].nom; });
      return {
        seed: String(params.seed),
        attempts: attempt,
        grid: grid.map((c) => ({ id: c.id, texte: c.texte })),
        players: list,       // dans l'ordre d'apparition
        solution,            // critère -> un joueur garanti (pour vérification / score maximal)
      };
    }
    throw new Error("Impossible de générer une grille valide avec ces données.");
  }

  /** Les cases du joueur qui correspondent à un joueur donné (pour valider un placement). */
  function matchingCells(game, preparedCriteria, player) {
    const byId = new Map(preparedCriteria.map((c) => [c.id, c]));
    return game.grid.filter((g) => byId.get(g.id).test(player)).map((g) => g.id);
  }

  return { DEFAULTS, generateGame, prepareCriteria, matchingCells, dailySeed, makeRng, shuffle };
});
