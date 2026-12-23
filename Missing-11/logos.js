/* Logos des clubs : est.png en local pour l'Espérance, Wikipedia (par le nom) pour les autres. */
(function () {
  const LOCAL = { "Espérance de Tunis": "est.png" };
  /* Recherche plus précise quand le nom seul est ambigu. Ajoute une ligne si un logo est faux. */
  const SEARCH = {
    "Al Ahly": "Al Ahly SC Egypt",
    "Étoile du Sahel": "Étoile Sportive du Sahel",
    "Club Africain": "Club Africain Tunis",
  };

  async function fromWikipedia(club) {
    const url = "https://en.wikipedia.org/w/api.php?" + new URLSearchParams({
      action: "query", generator: "search", gsrsearch: (SEARCH[club] || club) + " football club",
      gsrlimit: "5", prop: "pageimages", piprop: "thumbnail|name", pithumbsize: "160",
      pilicense: "any", format: "json", origin: "*",
    });
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = await response.json();
    const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => a.index - b.index);
    /* On ne garde qu'une image qui ressemble à un logo, pas une photo de stade ou un drapeau. */
    const page = pages.find((p) => p.thumbnail && /logo|crest|badge|emblem|\.svg/i.test(p.pageimage) && !/flag|kit|map/i.test(p.pageimage));
    return page ? page.thumbnail.source : null;
  }

  async function find(club) {
    if (LOCAL[club]) return LOCAL[club];
    const key = "lineupguess.logo." + club;
    try { const saved = localStorage.getItem(key); if (saved) return saved; } catch (_) { /* facultatif */ }
    const url = await fromWikipedia(club);
    if (url) { try { localStorage.setItem(key, url); } catch (_) { /* facultatif */ } }
    return url;
  }

  /* Affiche les initiales tout de suite, puis le logo quand il est chargé. */
  function create(club) {
    const box = window.UI.el("span", "club-logo", club.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase());
    box.setAttribute("aria-hidden", "true");
    find(club).then((src) => {
      if (!src) return;
      const img = new Image();
      img.alt = "";
      img.onload = () => { box.textContent = ""; box.classList.add("has-image"); box.append(img); };
      img.src = src;
    }).catch(() => { /* on garde les initiales */ });
    return box;
  }

  window.Logos = { create };
})();
