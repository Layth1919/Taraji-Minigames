(async function () {
  const W = window.NameWordle, U = window.UI;
  const daily = document.body.dataset.mode === "daily";
  const KEY = "nameWordle.daily", day = W.dailyKey(), max = daily ? W.CONFIG.dailyMaxTries : W.CONFIG.quickMaxTries;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const names = await U.names();
  const nom = daily ? W.dailyPlayer(names) : W.randomPlayer(names);
  const answer = U.answerOf(nom);
  const store = read();
  const menu = ["Menu", () => { location.href = "index.html"; }];
  U.game({
    answer, max,
    guesses: daily ? store[day] || [] : [],
    onGuess: (list) => {
      if (!daily) return;
      const s = read(); s[day] = list;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    },
    onEnd: (list) => {
      const r = W.score(list, answer, max);
      if (daily) (window.dailyScores = window.dailyScores || []).push(["wordle", r.points]);
      const squares = list.map((g) => W.evaluate(g, answer).map((c) => ({ green: "🟩", orange: "🟧", gray: "⬛" })[c]).join("")).join("\n");
      const share = ["Share result", async (b) => {
        const text = "Name Wordle " + day + " " + (r.solved ? r.tries : "X") + "/" + max + "\n" + squares;
        try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch (e) { b.textContent = "Copy failed"; }
      }];
      const again = ["Play again", () => location.reload()];
      U.panel(r.solved ? "Found it" : "Full time", [nom, U.el("p", "panel__score", r.points + " pts"),
        daily ? "Come back after midnight for the next player." : ""], [daily ? share : again, menu]);
    },
  });
})().catch((e) => { console.error(e); document.getElementById("msg").textContent = "Can't load players. Open the game from a web server."; });
