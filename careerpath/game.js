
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

    scoreBox.append(
      el("span", "career-score__label", "POINTS"),
      scoreValue
    );

    const triesBox = el("div", "career-tries");
    const triesValue = el("strong", "career-tries__value", "0");

    triesBox.append(
      el("span", "career-score__label", "ATTEMPTS"),
      triesValue
    );

    top.append(scoreBox, triesBox);

    const hint = el(
      "p",
      "career-hint",
      player.status === "retired"
        ? "This player has retired."
        : "This player is still active."
    );

    const timeline = el("div", "career-timeline");
    const form = el("form", "career-answer");
    const autocomplete = el("div", "career-autocomplete");

    const input = el("input", "field__input career-answer__input");
    input.type = "text";
    input.id = "career-player-input";
    input.maxLength = 80;
    input.placeholder = "Enter footballer's name...";
    input.autocomplete = "off";
    input.required = true;

    input.setAttribute("aria-label", "Footballer's name");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", "career-player-suggestions");
    input.setAttribute("aria-expanded", "false");

    const suggestions = el("div", "career-suggestions");
    suggestions.id = "career-player-suggestions";
    suggestions.setAttribute("role", "listbox");
    suggestions.setAttribute("aria-label", "Player suggestions");
    suggestions.hidden = true;

    autocomplete.append(input, suggestions);

    const submit = el("button", "btn btn--red", "GUESS PLAYER");
    submit.type = "submit";

    form.append(autocomplete, submit);

    const actions = el("div", "career-actions");

    const skip = el("button", "btn btn--ghost", "SKIP CLUB  →");
    skip.type = "button";

    const giveUp = el("button", "btn btn--ghost career-giveup", "GIVE UP");
    giveUp.type = "button";

    actions.append(skip, giveUp);

    const feedback = el(
      "p",
      "career-feedback",
      "Guess the player. Every wrong answer reveals only the next club."
    );

    wrap.append(top, hint, timeline, form, actions, feedback);
    root.replaceChildren(wrap);

    // AUTOCOMPLETE
    // Opens immediately on focus.
    // Matches names starting with the typed letters.
    // Displays a maximum of five suggestions.

    const playerNames = [...new Map(
      players
        .map((item) => String(item.name || "").trim())
        .filter(Boolean)
        .map((name) => [
          name.normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLocaleLowerCase(),
          name
        ])
    ).values()];

    let matchingNames = [];
    let activeSuggestion = -1;

    function normalizeName(value) {
      return String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLocaleLowerCase();
    }

    function closeSuggestions() {
      suggestions.hidden = true;
      suggestions.textContent = "";

      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");

      activeSuggestion = -1;
    }

    function setActiveSuggestion(index) {
      activeSuggestion = index;

      const options = suggestions.querySelectorAll("[role='option']");

      options.forEach((option, optionIndex) => {
        const active = optionIndex === activeSuggestion;

        option.classList.toggle("is-active", active);
        option.setAttribute(
          "aria-selected",
          active ? "true" : "false"
        );
      });

      if (activeSuggestion >= 0 && options[activeSuggestion]) {
        input.setAttribute(
          "aria-activedescendant",
          options[activeSuggestion].id
        );

        options[activeSuggestion].scrollIntoView({
          block: "nearest"
        });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    }

    function chooseSuggestion(name) {
      input.value = name;
      closeSuggestions();
      input.focus();
    }

    function renderSuggestions() {
      const query = normalizeName(input.value);

      const matches = query
        ? playerNames.filter((name) =>
            normalizeName(name).startsWith(query)
          )
        : playerNames;

      matchingNames = matches.slice(0, 5);
      activeSuggestion = -1;

      suggestions.textContent = "";
      input.removeAttribute("aria-activedescendant");

      if (!matches.length) {
        const empty = el(
          "p",
          "career-suggestions__empty",
          "No players start with this text."
        );

        suggestions.append(empty);
      } else {
        matchingNames.forEach((name, index) => {
          const option = el(
            "button",
            "career-suggestion",
            name
          );

          option.type = "button";
          option.id = "career-player-option-" + index;

          option.setAttribute("role", "option");
          option.setAttribute("aria-selected", "false");

          option.addEventListener("pointerdown", (event) => {
            event.preventDefault();
          });

          option.addEventListener("click", () => {
            chooseSuggestion(name);
          });

          suggestions.append(option);
        });

        if (matches.length > 5) {
          suggestions.append(
            el(
              "p",
              "career-suggestions__meta",
              "Showing 5 of " + matches.length +
              " — type more letters to narrow the list."
            )
          );
        } else if (!query) {
          suggestions.append(
            el(
              "p",
              "career-suggestions__meta",
              "Showing " + matches.length +
              " of " + playerNames.length +
              " players — type to search."
            )
          );
        }
      }

      suggestions.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    input.addEventListener("focus", renderSuggestions);

    input.addEventListener("click", () => {
      if (suggestions.hidden) {
        renderSuggestions();
      }
    });

    input.addEventListener("input", renderSuggestions);
    input.addEventListener("blur", closeSuggestions);

    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeSuggestions();

      } else if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp"
      ) {
        if (suggestions.hidden) {
          renderSuggestions();
        }

        if (matchingNames.length) {
          event.preventDefault();

          const direction =
            event.key === "ArrowDown" ? 1 : -1;

          const next = activeSuggestion + direction;

          const wrapped = next < 0
            ? matchingNames.length - 1
            : next >= matchingNames.length
              ? 0
              : next;

          setActiveSuggestion(wrapped);
        }

      } else if (
        event.key === "Enter" &&
        !suggestions.hidden &&
        activeSuggestion >= 0
      ) {
        event.preventDefault();

        chooseSuggestion(
          matchingNames[activeSuggestion]
        );
      }
    });

    // CAREER TIMELINE

    function renderTimeline() {
      timeline.textContent = "";

      career.forEach((entry, index) => {
        const visible = index < revealed;

        const item = el(
          "div",
          "career-stop" +
          (visible
            ? " career-stop--visible"
            : " career-stop--hidden")
        );

        const number = el(
          "span",
          "career-stop__number",
          String(index + 1).padStart(2, "0")
        );

        const details = el("div", "career-stop__details");

        const club = el(
          "strong",
          "career-stop__club",
          visible ? entry.club : "HIDDEN CLUB"
        );

        const years = el(
          "span",
          "career-stop__years",
          visible
            ? entry.start + " — " + entry.end
            : "??? — ???"
        );

        details.append(club, years);
        item.append(number, details);

        if (!visible) {
          item.append(
            el("span", "career-stop__lock", "＋10")
          );
        }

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

      input.disabled =
        submit.disabled =
        skip.disabled =
        giveUp.disabled = true;

      if (solved) {
        const hiddenCount = career.length - revealed;

        points += 50 + hiddenCount * 10;

        feedback.textContent =
          "Correct! +50 points and +10 for each club you kept hidden.";

      } else if (reason === "giveup") {
        feedback.textContent =
          "You gave up. The answer was " + player.name + ".";
      }

      updateStats();
      renderTimeline();

      if (!finished) {
        finished = true;

        onEnd({
          solved,
          tries,
          points,
          answer: player.name
        });
      }
    }

    function revealNext(message) {
      if (revealed < career.length) {
        revealed += 1;
        renderTimeline();

        feedback.textContent = message;
      } else {
        feedback.textContent =
          message + " No more clubs to reveal.";
      }
    }

    function applyAction(action, replay = false) {
      if (over) return;

      if (action.type === "guess") {
        tries += 1;

        const guess = String(action.value || "")
          .trim()
          .toLocaleLowerCase();

        if (
          guess &&
          guess === player.name.trim().toLocaleLowerCase()
        ) {
          updateStats();
          finish(true);

        } else {
          updateStats();

          revealNext(
            "Not quite. The next club has been revealed. Try again!"
          );
        }

      } else if (action.type === "skip") {
        revealNext(
          "Skipped. The next club is now visible."
        );

      } else if (action.type === "giveup") {
        finish(false, "giveup");
      }

      if (!replay && onProgress) {
        onProgress(history.slice());
      }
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

      closeSuggestions();
      input.value = "";

      dispatch({
        type: "guess",
        value
      });
    });

    skip.addEventListener("click", () => {
      dispatch({ type: "skip" });
    });

    giveUp.addEventListener("click", () => {
      dispatch({ type: "giveup" });
    });

    renderTimeline();

    saved.forEach((action) => {
      if (
        action &&
        ["guess", "skip", "giveup"].includes(action.type) &&
        !over
      ) {
        history.push(action);
        applyAction(action, true);
      }
    });

    updateStats();
  },
};
