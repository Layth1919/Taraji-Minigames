"""À lancer après chaque changement dans music/ : python make_music_list.py"""
import json
from pathlib import Path

folder = Path(__file__).parent / "music"
names = sorted(p.name for p in folder.iterdir() if p.suffix.lower() == ".mp3")
(folder / "list.json").write_text(json.dumps(names, ensure_ascii=False), encoding="utf-8")
print(len(names), "mp3 ->", folder / "list.json")
