/* Daily Challenge avec sauvegarde locale et Quick Play sans sauvegarde. */
(async function () {
  const G = window.Game;
  const U = window.UI;
  const C = window.CONFIG;
  const params = new URLSearchParams(location.search);
  const daily = params.get("mode") === "daily";
  const day = U.dayKey();
  const KEY = C.id + ".daily";
  const STATS_KEY = C.id + ".dailyStats";
  const modeLabel = document.getElementById("mode");
  const board = document.getElementById("board");
  modeLabel.textContent = daily ? "Daily Challenge" : "Quick Play";

  function readJSON(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value && typeof value === "object" ? value : fallback;
    } catch (_) { return fallback; }
  }

  function previousDay(value) {
    const date = new Date(value + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
  }

  function readStats() {
    const stats = readJSON(STATS_KEY, {});
    return {
      lastCompletedDay: typeof stats.lastCompletedDay === "string" ? stats.lastCompletedDay : "",
      currentStreak: Math.max(0, Number(stats.currentStreak) || 0),
      bestStreak: Math.max(0, Number(stats.bestStreak) || 0),
    };
  }

  function updateStreak() {
    const stats = readStats();
    if (stats.lastCompletedDay !== day) {
      stats.currentStreak = stats.lastCompletedDay === previousDay(day) ? stats.currentStreak + 1 : 1;
      stats.bestStreak = Math.max(stats.bestStreak, stats.currentStreak);
      stats.lastCompletedDay = day;
      try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (_) { /* stockage facultatif */ }
    }
    return stats;
  }

  function shareText(state, streak) {
    const total = Math.max(0, 11 - (Array.isArray(state.visibleIndices) ? state.visibleIndices.length : 0));
    const found = Array.isArray(state.found) ? state.found.filter((index) => !state.visibleIndices.includes(index)).length : 0;
    const blocks = Array.from({ length: total }, (_, index) => index < found ? "🟩" : "⬛").join("");
    return "LINEUP QUIZ · DAILY " + day + "\n" + blocks + "\n" + state.points + " pts · " + found + "/" + total + " joueurs cachés\nStreak : " + streak + " 🔥";
  }

  async function shareResult(text) {
    if (navigator.share) {
      try { await navigator.share({ title: "Lineup Quiz", text }); return; }
      catch (error) { if (error && error.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      U.panel("Résultat copié", ["Le résultat ne contient aucun nom de joueur."], [["Fermer", () => U.close()]]);
    } catch (_) {
      U.panel("Partage indisponible", [text], [["Fermer", () => U.close()]]);
    }
  }

  const savedRecord = daily ? readJSON(KEY, null) : null;
  const saved = daily && savedRecord && savedRecord.day === day ? savedRecord.state : null;
  const stats = readStats();
  const initialStreak = stats.currentStreak;
  const data = await G.load();
  const randomSeed = daily
    ? "daily-" + day
    : "quick-" + Date.now() + "-" + (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()));

  const game = G.mount(board, {
    data,
    saved,
    mode: daily ? "daily" : "quick",
    streak: initialStreak,
    rnd: U.rng(randomSeed),
    onProgress: (state) => {
      if (!daily) return;
      const alreadyCounted = Boolean(savedRecord && savedRecord.day === day && savedRecord.statsUpdated);
      try { localStorage.setItem(KEY, JSON.stringify({ day, state, statsUpdated: alreadyCounted })); }
      catch (_) { /* Le jeu reste jouable si le navigateur bloque le stockage. */ }
    },
    onEnd: (result) => {
      const currentStats = daily ? updateStreak() : null;
      const streak = currentStats ? currentStats.currentStreak : 0;
      const nextRecord = {
        day,
        state: result.state,
        statsUpdated: daily,
        summary: { points: result.points, found: result.found, total: result.total, abandoned: result.abandoned },
      };
      if (daily) {
        try { localStorage.setItem(KEY, JSON.stringify(nextRecord)); } catch (_) { /* stockage facultatif */ }
      }
      const title = result.abandoned ? "Réponses révélées" : "Composition trouvée !";
      const lines = [
        U.el("p", "panel__score", result.points + " pts"),
        result.found + "/" + result.total + " joueurs cachés trouvés",
        result.tries + " essais",
      ];
      if (daily) lines.push("Streak : " + streak + " 🔥", "Le prochain Daily sera disponible demain.");
      else lines.push(result.abandoned ? "Tu peux relancer une nouvelle partie." : "Bien joué !");
      const actions = [];
      if (daily) actions.push(["Partager résultat", () => shareResult(shareText(result.state, streak))]);
      else actions.push(["Rejouer", () => location.reload()]);
      actions.push(["Menu", () => { location.href = "index.html"; }]);
      U.panel(title, lines, actions);
    },
  });

  /* Une partie Daily terminée reste verrouillée au rechargement et ne compte pas deux fois dans le streak. */
  const currentState = game.getState();
  if (daily && currentState.ended) {
    const currentStats = savedRecord && savedRecord.statsUpdated ? readStats() : updateStreak();
    const streak = currentStats.currentStreak;
    if (!savedRecord || !savedRecord.statsUpdated) {
      try {
        localStorage.setItem(KEY, JSON.stringify({
          day,
          state: currentState,
          statsUpdated: true,
          summary: { points: currentState.points, found: currentState.found.length, abandoned: currentState.abandoned },
        }));
      } catch (_) { /* stockage facultatif */ }
    }
    const found = currentState.found.filter((index) => !currentState.visibleIndices.includes(index)).length;
    const total = 11 - currentState.visibleIndices.length;
    const text = currentState.abandoned ? "Tu as abandonné : les réponses sont révélées." : "Cette partie Daily est déjà terminée.";
    U.panel(currentState.abandoned ? "Réponses révélées" : "Daily terminé", [
      U.el("p", "panel__score", currentState.points + " pts"),
      found + "/" + total + " joueurs cachés trouvés",
      text,
      "Streak : " + streak + " 🔥",
    ], [
      ["Partager résultat", () => shareResult(shareText(currentState, streak))],
      ["Menu", () => { location.href = "index.html"; }],
    ]);
  }
})().catch((error) => {
  console.error(error);
  document.getElementById("msg").textContent = "Impossible de charger le jeu : " + error.message;
});
