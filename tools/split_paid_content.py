#!/usr/bin/env python3
"""Готовит платный контент к выдаче через API.

Для каждой прогулки с accessType=paid в data/catalog/walks.json собирает файлы
(walk.json, файлы мест, геометрию маршрута), КОПИРУЕТ их в paid_content/<slug>/<тот же путь>
и, с флагом --apply, удаляет публичные оригиналы. Файлы, которые нужны бесплатной прогулке,
остаются публичными.

Дальше папку paid_content/<slug>/ нужно положить на сервер в paid/<slug>/ (рядом с main.py).
Бэкенд отдаёт их по GET /api/walks/<slug>/files/<путь> с заголовком X-Access-Code.

Запуск:  python tools/split_paid_content.py           (только показать план)
         python tools/split_paid_content.py --apply   (скопировать и удалить публичные копии)
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "paid_content"


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def walk_files(entry: dict) -> set[str]:
    files = {entry["dataPath"]}
    walk = load(ROOT / entry["dataPath"])
    for stop in walk.get("stops", []):
        place = stop.get("placeId", "").removeprefix("place-")
        if place:
            files.add(f"data/places/{place}.json")
            path = ROOT / f"data/places/{place}.json"
            if path.exists():
                for track in (load(path).get("audio") or {}).values():
                    if track.get("src"):
                        files.add(track["src"])
    for seg in walk.get("segments") or []:
        if seg.get("geometryRef"):
            files.add(seg["geometryRef"])
    return files


def main() -> int:
    apply = "--apply" in sys.argv
    catalog = load(ROOT / "data/catalog/walks.json")
    free_files: set[str] = set()
    paid: dict[str, set[str]] = {}
    for entry in catalog["walks"]:
        if not entry.get("dataPath"):
            continue
        if not (ROOT / entry["dataPath"]).exists():
            print(f"{entry['slug']}: уже перенесена, пропускаю")
            continue
        files = walk_files(entry)
        if entry.get("accessType") == "paid":
            paid[entry["slug"]] = files
        else:
            free_files |= files

    for slug, files in paid.items():
        print(f"\n== {slug}")
        for rel in sorted(files):
            src = ROOT / rel
            if rel in free_files:
                print(f"  оставлен публичным (нужен бесплатной прогулке): {rel}")
                continue
            if not src.exists():
                print(f"  ! нет файла: {rel}")
                continue
            dst = OUT / slug / rel
            print(f"  {'перенос' if apply else 'будет перенесён'}: {rel} -> paid_content/{slug}/{rel}")
            if apply:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
                src.unlink()
    if not apply:
        print("\nЭто пробный запуск. Добавьте --apply, чтобы выполнить перенос.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
