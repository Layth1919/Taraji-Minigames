/*
 * CAREER PATH : deviner un joueur à partir de son parcours (clubs).
 * - Au départ, seul le 1er club est visible (nom + dates). Les autres sont des cases vides.
 * - Mauvaise réponse ou Skip : le club suivant apparaît. Autant d'essais que de clubs.
 * - Give up : on perd tout de suite.
 * - Points si trouvé : 50 + 10 par club encore caché.
 * Tout le hasard passe par rnd (un seul tirage : le joueur).
 */
(function () {
  const BASE_POINTS = 50, BONUS_PER_HIDDEN = 10;

  /** Compare les noms sans tenir compte des accents, majuscules et ponctuation. */
  const norm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

  const years = (c) => c.from + " – " + (c.to == null || c.to === "" ? "now" : c.to);

  window.Game = {
    modesText: {
      daily: "One player's career, the same for everyone. A new one every day.",
      quick: "A new random career every round.",
      online: "Same career for the whole room. Up to 10 players.",
    },

    /** Charge et vérifie players.json. */
    async load() {
      const res = await fetch("players.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("players.json not found (" + res.status + ")");
      let json;
      try { json = await res.json(); } catch (e) { throw new Error("players.json is not valid JSON"); }
      const players = json && json.players;
      if (!Array.isArray(players) || !players.length) throw new Error('players.json: "players" must be a non-empty list');
      const seen = new Set();
      players.forEach((p, i) => {
        const at = "players.json, player " + (i + 1);
        if (!p || typeof p.name !== "string" || !norm(p.name)) throw new Error(at + ": missing name");
        if (typeof p.retired !== "boolean") throw new Error(at + " (" + p.name + '): "retired" must be true or false');
        if (!Array.isArray(p.career) || !p.career.length) throw new Error(at + " (" + p.name + "): career must be a non-empty list");
        p.career.forEach((c, j) => {
          const cat = at + " (" + p.name + "), club " + (j + 1);
          if (!c || typeof c.club !== "string" || !c.club.trim()) throw new Error(cat + ": missing club name");
          if (c.from == null || c.from === "") throw new Error(cat + ': missing "from"');
        });
        if (seen.has(norm(p.name))) throw new Error(at + ": duplicate name " + p.name);
        seen.add(norm(p.name));
      });
      return { players };
    },

    /**
     * moves (sauvegarde du daily) : "g:Nom" = réponse, "s" = skip, "q" = give up.
     */
    mount(root, { data, rnd, saved = [], onProgress, onEnd }) {
      const { el } = window.UI;
      const players = data.players;
      const target = players[Math.floor(rnd() * players.length)];
      const career = target.career, n = career.length;
      const byKey = new Map(players.map((p) => [norm(p.name), p.name]));
      const tried = new Set(), moves = [];
      let revealed = 1, used = 0, over = false, outcome = null, points = 0, fresh = -1;

      // ----- Éléments -----
      const hintChip = el("span", "chip chip--hint", target.retired ? "Hint: retired" : "Hint: still playing");
      const triesChip = el("span", "chip");
      const worthChip = el("span", "chip chip--worth");
      const chips = el("div", "chips");
      chips.append(hintChip, triesChip, worthChip);

      const rows = career.map((c, i) => {
        const li = el("li", "roster__item path__item");
        const club = el("span", "path__club"), dates = el("span", "path__dates");
        li.append(el("span", "path__n", String(i + 1)), club, dates);
        return { li, club, dates };
      });
      const path = el("ol", "path");
      path.append(...rows.map((r) => r.li));

      const list = el("datalist"); list.id = "career-players";
      [...players].sort((a, b) => a.name.localeCompare(b.name)).forEach((p) => { const o = el("option"); o.value = p.name; list.append(o); });

      const form = el("form", "field path__form");
      const input = el("input", "field__input");
      input.type = "text"; input.setAttribute("list", "career-players"); input.placeholder = "Player name";
      input.autocomplete = "off"; input.spellcheck = false; input.setAttribute("autocapitalize", "words");
      input.setAttribute("aria-label", "Player name");
      const guessBtn = el("button", "btn btn--red btn--block", "Guess");
      form.append(input, guessBtn);

      const skipBtn = el("button", "btn btn--ghost btn--small", "Skip"); skipBtn.type = "button";
      const giveBtn = el("button", "btn btn--ghost btn--small", "Give up"); giveBtn.type = "button";
      const actions = el("div", "path__actions"); actions.append(skipBtn, giveBtn);

      const feedback = el("p", "path__feedback"); feedback.setAttribute("aria-live", "polite");
      const result = el("div", "path__result"); result.hidden = true;

      root.replaceChildren(
        el("p", "field__hint path__rules", "Wrong answer or Skip reveals the next club. Find him with fewer clubs shown for more points."),
        chips, path, form, actions, feedback, result, list
      );

      // ----- Affichage -----
      function render() {
        rows.forEach((r, i) => {
          const shown = i < revealed || over;
          r.li.classList.toggle("path__item--hidden", !shown);
          r.li.classList.toggle("path__item--late", over && i >= revealed);
          r.li.classList.toggle("path__item--new", i === fresh);
          r.club.textContent = shown ? career[i].club : "???";
          r.dates.textContent = shown ? years(career[i]) : "";
        });
        triesChip.textContent = "Tries left: " + (n - used);
        worthChip.textContent = "Worth " + (BASE_POINTS + BONUS_PER_HIDDEN * (n - revealed)) + " pts";
        skipBtn.disabled = revealed >= n;
        if (over) {
          chips.hidden = form.hidden = actions.hidden = true;
          result.hidden = false;
          result.replaceChildren(
            el("p", "path__verdict", outcome === "found" ? "Correct!" : outcome === "gaveup" ? "You gave up. It was" : "Out of tries. It was"),
            el("p", "path__name", target.name),
            el("p", "path__points", (outcome === "found" ? "+" : "") + points + " pts")
          );
        }
      }

      const say = (t) => { feedback.textContent = t || ""; };

      // ----- Un coup -----
      function step(move, live) {
        if (over) return;
        let note = "";
        fresh = -1;
        if (move === "q") {
          outcome = "gaveup";
        } else if (move === "s") {
          if (revealed >= n) return;
          used++; fresh = revealed++; note = "Skipped. Next club revealed.";
        } else if (move.startsWith("g:")) {
          const name = move.slice(2);
          tried.add(norm(name)); used++;
          if (norm(name) === norm(target.name)) { outcome = "found"; points = BASE_POINTS + BONUS_PER_HIDDEN * (n - revealed); }
          else if (revealed >= n) outcome = "lost";
          else { fresh = revealed++; note = "Not him. Next club revealed."; }
        } else return;

        moves.push(move);
        over = outcome !== null;
        say(over ? "" : note);
        render();
        if (live && onProgress) onProgress(moves.slice());
        if (over) onEnd({ solved: outcome === "found", tries: used, points, answer: target.name });
      }

      // ----- Actions du joueur -----
      form.onsubmit = (e) => {
        e.preventDefault();
        if (over) return;
        const key = norm(input.value), name = byKey.get(key);
        if (!name) { say("Pick a player from the list."); return; }
        if (tried.has(key)) { say("You already tried this one."); return; }
        input.value = "";
        step("g:" + name, true);
        if (!over) input.focus();
      };
      skipBtn.onclick = () => step("s", true);

      let sure = false, timer = null;
      const resetGive = () => { sure = false; clearTimeout(timer); giveBtn.textContent = "Give up"; };
      giveBtn.onclick = () => {
        if (!sure) { sure = true; giveBtn.textContent = "Sure? Tap again"; timer = setTimeout(resetGive, 3000); return; }
        resetGive();
        step("q", true);
      };

      render();
      saved.forEach((m) => step(String(m), false));
    },
  };
})();
