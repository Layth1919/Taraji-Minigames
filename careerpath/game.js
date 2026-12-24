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

    // Hint chips: retired / still playing, and what the player is worth right now.
    const hint = el("div", "career-chips");
    const hintChip = el("span", "career-chip career-chip--hint", player.status === "retired" ? "Hint: retired" : "Hint: still playing");
    const worthChip = el("span", "career-chip career-chip--worth");
    hint.append(hintChip, worthChip);
    const timeline = el("div", "career-timeline");
    const form = el("form", "career-answer");
    const input = el("input", "field__input career-answer__input");
    input.type = "text";
    input.maxLength = 80;
    input.placeholder = "Enter footballer's name...";
    input.autocomplete = "off";
    input.required = true;
    input.setAttribute("aria-label", "Footballer's name");

    // Themed autocomplete, fed by players.json (so new players show up in every mode).
    // Nothing is shown while the field is empty; once the player types, only the first 5 matches appear.
    const MAX_SUGGESTIONS = 5;
    const fold = (text) => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
    const names = players.map((entry) => ({ name: entry.name, key: fold(entry.name) }));
    const field = el("div", "career-autocomplete");
    const suggestions = el("div", "career-suggestions");
    suggestions.id = "career-player-suggestions";
    suggestions.hidden = true;
    suggestions.setAttribute("role", "listbox");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", suggestions.id);
    input.setAttribute("aria-expanded", "false");
    field.append(input, suggestions);
    let matches = [];
    let active = -1;

    function closeSuggestions() {
      suggestions.hidden = true;
      active = -1;
      input.setAttribute("aria-expanded", "false");
    }

    function setActive(index) {
      active = index;
      suggestions.querySelectorAll(".career-suggestion").forEach((button, i) => {
        button.classList.toggle("is-active", i === index);
        button.setAttribute("aria-selected", i === index ? "true" : "false");
        if (i === index) button.scrollIntoView({ block: "nearest" });
      });
    }

    function pickSuggestion(name) {
      input.value = name;
      closeSuggestions();
      input.focus();
    }

    function refreshSuggestions() {
      const query = fold(input.value);
      if (!query || over) { closeSuggestions(); return; }
      const found = names
        .filter((entry) => entry.key.includes(query))
        .sort((a, b) => (b.key.startsWith(query) - a.key.startsWith(query)) || a.name.localeCompare(b.name));
      matches = found.slice(0, MAX_SUGGESTIONS);
      suggestions.textContent = "";
      if (!matches.length) suggestions.append(el("p", "career-suggestions__empty", "No player matches."));
      matches.forEach((match) => {
        const button = el("button", "career-suggestion", match.name);
        button.type = "button";
        button.setAttribute("role", "option");
        button.addEventListener("mousedown", (event) => event.preventDefault()); // keep the focus in the field
        button.addEventListener("click", () => pickSuggestion(match.name));
        suggestions.append(button);
      });
      if (found.length > MAX_SUGGESTIONS) {
        suggestions.append(el("p", "career-suggestions__meta", "Showing " + MAX_SUGGESTIONS + " of " + found.length + " players. Keep typing to narrow it down."));
      }
      active = -1;
      suggestions.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    input.addEventListener("input", refreshSuggestions);
    input.addEventListener("focus", refreshSuggestions);
    input.addEventListener("blur", () => setTimeout(closeSuggestions, 150));
    input.addEventListener("keydown", (event) => {
      if (suggestions.hidden || !matches.length) return;
      if (event.key === "ArrowDown") { event.preventDefault(); setActive((active + 1) % matches.length); }
      else if (event.key === "ArrowUp") { event.preventDefault(); setActive((active - 1 + matches.length) % matches.length); }
      else if (event.key === "Enter" && active >= 0) { event.preventDefault(); pickSuggestion(matches[active].name); }
      else if (event.key === "Escape") closeSuggestions();
    });

    const submit = el("button", "btn btn--red", "GUESS PLAYER");
    submit.type = "submit";
    form.append(field, submit);

    const actions = el("div", "career-actions");
    const skip = el("button", "btn btn--ghost", "SKIP CLUB  →");
    skip.type = "button";
    const giveUp = el("button", "btn btn--ghost career-giveup", "GIVE UP");
    giveUp.type = "button";
    actions.append(skip, giveUp);
    const feedback = el("p", "career-feedback", "Guess the player. Every wrong answer reveals only the next club.");
    const result = el("div", "career-result");
    result.hidden = true;
    wrap.append(top, hint, timeline, form, actions, feedback, result);
    root.replaceChildren(wrap);

    let fresh = -1; // index of the club that was just revealed (for the small animation)

    function renderTimeline() {
      timeline.textContent = "";
      worthChip.textContent = "Worth " + (50 + (career.length - revealed) * 10) + " pts";
      career.forEach((entry, index) => {
        const visible = index < revealed || over; // when the game ends, the whole path is shown
        const item = el("div", "career-stop" + (visible ? " career-stop--visible" : " career-stop--hidden")
          + (over && index >= revealed ? " career-stop--late" : "")
          + (index === fresh ? " career-stop--new" : ""));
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
      closeSuggestions();
      if (solved) {
        const hiddenCount = career.length - revealed;
        points += 50 + hiddenCount * 10;
        feedback.textContent = "Correct! +50 points and +10 for each club you kept hidden.";
      } else if (reason === "giveup") {
        feedback.textContent = "You gave up. The answer was " + player.name + ".";
      }
      fresh = -1;
      updateStats();
      renderTimeline();
      worthChip.hidden = true;
      result.hidden = false;
      result.replaceChildren(
        el("p", "career-result__verdict", solved ? "Correct!" : "You gave up. It was"),
        el("p", "career-result__name", player.name),
        el("p", "career-result__points", (solved ? "+" : "") + points + " pts")
      );
      if (!finished) {
        finished = true;
        onEnd({ solved, tries, points, answer: player.name });
      }
    }

    function revealNext(message) {
      if (revealed < career.length) {
        fresh = revealed;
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
      closeSuggestions();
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
    fresh = -1;
    renderTimeline();
    updateStats();
  },
};
