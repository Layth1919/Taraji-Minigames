/* Career Path — identify the player from the clubs in his career. */
window.Game = {
  modesText: {
    daily: "One footballer for everyone. A new challenge every 24 hours.",
    quick: "A random footballer every time you play.",
    online: "Create a room and compete on the same footballer (up to 10 players).",
  },

  async load() {
    const response = await fetch("players.json", { cache: "no-store" });
    if (!response.ok) throw new Error("players.json could not be loaded");
    const data = await response.json();
    if (!data || !Array.isArray(data.players) || data.players.length < 1) {
      throw new Error('players.json must contain a non-empty "players" array');
    }
    data.players.forEach((player, index) => {
      if (!player || typeof player.name !== "string" || !Array.isArray(player.career) || !player.career.length) {
        throw new Error("Invalid player structure at players[" + index + "]");
      }
      player.career.forEach((entry) => {
        if (!entry || typeof entry.club !== "string" || entry.start == null || entry.end == null) {
          throw new Error("Each career entry needs club, start and end");
        }
      });
    });
    return data;
  },

  mount(root, { data, rnd, saved = [], onProgress, onEnd }) {
    const { el } = window.UI;
    const players = data.players;
    const player = players[Math.floor(rnd() * players.length)];
    const career = player.career;
    let revealed = 1;
    let tries = 0;
    let points = 0;
    let over = false;
    let finished = false;

    const wrap = el("section", "career-game");
    const top = el("div", "career-topline");
    const scoreBox = el("div", "career-score");
    const scoreValue = el("strong", "career-score__value", "0");
    scoreBox.append(el("span", "career-score__label", "POINTS"), scoreValue);
    const triesBox = el("div", "career-tries");
    const triesValue = el("strong", "career-tries__value", "0");
    triesBox.append(el("span", "career-score__label", "ATTEMPTS"), triesValue);
    top.append(scoreBox, triesBox);

    const hint = el("p", "career-hint", player.status === "retired" ? "This player has retired." : "This player is still active.");
    const timeline = el("div", "career-timeline");
    const form = el("form", "career-answer");
    const input = el("input", "field__input career-answer__input");
    input.type = "text";
    input.maxLength = 80;
    input.placeholder = "Enter footballer's name...";
    input.autocomplete = "off";
    input.required = true;
    input.setAttribute("aria-label", "Footballer's name");

    // Suggestions are loaded from players.json, so adding players there
    // automatically updates the autocomplete list in every game mode.
    const suggestions = el("datalist");
    suggestions.id = "career-player-suggestions";
    players.forEach((entry) => {
      const option = el("option");
      option.value = entry.name;
      suggestions.append(option);
    });
    input.setAttribute("list", suggestions.id);

    const submit = el("button", "btn btn--red", "GUESS PLAYER");
    submit.type = "submit";
    form.append(input, suggestions, submit);

    const actions = el("div", "career-actions");
    const skip = el("button", "btn btn--ghost", "SKIP CLUB  →");
    skip.type = "button";
    const giveUp = el("button", "btn btn--ghost career-giveup", "GIVE UP");
    giveUp.type = "button";
    actions.append(skip, giveUp);
    const feedback = el("p", "career-feedback", "Guess the player. Every wrong answer reveals only the next club.");
    wrap.append(top, hint, timeline, form, actions, feedback);
    root.replaceChildren(wrap);

    function renderTimeline() {
      timeline.textContent = "";
      career.forEach((entry, index) => {
        const visible = index < revealed;
        const item = el("div", "career-stop" + (visible ? " career-stop--visible" : " career-stop--hidden"));
        const number = el("span", "career-stop__number", String(index + 1).padStart(2, "0"));
        const details = el("div", "career-stop__details");
        const club = el("strong", "career-stop__club", visible ? entry.club : "HIDDEN CLUB");
        const years = el("span", "career-stop__years", visible ? (entry.start + " — " + entry.end) : "??? — ???");
        details.append(club, years);
        item.append(number, details);
        if (!visible) item.append(el("span", "career-stop__lock", "＋10"));
        timeline.append(item);
      });
    }

    function updateStats() {
      scoreValue.textContent = String(points);
      triesValue.textContent = String(tries);
    }

    function finish(solved, reason) {
      if (over) return;
      over = true;
      input.disabled = submit.disabled = skip.disabled = giveUp.disabled = true;
      if (solved) {
        const hiddenCount = career.length - revealed;
        points += 50 + hiddenCount * 10;
        feedback.textContent = "Correct! +50 points and +10 for each club you kept hidden.";
      } else if (reason === "giveup") {
        feedback.textContent = "You gave up. The answer was " + player.name + ".";
      }
      updateStats();
      renderTimeline();
      if (!finished) {
        finished = true;
        onEnd({ solved, tries, points, answer: player.name });
      }
    }

    function revealNext(message) {
      if (revealed < career.length) {
        revealed += 1;
        renderTimeline();
        feedback.textContent = message;
      } else {
        feedback.textContent = message + " No more clubs to reveal.";
      }
    }

    function applyAction(action, replay = false) {
      if (over) return;
      if (action.type === "guess") {
        tries += 1;
        const guess = String(action.value || "").trim().toLocaleLowerCase();
        if (guess && guess === player.name.trim().toLocaleLowerCase()) {
          updateStats();
          finish(true);
        } else {
          updateStats();
          revealNext("Not quite. The next club has been revealed. Try again!");
        }
      } else if (action.type === "skip") {
        revealNext("Skipped. The next club is now visible.");
      } else if (action.type === "giveup") {
        finish(false, "giveup");
      }
      if (!replay && onProgress) onProgress(history.slice());
    }

    const history = [];
    function dispatch(action) {
      if (over) return;
      history.push(action);
      applyAction(action, false);
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (!value || over) return;
      input.value = "";
      dispatch({ type: "guess", value });
    });
    skip.addEventListener("click", () => dispatch({ type: "skip" }));
    giveUp.addEventListener("click", () => dispatch({ type: "giveup" }));

    renderTimeline();
    saved.forEach((action) => {
      if (action && ["guess", "skip", "giveup"].includes(action.type) && !over) {
        history.push(action);
        applyAction(action, true);
      }
    });
    updateStats();
  },
};
