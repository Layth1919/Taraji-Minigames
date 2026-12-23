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

  /* Enlève le fond blanc qui touche les bords, puis les marges vides, pour que les logos aient la même taille. */
  function clean(img) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const image = ctx.getImageData(0, 0, w, h), d = image.data;
    const white = (p) => d[p * 4 + 3] > 200 && d[p * 4] > 235 && d[p * 4 + 1] > 235 && d[p * 4 + 2] > 235;

    /* Seulement si au moins 3 coins sont blancs : le blanc à l'intérieur du logo reste. */
    if ([0, w - 1, w * (h - 1), w * h - 1].filter(white).length >= 3) {
      const stack = [];
      for (let x = 0; x < w; x++) stack.push(x, w * (h - 1) + x);
      for (let y = 0; y < h; y++) stack.push(w * y, w * y + w - 1);
      while (stack.length) {
        const p = stack.pop();
        if (!white(p)) continue;
        d[p * 4 + 3] = 0;
        const x = p % w;
        if (x > 0) stack.push(p - 1);
        if (x < w - 1) stack.push(p + 1);
        if (p >= w) stack.push(p - w);
        if (p < w * (h - 1)) stack.push(p + w);
      }
      ctx.putImageData(image, 0, 0);
    }

    let left = w, top = h, right = -1, bottom = -1;
    for (let p = 0; p < w * h; p++) {
      if (d[p * 4 + 3] <= 20) continue;
      const x = p % w, y = (p - x) / w;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    if (right < 0) return img;
    const out = document.createElement("canvas");
    out.width = right - left + 1; out.height = bottom - top + 1;
    out.getContext("2d").drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  /* Affiche les initiales tout de suite, puis le logo quand il est chargé. */
  function create(club) {
    const box = window.UI.el("span", "club-logo", club.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase());
    box.setAttribute("aria-hidden", "true");
    find(club).then((src) => {
      if (!src) return;
      const img = new Image();
      img.alt = "";
      img.crossOrigin = "anonymous"; /* nécessaire pour retoucher les images de Wikipedia */
      img.onload = () => {
        let picture = img;
        try { picture = clean(img); } catch (_) { /* image non retouchable : on l'affiche telle quelle */ }
        box.textContent = ""; box.classList.add("has-image"); box.append(picture);
      };
      img.src = src;
    }).catch(() => { /* on garde les initiales */ });
    return box;
  }

  window.Logos = { create };
})();
