"""Подключает аудио ледокола «Ленин». Меняет только блок audio, тексты не трогает.
Запуск из папки сайта:  python tools/connect_audio_lenin.py"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLACES = {f"lenin-{name}": f"lenin{number}" for number, name in enumerate(
    ["promenade-deck", "music-salon", "wardroom", "crew-mess", "medical-block", "central-control", "reactor-compartment", "turbogenerator", "wheelhouse"], 1)}
LANGS = {"ru": ["ru"], "en": ["en"], "zh-CN": ["ch"], "hi": ["hi"]}

count, missing = 0, []
for place, short in PLACES.items():
    path = ROOT / "data" / "places" / f"{place}.json"
    raw = path.read_bytes()
    text = raw.decode("utf-8")
    start = text.index('"audio"')
    for lang, prefixes in LANGS.items():
        names = [f"{p}-{short}.mp3" for p in prefixes]
        name = next((n for n in names if (ROOT / "audio" / n).is_file()), None)
        if not name:
            missing.append(names[0])
            continue
        block = re.compile(r'"%s"\s*:\s*\{[^{}]*\}' % lang).search(text, start)
        new = re.sub(r'("status"\s*:\s*)"\w*"', r'\1"ready"', block[0])
        new = re.sub(r'("src"\s*:\s*)(null|"[^"]*")', lambda m: m[1] + f'"audio/{name}"', new)
        text = text[:block.start()] + new + text[block.end():]
        count += 1
    json.loads(text.lstrip("\ufeff"))  # не сохраняем испорченный файл
    path.write_bytes(text.encode("utf-8"))

print(f"Подключено дорожек: {count} из 36")
if missing:
    print("Не найдены в audio:", ", ".join(missing))
