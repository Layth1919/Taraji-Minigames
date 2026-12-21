/* Outils partagés : création d'éléments, panneau de fin, hasard à graine. */
(function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function panel(title, lines, actions) {
    const o = document.getElementById("overlay"), p = document.getElementById("panel");
    p.textContent = "";
    p.append(el("h2", "panel__title", title), ...lines.filter(Boolean).map((t) => typeof t === "string" ? el("p", "panel__text", t) : t));
    const a = el("div", "panel__actions");
    actions.forEach(([label, fn]) => { const b = el("button", "btn " + (a.children.length ? "btn--ghost" : "btn--red"), label); b.type = "button"; b.onclick = () => fn(b); a.append(b); });
    p.append(a); o.hidden = false;
  }
  const close = () => { document.getElementById("overlay").hidden = true; };

  function hash(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function rng(seed) {
    let a = hash(String(seed));
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** Date du jour en Tunisie : "2026-01-31". */
  const dayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  /** Titres de page depuis CONFIG. */
  document.querySelectorAll("[data-title]").forEach((n) => { n.textContent = window.CONFIG.title; });
  document.title = window.CONFIG.title;

  window.UI = { el, panel, close, rng, dayKey };
})();
