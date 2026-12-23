/* Logos des clubs : fichiers locaux dans logos/ (créés par download_logos.py). */
(function () {
  const slug = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  /* Affiche les initiales, puis le logo s'il existe. */
  function create(club) {
    const box = window.UI.el("span", "club-logo", club.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase());
    box.setAttribute("aria-hidden", "true");
    const img = new Image();
    img.alt = "";
    img.onload = () => { box.textContent = ""; box.classList.add("has-image"); box.append(img); };
    img.src = "logos/" + slug(club) + ".png";
    return box;
  }

  window.Logos = { create };
})();
