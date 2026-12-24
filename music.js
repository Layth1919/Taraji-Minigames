/* Musique au hasard du dossier music/, sur tout le site : elle reprend d'une page à l'autre. */
(async function () {
  const base = new URL("music/", document.currentScript.src).href;   // marche depuis tous les dossiers
  const read = (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} };
  let files = [];
  try {                                   // liste créée par make_music_list.py
    const r = await fetch(base + "list.json", { cache: "no-store" });
    if (r.ok) files = (await r.json()).map((name) => base + encodeURIComponent(name));
  } catch (e) {}
  if (!files.length) {                    // en local, python -m http.server liste le dossier
    try {
      const r = await fetch(base, { cache: "no-store" });
      if (r.ok) {
        const page = new DOMParser().parseFromString(await r.text(), "text/html");
        files = [...page.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"))
          .filter((h) => /\.mp3$/i.test(h)).map((h) => new URL(h, base).href);
      }
    } catch (e) {}
  }
  if (!files.length) return;

  const button = document.createElement("button");
  button.id = "sound";
  button.type = "button";
  button.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:20;background:#1c1e27;color:#f5f3ee;border:1px solid #2d303c;border-radius:99px;padding:10px 16px;font:600 14px Barlow,sans-serif;cursor:pointer";
  document.body.appendChild(button);

  const audio = new Audio();
  audio.volume = 0.5;
  let muted = read("muted") === "1";
  function pick() {
    const others = files.filter((f) => f !== read("track"));
    const list = others.length ? others : files;
    audio.src = list[Math.floor(Math.random() * list.length)];
    write("track", audio.src);
  }
  const label = () => { button.textContent = audio.paused ? "🔇 Sound off" : "🔊 Sound on"; };
  const play = () => { if (!muted) audio.play().catch(() => {}); };
  audio.onplay = audio.onpause = label;
  audio.onended = () => { pick(); play(); };

  // même morceau, au même endroit, qu'à la page précédente
  const saved = read("track");
  if (saved && files.includes(saved)) {
    audio.src = saved;
    audio.currentTime = Number(read("time")) || 0;
  } else pick();
  addEventListener("pagehide", () => write("time", audio.currentTime));

  label();
  // les navigateurs bloquent souvent le son avant le premier clic
  const unlock = (e) => {
    if (e.target !== button && audio.paused) play();
  };
  addEventListener("pointerdown", unlock);
  addEventListener("keydown", unlock);
  button.onclick = () => {
    muted = !audio.paused;
    write("muted", muted ? "1" : "0");
    if (muted) audio.pause(); else play();
  };
  play();
})();
