"""Télécharge les logos une seule fois dans logos/ : fond transparent, même taille.
Usage : pip install pillow   puis   python download_logos.py   (dans le dossier du jeu)
Logo faux ou manquant : mets la bonne image dans logos_manual/<nom>.png et relance."""
import io, json, re, time, unicodedata, urllib.error, urllib.parse, urllib.request
from collections import deque
from pathlib import Path
from PIL import Image

# Titre exact de la page Wikipedia quand il diffère du nom dans matches.json
TITLES = {
    "Espérance de Tunis": "Espérance Sportive de Tunis", "Al Ahly": "Al Ahly SC",
    "Étoile du Sahel": "Étoile Sportive du Sahel", "Mamelodi Sundowns": "Mamelodi Sundowns F.C.",
    "Zamalek": "Zamalek SC", "Wydad Casablanca": "Wydad AC", "Raja Casablanca": "Raja CA",
    "Hearts of Oak": "Accra Hearts of Oak S.C.", "CS Hammam-Lif": "CS Hammam-Lif",
    "Primeiro de Agosto": "C.D. Primeiro de Agosto", "Petro Atlético": "Atlético Petróleos de Luanda",
    "Stade Malien": "Stade Malien", "Simba SC": "Simba S.C.",
    "Jeunesse Sportive Kairouanaise": "JS Kairouan", "Real Bamako": "AS Real Bamako",
    "Kampala Capital City Authority": "Kampala Capital City Authority FC",
    "Township Rollers": "Township Rollers F.C.", "Al Ahly Benghazi": "Al-Ahly SC (Benghazi)",
    "Djoliba AC": "Djoliba AC", "Pyramids FC": "Pyramids FC",
    "GD Sagrada Esperança": "G.D. Sagrada Esperança",
}
SIZE, BOX = 256, 240
UA = {"User-Agent": "LineupGuessLogos/1.0 (personal project)"}

def slug(name):
    s = unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

def get(url):
    for essai in range(5):
        time.sleep(5)  # doucement, sinon Wikipedia bloque (429)
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or essai == 4:
                raise
            conseil = e.headers.get("Retry-After", "")
            attente = int(conseil) if conseil.isdigit() else 30 * (essai + 1)
            print(f"    Wikipedia demande d'attendre {attente} s...")
            time.sleep(attente)

def fetch(club):
    q = {"action": "query", "titles": TITLES.get(club, club), "redirects": 1, "prop": "pageimages",
         "piprop": "thumbnail|name", "pithumbsize": 500, "pilicense": "any", "format": "json"}
    data = json.loads(get("https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode(q)))
    page = next(iter(data["query"]["pages"].values()))
    if "thumbnail" not in page:
        return None, None
    return get(page["thumbnail"]["source"]), page.get("pageimage")

def normalize(img):
    img = img.convert("RGBA")
    img.thumbnail((500, 500))
    w, h = img.size
    px = img.load()
    def white(x, y):
        r, g, b, a = px[x, y]
        return a < 20 or (r > 225 and g > 225 and b > 225)
    # enlève seulement le blanc relié aux bords (le blanc à l'intérieur reste)
    todo = deque([(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)])
    seen = set()
    while todo:
        x, y = todo.popleft()
        if (x, y) in seen or not (0 <= x < w and 0 <= y < h) or not white(x, y):
            continue
        seen.add((x, y))
        px[x, y] = (255, 255, 255, 0)
        todo.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)])
    img = img.crop(img.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox())
    k = BOX / max(img.size)
    img = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    out = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    out.paste(img, ((SIZE - img.width) // 2, (SIZE - img.height) // 2), img)
    return out

def main():
    matches = json.loads(Path("matches.json").read_text(encoding="utf-8"))
    clubs = sorted({c for m in matches for c in m["equipes"]})
    Path("logos").mkdir(exist_ok=True)
    missing = []
    for club in clubs:
        name = slug(club) + ".png"
        manual = Path("logos_manual") / name
        if not manual.exists() and (Path("logos") / name).exists():
            print(f"DEJA  {club}")
            continue
        try:
            if manual.exists():
                img, source = Image.open(manual), "manuel"
            elif club == "Espérance de Tunis" and Path("est.png").exists():
                img, source = Image.open("est.png"), "est.png"
            else:
                raw, source = fetch(club)
                if raw is None:
                    missing.append((club, name)); continue
                img = Image.open(io.BytesIO(raw))
            normalize(img).save(Path("logos") / name)
            print(f"OK  {club:35} -> {name}   ({source})")
        except Exception as e:
            print("ERREUR", club, e)
            missing.append((club, name))
    print(f"\n{len(missing)} manquants :")
    for club, name in missing:
        print(f"  {club} -> logos_manual/{name}")

if __name__ == "__main__":
    main()
