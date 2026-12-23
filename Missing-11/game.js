/* Gameplay Lineup Quiz. Les matches et les noms viennent uniquement des JSON. */
(function () {
  const U = window.UI;
  const el = U.el;

  const POSITIONS = {
    GK: [50, 89],
    RB: [84, 72],
    RCB: [62, 75],
    LCB: [38, 75],
    LB: [16, 72],
    RCM: [72, 52],
    CM: [50, 52],
    LCM: [28, 52],
    RW: [82, 26],
    ST: [50, 19],
    LW: [18, 26],
  };

  function normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase()
      .replace(/[’']/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, " ");
  }

  function safeNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  window.Game = {
    modesText: {
      daily: "The same match and starting clues for everyone, every day.",
      quick: "Rebuild a starting XI in your own time.",
      online: "Challenge a friend: 2 minutes, same match, live scores.",
    },

    async load() {
      const [matchesResponse, playersResponse] = await Promise.all([
        fetch("matches.json", { cache: "no-store" }),
        fetch("liste.json", { cache: "no-store" }),
      ]);
      if (!matchesResponse.ok) throw new Error("Impossible de charger matches.json (" + matchesResponse.status + ").");
      if (!playersResponse.ok) throw new Error("Impossible de charger liste.json (" + playersResponse.status + ").");

      const [matches, playerNames] = await Promise.all([matchesResponse.json(), playersResponse.json()]);
      if (!Array.isArray(matches) || matches.length === 0) throw new Error("matches.json doit contenir au moins un match.");
      if (!Array.isArray(playerNames) || playerNames.some((name) => typeof name !== "string")) {
        throw new Error("liste.json doit être un tableau de chaînes de caractères.");
      }

      matches.forEach((match, index) => {
        if (!match || !match.id || !match.competition || !match.date || !match.stade ||
            !Array.isArray(match.equipes) || match.equipes.length !== 2 || !match.score ||
            !match.equipe_affichee || !match.formation || !Array.isArray(match.joueurs) || match.joueurs.length !== 11) {
          throw new Error("Format invalide dans matches.json, match n°" + (index + 1) + ".");
        }
        if (!match.joueurs.every((player) => player && typeof player.nom === "string" && player.nom.trim() && typeof player.poste === "string")) {
          throw new Error("Chaque joueur doit avoir un nom et un poste dans matches.json.");
        }
        const listed = new Set(playerNames.map(normalize));
        const missing = match.joueurs.find((player) => !listed.has(normalize(player.nom)));
        if (missing) throw new Error('Le joueur "' + missing.nom + '" manque dans liste.json.');
      });

      return { matches, playerNames };
    },

    mount(root, options) {
      const opts = options || {};
      const data = opts.data;
      const rnd = typeof opts.rnd === "function" ? opts.rnd : () => 0.5;
      const saved = opts.saved && typeof opts.saved === "object" ? opts.saved : {};
      const mode = opts.mode || "solo";
      const online = mode === "online";
      const daily = mode === "daily";
      const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : () => {};
      const onEnd = typeof opts.onEnd === "function" ? opts.onEnd : () => {};
      const matches = data.matches;
      const match = matches.find((item) => item.id === saved.matchId) || matches[Math.floor(rnd() * matches.length)];
      const players = match.joueurs;
      const allIndices = players.map((_, index) => index);

      function shuffled(source) {
        const result = source.slice();
        for (let i = result.length - 1; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1));
          [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
      }

      let visibleIndices;
      if (online) {
        visibleIndices = [];
      } else if (Array.isArray(saved.visibleIndices) && saved.visibleIndices.every((n) => Number.isInteger(n) && n >= 0 && n < players.length)) {
        visibleIndices = saved.visibleIndices.slice();
      } else {
        const visibleCount = 2 + Math.floor(rnd() * 2);
        visibleIndices = shuffled(allIndices).slice(0, visibleCount);
      }

      const state = {
        matchId: match.id,
        visibleIndices,
        found: Array.isArray(saved.found) ? saved.found.filter((n) => Number.isInteger(n) && n >= 0 && n < players.length) : [],
        attempts: saved.attempts && typeof saved.attempts === "object" ? { ...saved.attempts } : {},
        hinted: Array.isArray(saved.hinted) ? saved.hinted.filter((n) => Number.isInteger(n) && n >= 0 && n < players.length) : [],
        points: safeNumber(saved.points),
        ended: Boolean(saved.ended),
        abandoned: Boolean(saved.abandoned),
        endReason: saved.endReason || "",
        bonusAwarded: Boolean(saved.bonusAwarded),
      };

      const hiddenIndices = allIndices.filter((index) => !visibleIndices.includes(index));
      const selectedIndex = { value: null };
      const slotButtons = [];
      let timerHandle = null;
      let lastMessage = "";
      let opponentScore = null;
      let opponentName = "Adversaire";
      let lastEndResult = null;

      const page = el("div", "lineup-game");
      const matchHeader = el("section", "match-header");
      const competition = el("p", "match-header__competition", match.competition);
      const teams = el("div", "match-header__teams");
      const home = el("span", "match-header__team", match.equipes[0]);
      const score = el("strong", "match-header__score", match.score);
      const away = el("span", "match-header__team", match.equipes[1]);
      home.prepend(window.Logos.create(match.equipes[0]));
      away.prepend(window.Logos.create(match.equipes[1]));
      teams.append(home, score, away);
      const details = el("p", "match-header__details", match.stade + " · " + match.date);
      const targetTeam = el("p", "match-header__target", "Composition : " + match.equipe_affichee + " · " + match.formation);
      matchHeader.append(competition, teams, details, targetTeam);

      const stats = el("div", "game-stats");
      if (online) stats.classList.add("game-stats--online");
      const scoreStat = makeStat("Score", "0 pts");
      const foundStat = makeStat("Trouvés", "0/" + hiddenIndices.length);
      const triesStat = makeStat("Essais", "0");
      const streakStat = daily ? makeStat("Streak", String(Math.max(0, safeNumber(opts.streak))) + " 🔥") : null;
      stats.append(scoreStat.wrap, foundStat.wrap, triesStat.wrap);
      if (streakStat) stats.append(streakStat.wrap);
      let timerStat = null;
      if (online) {
        timerStat = makeStat("Temps", "02:00");
        stats.append(timerStat.wrap);
      }
      const opponentStat = online ? makeStat("Adversaire", "0 pts") : null;
      if (opponentStat) stats.append(opponentStat.wrap);

      const pitchSection = el("section", "pitch-section");
      const pitchTitle = el("div", "pitch-section__heading");
      pitchTitle.append(el("h2", "pitch-section__title", "Starting XI"), el("span", "pitch-section__formation", match.formation));
      const pitch = el("div", "pitch");
      const halfway = el("div", "pitch__halfway");
      const centreCircle = el("div", "pitch__circle");
      const goalTop = el("div", "pitch__goal pitch__goal--top");
      const goalBottom = el("div", "pitch__goal pitch__goal--bottom");
      const boxTop = el("div", "pitch__box pitch__box--top");
      const boxBottom = el("div", "pitch__box pitch__box--bottom");
      pitch.append(halfway, centreCircle, goalTop, goalBottom, boxTop, boxBottom);

      players.forEach((player, index) => {
        const position = POSITIONS[player.poste] || [50, 50];
        const button = el("button", "player-slot");
        button.type = "button";
        button.style.left = position[0] + "%";
        button.style.top = position[1] + "%";
        button.setAttribute("aria-label", "Poste " + player.poste);
        const name = el("span", "player-slot__name", "?");
        const role = el("span", "player-slot__role", player.poste);
        button.append(name, role);
        button.addEventListener("click", () => selectSlot(index));
        pitch.append(button);
        slotButtons.push({ button, name, role, player, index });
      });
      const legend = el("ul", "legend");
      [["found", "Trouvé"], ["missed", "Manqué"], ["given", "Donné au départ"]].forEach(([kind, text]) => {
        legend.append(el("li", "legend__item legend__item--" + kind, text));
      });
      legend.hidden = true;
      pitchSection.append(pitchTitle, pitch, legend);

      const answerPanel = el("section", "answer-panel");
      const selectedLabel = el("p", "answer-panel__selected", "Clique sur un ? pour choisir un poste.");
      const searchLabel = el("label", "field__label", "Rechercher un joueur");
      const searchInput = el("input", "field__input");
      searchInput.type = "search";
      searchInput.autocomplete = "off";
      searchInput.spellcheck = false;
      searchInput.placeholder = "Tape le nom du joueur...";
      searchInput.disabled = true;
      const suggestions = el("div", "suggestions");
      suggestions.setAttribute("role", "listbox");
      const actionRow = el("div", "answer-panel__actions");
      const hintButton = el("button", "btn btn--ghost btn--small", "Indice -20 pts");
      hintButton.type = "button";
      hintButton.disabled = true;
      const abandonButton = el("button", "btn btn--red btn--small", "Abandonner");
      abandonButton.type = "button";
      abandonButton.disabled = state.ended;
      actionRow.append(hintButton, abandonButton);
      const message = el("p", "answer-panel__message", "");
      message.setAttribute("aria-live", "polite");
      answerPanel.append(selectedLabel, searchLabel, searchInput, suggestions, actionRow, message);

      page.append(matchHeader, stats, pitchSection, answerPanel);
      root.replaceChildren(page);

      function makeStat(label, value) {
        const wrap = el("div", "game-stats__item");
        wrap.append(el("span", "game-stats__label", label));
        const output = el("strong", "game-stats__value", value);
        wrap.append(output);
        return { wrap, output };
      }

      function triesCount() {
        return Object.values(state.attempts).reduce((sum, value) => sum + Math.max(0, safeNumber(value)), 0);
      }

      function foundCount() {
        return hiddenIndices.filter((index) => state.found.includes(index)).length;
      }

      function allHiddenFound() {
        return foundCount() === hiddenIndices.length;
      }

      function snapshot() {
        return {
          matchId: state.matchId,
          visibleIndices: state.visibleIndices.slice(),
          found: state.found.slice(),
          attempts: { ...state.attempts },
          hinted: state.hinted.slice(),
          points: state.points,
          ended: state.ended,
          abandoned: state.abandoned,
          endReason: state.endReason,
          bonusAwarded: state.bonusAwarded,
        };
      }

      function updateStats() {
        scoreStat.output.textContent = state.points + " pts";
        foundStat.output.textContent = foundCount() + "/" + hiddenIndices.length;
        triesStat.output.textContent = String(triesCount());
        if (opponentStat && opponentScore !== null) opponentStat.output.textContent = String(opponentScore) + " pts";
      }

      function animateSlot(index, className) {
        const button = slotButtons[index].button;
        button.classList.remove("just-found", "is-wrong");
        void button.offsetWidth; /* relance l'animation */
        button.classList.add(className);
      }

      function renderSlots() {
        page.classList.toggle("is-ended", state.ended);
        legend.hidden = !state.ended;
        slotButtons.forEach(({ button, name, player, index }) => {
          const alreadyFound = state.found.includes(index);
          const visible = visibleIndices.includes(index);
          const revealed = state.ended;
          const showName = visible || alreadyFound || revealed;
          name.textContent = showName ? player.nom : "?";
          button.classList.toggle("is-visible", visible);
          button.classList.toggle("is-found", alreadyFound);
          button.classList.toggle("is-selected", selectedIndex.value === index);
          button.classList.toggle("is-hidden", !showName);
          button.classList.toggle("is-missed", revealed && !visible && !alreadyFound);
          button.disabled = state.ended || visible || alreadyFound;
          button.setAttribute("aria-label", showName ? player.nom + " – " + player.poste : "Joueur à trouver – " + player.poste);
        });
      }

      function showMessage(text, kind) {
        lastMessage = text || "";
        message.textContent = lastMessage;
        message.classList.toggle("is-error", kind === "error");
        message.classList.toggle("is-good", kind === "good");
      }

      function renderSuggestions() {
        suggestions.replaceChildren();
        const query = normalize(searchInput.value);
        if (!query || state.ended || selectedIndex.value === null) return;
        const matches = data.playerNames
          .filter((name) => normalize(name).includes(query))
          .slice(0, 8);
        matches.forEach((name) => {
          const option = el("button", "suggestions__item", name);
          option.type = "button";
          option.setAttribute("role", "option");
          option.addEventListener("click", () => guess(name));
          suggestions.append(option);
        });
        if (!matches.length) suggestions.append(el("p", "suggestions__empty", "Aucun joueur correspondant."));
      }

      function selectSlot(index) {
        if (state.ended || visibleIndices.includes(index) || state.found.includes(index)) return;
        selectedIndex.value = index;
        selectedLabel.textContent = "Poste sélectionné : " + players[index].poste;
        searchInput.disabled = false;
        searchInput.value = "";
        hintButton.disabled = state.hinted.includes(index);
        hintButton.hidden = state.hinted.includes(index);
        showMessage("", "");
        renderSlots();
        renderSuggestions();
        searchInput.focus();
      }

      function publishProgress() {
        updateStats();
        renderSlots();
        onProgress(snapshot());
      }

      function makeResult(reason) {
        return {
          solved: allHiddenFound(),
          tries: triesCount(),
          points: state.points,
          answer: players.map((player) => player.nom).join(", "),
          found: foundCount(),
          total: hiddenIndices.length,
          abandoned: state.abandoned,
          reason,
          match,
          state: snapshot(),
        };
      }

      function finish(reason) {
        if (state.ended) return;
        state.ended = true;
        state.endReason = reason;
        state.abandoned = reason === "abandon";
        selectedIndex.value = null;
        searchInput.disabled = true;
        searchInput.value = "";
        hintButton.disabled = true;
        hintButton.hidden = true;
        abandonButton.disabled = true;
        selectedLabel.textContent = state.abandoned ? "Réponses révélées." : (reason === "timeout" ? "Temps écoulé." : "Composition terminée.");
        suggestions.replaceChildren();
        if (timerHandle !== null) window.clearInterval(timerHandle);
        if (state.abandoned) showMessage("Tu gardes tes " + state.points + " points. Les réponses sont révélées.", "good");
        else if (reason === "timeout") showMessage("Temps écoulé : les réponses sont révélées.", "error");
        else showMessage("Bravo ! Tous les joueurs cachés ont été trouvés. Bonus +100 pts inclus.", "good");
        publishProgress();
        if (reason === "complete") U.confetti();
        lastEndResult = makeResult(reason);
        onEnd(lastEndResult);
      }

      function guess(name) {
        if (state.ended || selectedIndex.value === null) return;
        const index = selectedIndex.value;
        const target = players[index];
        state.attempts[index] = Math.max(0, safeNumber(state.attempts[index])) + 1;
        if (normalize(name) === normalize(target.nom)) {
          state.found.push(index);
          const triesForThisPlayer = state.attempts[index];
          state.points += triesForThisPlayer === 1 ? 100 : triesForThisPlayer === 2 ? 70 : 40;
          selectedIndex.value = null;
          selectedLabel.textContent = "Clique sur un autre ? pour continuer.";
          searchInput.value = "";
          searchInput.disabled = true;
          hintButton.disabled = true;
          hintButton.hidden = false;
          suggestions.replaceChildren();
          if (allHiddenFound() && !state.bonusAwarded) {
            state.points += 100;
            state.bonusAwarded = true;
          }
          showMessage("Bonne réponse !", "good");
          publishProgress();
          animateSlot(index, "just-found");
          if (allHiddenFound()) finish("complete");
        } else {
          showMessage("Réessaie", "error");
          searchInput.value = "";
          suggestions.replaceChildren();
          publishProgress();
          animateSlot(index, "is-wrong");
          searchInput.focus();
        }
      }

      hintButton.addEventListener("click", () => {
        const index = selectedIndex.value;
        if (state.ended || index === null || state.hinted.includes(index)) return;
        state.hinted.push(index);
        state.points -= 20;
        const firstLetter = Array.from(players[index].nom.trim())[0] || "?";
        hintButton.disabled = true;
        hintButton.hidden = true;
        showMessage("Indice : le prénom ou nom commence par « " + firstLetter + " ». (-20 pts)", "");
        publishProgress();
      });

      abandonButton.addEventListener("click", () => finish("abandon"));
      searchInput.addEventListener("input", renderSuggestions);
      searchInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          const firstOption = suggestions.querySelector("button");
          if (firstOption) {
            event.preventDefault();
            guess(firstOption.textContent);
          }
        }
      });

      renderSlots();
      updateStats();
      if (state.ended) {
        selectedLabel.textContent = "Réponses révélées.";
        searchInput.disabled = true;
        hintButton.hidden = true;
        hintButton.disabled = true;
        abandonButton.disabled = true;
        showMessage(state.abandoned ? "Tu as abandonné : tes points sont conservés." : "Partie terminée.", "good");
      }

      if (online && timerStat && Number.isFinite(Number(opts.deadline)) && !state.ended) {
        const deadline = Number(opts.deadline);
        const updateTimer = () => {
          const left = Math.max(0, deadline - Date.now());
          const seconds = Math.ceil(left / 1000);
          timerStat.output.textContent = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
          timerStat.wrap.classList.toggle("is-urgent", left <= 15000);
          if (left <= 0) finish("timeout");
        };
        timerHandle = window.setInterval(updateTimer, 250);
        updateTimer();
      }

      return {
        getState: snapshot,
        finish,
        setOpponentScore(scoreValue, nickname) {
          opponentScore = safeNumber(scoreValue);
          if (nickname) opponentName = String(nickname);
          if (opponentStat) {
            opponentStat.wrap.querySelector(".game-stats__label").textContent = opponentName;
            opponentStat.output.textContent = opponentScore + " pts";
          }
        },
        getResult() { return lastEndResult || makeResult(state.endReason || ""); },
      };
    },
  };
})();
