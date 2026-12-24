/* Daily Challenge (game.html?mode=daily) et Quick Play (game.html). */
(async function () {
  const G = window.Game, U = window.UI, C = window.CONFIG;
  const daily = new URLSearchParams(location.search).get("mode") === "daily";
  const day = U.dayKey(), KEY = C.id + ".daily";
  document.getElementById("mode").textContent = daily ? "Daily Challenge" : "Quick Play";

  let saved = [];
  if (daily) {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.day === day) saved = s.moves; } catch (e) {}
  }
  /* Après "View my game" : en Quick Play, un bouton pour rejouer sous le plateau. */
  let bar = null;
  function showBar() {
    if (bar || daily) return;
    bar = U.el("div", "panel__actions");
    const b = U.el("button", "btn btn--red", "Play again"); b.type = "button"; b.onclick = () => location.reload();
    bar.append(b); document.getElementById("board").after(bar);
  }

  const data = await G.load();
  G.mount(document.getElementById("board"), {
    data, saved,
    rnd: U.rng(daily ? "daily-" + day : Math.random()),
    onProgress: (moves) => { if (daily) try { localStorage.setItem(KEY, JSON.stringify({ day, moves })); } catch (e) {} },
    onEnd: (r) => (daily && (window.dailyScores = window.dailyScores || []).push(["careerpath", r.points]), U.panel(r.solved ? "Found it" : "Full time",
      [r.answer, U.el("p", "panel__score", r.points + " pts"), daily ? "Come back after midnight." : ""],
      [...(daily ? [] : [["Play again", () => location.reload()]]), ["Menu", () => { location.href = "index.html"; }], ["View my game", () => { U.close(); showBar(); }]])),
  });
})().catch((e) => { console.error(e); document.getElementById("msg").textContent = "Can't load the game: " + e.message; });
