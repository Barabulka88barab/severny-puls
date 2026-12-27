"""Строит пешую линию маршрута по порядку точек в walk.json.
Запуск из папки сайта:  python tools/build_route.py murmansk-2h   (нужен интернет)"""
import json
import math
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/"


def load(rel):
    return json.loads((ROOT / rel).read_text(encoding="utf-8-sig"))


slug = sys.argv[1] if len(sys.argv) > 1 else "murmansk-2h"
walk = load(f"data/walks/{slug}/walk.json")
points = []
for stop in sorted(walk["stops"], key=lambda s: s["order"]):
    c = load(f"data/places/{stop['placeId'].removeprefix('place-')}.json")["coordinates"]
    points.append(f"{c['lng']},{c['lat']}")

request = urllib.request.Request(API + ";".join(points) + "?overview=full&geometries=geojson",
                                 headers={"User-Agent": "SevernyPuls-route-build/1.0"})
with urllib.request.urlopen(request, timeout=30) as response:
    route = json.load(response)["routes"][0]

target = walk["segments"][0]["geometryRef"]
data = load(target)
feature = data["features"][0]
feature["geometry"] = route["geometry"]
feature["properties"].update(distance_m=round(route["distance"], 1), duration_seconds=round(route["duration"], 1))
(ROOT / target).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

# то же расстояние в каталоге, чтобы карточка и карта не расходились
catalog_path = ROOT / "data/catalog/walks.json"
text = catalog_path.read_text(encoding="utf-8-sig")
entry = next(w for w in json.loads(text)["walks"] if w["slug"] == slug)
old = f'"distanceMeters": {entry["distanceMeters"]}'
if text.count(old) == 1:
    catalog_path.write_text(text.replace(old, f'"distanceMeters": {round(route["distance"], 2)}'), encoding="utf-8")

print(f"Готово: {route['distance'] / 1000:.2f} км, около {math.ceil(route['duration'] / 60)} мин ходьбы")
