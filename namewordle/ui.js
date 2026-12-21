/* Grille + clavier, partagés par les trois modes. */
(function () {
  const W = window.NameWordle;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  // dernier mot, en gardant les particules : "Fakhreddine Ben Youssef" -> BENYOUSSEF
  function answerOf(nom) {
    const p = nom.trim().split(/\s+/);
    let i = p.length - 1;
    while (i > 0 && /^(ben|bin|el|al|abu|abou|da|de|dos|van)$/i.test(p[i - 1])) i--;
    return W.normalize(p.slice(i).join(""));
  }
  async function names() {
    const r = await fetch("players.json");
    if (!r.ok) throw new Error("players.json");
    return (await r.json()).map((p) => (typeof p === "string" ? p : p.nom)).filter((n) => answerOf(n).length >= 3);
  }
  let handler = null;
  document.addEventListener("keydown", (e) => {
    if (!handler || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key === "Enter" ? "ENTER" : e.key === "Backspace" ? "DEL" : e.key.toUpperCase();
    if (k === "ENTER" || k === "DEL" || /^[A-Z]$/.test(k)) { e.preventDefault(); handler(k); }
  });
  function game({ answer, max, guesses = [], onGuess, onEnd }) {
    const board = document.getElementById("board"), kb = document.getElementById("kb"), msg = document.getElementById("msg");
    board.textContent = ""; kb.textContent = "";
    board.style.setProperty("--n", answer.length);
    const rows = Array.from({ length: max }, () => {
      const row = el("div", "wrow");
      for (let i = 0; i < answer.length; i++) row.append(el("span", "wcell"));
      board.append(row);
      return row;
    });
    const list = [], keys = {}, rank = { gray: 1, orange: 2, green: 3 };
    let cur = "", over = false;
    const fill = (row, word) => [...row.children].forEach((c, i) => { c.textContent = word[i] || ""; });
    function commit(word) {
      const row = rows[list.length];
      fill(row, word);
      W.evaluate(word, answer).forEach((color, i) => {
        row.children[i].classList.add(color);
        const k = keys[word[i]];
        if (rank[color] > (+k.dataset.r || 0)) { k.dataset.r = rank[color]; k.className = "key " + color; }
      });
      list.push(word);
      if (word === answer || list.length >= max) over = true;
    }
    function press(k) {
      if (over) return;
      msg.textContent = "";
      if (k === "DEL") cur = cur.slice(0, -1);
      else if (k === "ENTER") {
        if (cur.length < answer.length) { msg.textContent = "Not enough letters."; return; }
        commit(cur); cur = "";
        if (onGuess) onGuess(list);
        if (over) onEnd(list);
        return;
      } else if (cur.length < answer.length) cur += k;
      fill(rows[list.length], cur);
      rows[list.length].scrollIntoView({ block: "nearest" });
    }
    ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].forEach((line, i) => {
      const row = el("div", "kbrow");
      const add = (k, label) => { const b = el("button", "key", label || k); b.type = "button"; b.onclick = () => { b.blur(); press(k); }; row.append(b); return b; };
      if (i === 2) add("ENTER", "Enter");
      [...line].forEach((ch) => { keys[ch] = add(ch); });
      if (i === 2) add("DEL", "⌫");
      kb.append(row);
    });
    handler = press;
    guesses.forEach(commit);
    if (over) onEnd(list);
  }
  function panel(title, lines, actions) {
    const o = document.getElementById("overlay"), p = document.getElementById("panel");
    p.textContent = "";
    p.append(el("h2", "panel__title", title), ...lines.map((t) => typeof t === "string" ? el("p", "panel__text", t) : t));
    const a = el("div", "panel__actions");
    actions.forEach(([label, fn]) => { const b = el("button", "btn " + (a.children.length ? "btn--ghost" : "btn--red"), label); b.type = "button"; b.onclick = () => fn(b); a.append(b); });
    p.append(a); o.hidden = false;
  }
  window.UI = { el, answerOf, names, game, panel, close: () => { document.getElementById("overlay").hidden = true; } };
})();
