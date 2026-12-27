#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
Сборка базы POI для «Северного пульса» из murmansk-poi.json.

Запуск из D:\Severny_Puls\toilets:
  py .\build_poi_2gis.py
"""

import argparse
import json
import re
from pathlib import Path

LANGS = ("ru", "en", "zh-CN", "hi")


def clean_str(val) -> str:
    if val is None:
        return ""
    return " ".join(str(val).strip().split())


def normalize_i18n(val, fallback_lang: str = "ru") -> dict[str, str]:
    if isinstance(val, dict):
        base = ""
        for k in (fallback_lang, "ru", "en"):
            if clean_str(val.get(k)):
                base = clean_str(val[k])
                break
        if not base:
            for v in val.values():
                if clean_str(v):
                    base = clean_str(v)
                    break
        return {lang: (clean_str(val.get(lang)) or base) for lang in LANGS}

    text = clean_str(val)
    return {lang: text for lang in LANGS}


def classify_item(raw_category: str, raw_subtype: str, title_ru: str, address_ru: str) -> tuple[str, str]:
    cat = clean_str(raw_category).lower()
    sub = clean_str(raw_subtype).lower()
    text_low = f"{title_ru} {address_ru}".lower()

    if sub in {"pharmacy_point", "point", "aptechka_point"} or re.search(r"аптечн[а-яё]*\s+пункт", text_low):
        return "pharmacy_point", (sub or "pharmacy_point")

    if cat == "pharmacy":
        return "pharmacy", (sub or "general")

    return "toilet", (sub or "public")


def resolve_default_input() -> Path:
    for cand in (
        Path("../data/poi/murmansk-poi.json"),
        Path("data/poi/murmansk-poi.json"),
        Path("D:/Severny_Puls/data/poi/murmansk-poi.json"),
    ):
        if cand.exists():
            return cand
    return Path("../data/poi/murmansk-poi.json")


def build_records(source_path: Path) -> tuple[list[dict], int, str]:
    payload = json.loads(source_path.read_text(encoding="utf-8"))
    raw_items = payload.get("items") if isinstance(payload, dict) else payload
    if not isinstance(raw_items, list):
        raise ValueError("Ожидался массив items в murmansk-poi.json.")

    records: list[dict] = []
    seen_ids: set[str] = set()

    for row in raw_items:
        item_id = clean_str(row.get("id"))
        if not item_id or item_id in seen_ids:
            continue

        coords = row.get("coords")
        if not isinstance(coords, list) or len(coords) < 2:
            continue
        lat, lon = float(coords[0]), float(coords[1])

        seen_ids.add(item_id)
        title_i18n = normalize_i18n(row.get("title"), "ru")
        address_i18n = normalize_i18n(row.get("address"), "ru")
        hours_i18n = normalize_i18n(row.get("hours"), "ru")
        note_i18n = normalize_i18n(row.get("note"), "ru")

        category, subtype = classify_item(
            row.get("category", ""),
            row.get("subtype", ""),
            title_i18n["ru"],
            address_i18n["ru"],
        )
        is_24h = subtype == "24h" or any(
            kw in hours_i18n["ru"].lower() for kw in ("круглосуточно", "24/7", "24 часа")
        )

        records.append({
            "id": item_id,
            "name": title_i18n["ru"],
            "title": title_i18n,
            "category": category,
            "subtype": subtype,
            "address": address_i18n["ru"],
            "opening_hours": hours_i18n["ru"],
            "hours": hours_i18n,
            "notes": note_i18n["ru"],
            "note": note_i18n,
            "isSponsored": bool(row.get("isSponsored", False)),
            "is24h": is_24h,
            "coords": [round(lat, 7), round(lon, 7)],
        })

    version = payload.get("version", 1) if isinstance(payload, dict) else 1
    city = clean_str(payload.get("city") if isinstance(payload, dict) else "") or "murmansk"
    return records, version, city


def write_js(records: list[dict], version: int, city: str, out_path: Path) -> None:
    counts = {
        "total": len(records),
        "toilets": sum(1 for r in records if r["category"] == "toilet"),
        "pharmacies": sum(1 for r in records if r["category"] == "pharmacy"),
        "pharmacyPoints": sum(1 for r in records if r["category"] == "pharmacy_point"),
    }
    output = {
        "version": version,
        "city": city,
        "counts": counts,
        "items": records,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        "window.SEVERNY_PULS_POI = " + json.dumps(output, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )


def write_geojson(records: list[dict], out_path: Path) -> None:
    features = []
    for item in records:
        lat, lon = item["coords"]
        props = {k: v for k, v in item.items() if k != "coords"}
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": props,
        })

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Сборка POI для «Северного пульса».")
    parser.add_argument("--input", type=Path, default=resolve_default_input())
    parser.add_argument("--out-js", type=Path, default=Path("murmansk_poi_severny_puls.js"))
    parser.add_argument("--out-geojson", type=Path, default=Path("murmansk_map_release.geojson"))
    args = parser.parse_args()

    if not args.input.exists():
        raise SystemExit(f"Файл не найден: {args.input.resolve()}")

    records, version, city = build_records(args.input)
    write_js(records, version, city, args.out_js)
    write_geojson(records, args.out_geojson)
    print(
        f"Готово: {len(records)} точек "
        f"(туалеты: {sum(1 for r in records if r['category'] == 'toilet')}, "
        f"аптеки: {sum(1 for r in records if r['category'] == 'pharmacy')}, "
        f"аптечные пункты: {sum(1 for r in records if r['category'] == 'pharmacy_point')})"
    )


if __name__ == "__main__":
    main()