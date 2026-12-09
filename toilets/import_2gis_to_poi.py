#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Импорт туалетов, аптек и аптечных пунктов из CSV-выгрузок 2ГИС
в многоязычный файл murmansk-poi.json для «Северного пульса».

Запуск из D:\Severny_Puls\toilets:
  py import_2gis_to_poi.py
  py build_poi_2gis.py
"""

import argparse
import csv
import json
import re
from pathlib import Path

LANGS = ("ru", "en", "zh-CN", "hi")


def clean_str(val) -> str:
    if val is None:
        return ""
    return " ".join(str(val).strip().split())


def parse_float(val):
    s = clean_str(val).replace(",", ".")
    if not s:
        return None
    try:
        num = float(s)
        return num if num == num else None
    except ValueError:
        return None


def parse_24h(val, hours_text: str) -> bool:
    s = clean_str(val).lower()
    if s in {"да", "true", "1", "yes"}:
        return True
    h = clean_str(hours_text).lower()
    return any(k in h for k in ("круглосуточно", "24/7", "24 часа"))


def is_real_pharmacy(name: str, rubrics: str) -> bool:
    n_low = clean_str(name).lower()
    r_low = clean_str(rubrics).lower()
    if "аптек" not in n_low and "аптек" not in r_low:
        return False

    rubric_parts = [p.strip() for p in r_low.split(";") if p.strip()]
    has_pharmacy_rubric = any(p == "аптеки" or p.startswith("аптеки") for p in rubric_parts)
    if not has_pharmacy_rubric:
        return False

    non_pharmacy_only = ("ветеринарн", "госпиталь", "гостиниц", "сауна", "бани", "пункт выдачи")
    if any(k in n_low for k in non_pharmacy_only) and "аптек" not in n_low:
        return False

    return True


def classify_2gis_row(raw_cat: str, name: str, rubrics: str, is_24h: bool) -> tuple[str, str]:
    n_low = clean_str(name).lower()
    r_low = clean_str(rubrics).lower()

    if raw_cat == "pharmacy":
        if re.search(r"аптечн[а-яё]*\s+пункт", n_low) or re.search(r"аптечн[а-яё]*\s+пункт", r_low):
            return "pharmacy", "pharmacy_point"
        return "pharmacy", "24h" if is_24h else "day"

    if "заправочн" in r_low or "азс" in n_low:
        return "toilet", "gas_station"
    if any(k in r_low for k in ("торгов", "гипермаркет", "супермаркет", "молл")):
        return "toilet", "supermarket"
    return "toilet", "free"


def translate_hours(hours_ru: str, is_24h: bool) -> dict[str, str]:
    if is_24h or clean_str(hours_ru).lower() == "круглосуточно":
        return {
            "ru": hours_ru or "Круглосуточно",
            "en": "Open 24 hours",
            "zh-CN": "24小时营业",
            "hi": "24 घंटे खुला",
        }
    return {
        "ru": hours_ru or "График уточняется",
        "en": hours_ru or "Hours to be checked",
        "zh-CN": hours_ru or "营业时间待核实",
        "hi": hours_ru or "समय की पुष्टि आवश्यक",
    }


def make_i18n_block(ru_text: str, en_text: str, zh_text: str, hi_text: str, existing=None) -> dict[str, str]:
    existing_dict = existing if isinstance(existing, dict) else {}
    defaults = {
        "ru": clean_str(ru_text),
        "en": clean_str(en_text) or clean_str(ru_text),
        "zh-CN": clean_str(zh_text) or clean_str(ru_text),
        "hi": clean_str(hi_text) or clean_str(ru_text),
    }
    return {lang: (clean_str(existing_dict.get(lang)) or defaults[lang]) for lang in LANGS}


def load_2gis_csv(csv_path: Path, forced_category: str) -> list[dict]:
    if not csv_path.exists():
        return []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, delimiter=";")
        return [dict(row, __forced_category=forced_category) for row in reader]


def resolve_default_target() -> Path:
    for cand in (
        Path("../data/poi/murmansk-poi.json"),
        Path("data/poi/murmansk-poi.json"),
        Path("D:/Severny_Puls/data/poi/murmansk-poi.json"),
    ):
        if cand.exists() or cand.parent.exists():
            return cand
    return Path("../data/poi/murmansk-poi.json")


def main() -> None:
    parser = argparse.ArgumentParser(description="Наполнение murmansk-poi.json из выгрузок 2ГИС.")
    parser.add_argument("--toilets-csv", type=Path, default=Path("murmansk_toilets_2gis.csv"))
    parser.add_argument("--pharmacies-csv", type=Path, default=Path("murmansk_pharmacies_2gis.csv"))
    parser.add_argument("--output", type=Path, default=resolve_default_target())
    parser.add_argument("--keep-existing", action="store_true", help="Сохранить существующие записи, которых нет в CSV.")
    args = parser.parse_args()

    existing_map: dict[str, dict] = {}
    base_version = 1
    base_city = "murmansk"
    if args.output.exists():
        existing_payload = json.loads(args.output.read_text(encoding="utf-8"))
        if isinstance(existing_payload, dict):
            base_version = existing_payload.get("version", 1)
            base_city = clean_str(existing_payload.get("city") or "murmansk")
            for it in existing_payload.get("items") or []:
                if clean_str(it.get("id")):
                    existing_map[clean_str(it["id"])] = it

    raw_rows = load_2gis_csv(args.toilets_csv, "toilet") + load_2gis_csv(args.pharmacies_csv, "pharmacy")
    items: list[dict] = []
    seen_ids: set[str] = set()

    for row in raw_rows:
        item_id = clean_str(row.get("id"))
        if not item_id or item_id in seen_ids:
            continue

        name = clean_str(row.get("название"))
        address = clean_str(row.get("адрес"))
        hours = clean_str(row.get("график"))
        rubrics = clean_str(row.get("рубрики"))
        lat = parse_float(row.get("широта"))
        lon = parse_float(row.get("долгота"))
        forced_cat = row["__forced_category"]

        if lat is None or lon is None or not name:
            continue

        if forced_cat == "pharmacy" and not is_real_pharmacy(name, rubrics):
            continue

        seen_ids.add(item_id)
        is_24h = parse_24h(row.get("круглосуточно"), hours)
        category, subtype = classify_2gis_row(forced_cat, name, rubrics, is_24h)
        prev = existing_map.get(item_id, {})

        if category == "pharmacy" and subtype == "pharmacy_point":
            en_title = f"{name} (Pharmacy Point)"
            zh_title = f"{name}（药房点）"
            hi_title = f"{name} (फार्मेसी पॉइंट)"
            ru_note = f"Аптечный пункт · {rubrics}" if rubrics else "Аптечный пункт"
            en_note = f"Pharmacy point · {rubrics}" if rubrics else "Pharmacy point"
            zh_note = f"药房点 · {rubrics}" if rubrics else "药房点"
            hi_note = f"फार्मेसी पॉइंट · {rubrics}" if rubrics else "फार्मेसी पॉइंट"
        elif category == "pharmacy":
            en_title = f"{name} (24h Pharmacy)" if is_24h else f"{name} (Pharmacy)"
            zh_title = f"{name}（24小时药店）" if is_24h else f"{name}（药店）"
            hi_title = f"{name} (24 घंटे फार्मेसी)" if is_24h else f"{name} (फार्मेसी)"
            ru_note = rubrics or ("Круглосуточная аптека" if is_24h else "Аптека")
            en_note = rubrics or ("24/7 pharmacy" if is_24h else "Pharmacy")
            zh_note = rubrics or ("24小时药店" if is_24h else "药店")
            hi_note = rubrics or ("24/7 फार्मेसी" if is_24h else "फार्मेसी")
        else:
            en_title = f"{name} (Restroom)"
            zh_title = f"{name}（卫生间）"
            hi_title = f"{name} (शौचालय)"
            ru_note = rubrics or ("Круглосуточный туалет" if is_24h else "Туалет")
            en_note = rubrics or ("24/7 restroom" if is_24h else "Restroom")
            zh_note = rubrics or ("24小时卫生间" if is_24h else "卫生间")
            hi_note = rubrics or ("24/7 शौचालय" if is_24h else "शौचालय")

        hours_block = translate_hours(hours, is_24h)

        items.append({
            "id": item_id,
            "category": category,
            "subtype": subtype,
            "coords": [round(lat, 7), round(lon, 7)],
            "isSponsored": bool(prev.get("isSponsored", False)),
            "title": make_i18n_block(name, en_title, zh_title, hi_title, prev.get("title")),
            "address": make_i18n_block(address, address, address, address, prev.get("address")),
            "hours": make_i18n_block(
                hours_block["ru"],
                hours_block["en"],
                hours_block["zh-CN"],
                hours_block["hi"],
                prev.get("hours"),
            ),
            "note": make_i18n_block(ru_note, en_note, zh_note, hi_note, prev.get("note")),
        })

    if args.keep_existing:
        for item_id, prev in existing_map.items():
            if item_id not in seen_ids:
                items.append(prev)
                seen_ids.add(item_id)

    payload = {
        "version": base_version,
        "city": base_city,
        "items": items,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    toilets_cnt = sum(1 for x in items if x["category"] == "toilet")
    pharmacies_cnt = sum(1 for x in items if x["category"] == "pharmacy" and x["subtype"] != "pharmacy_point")
    points_cnt = sum(1 for x in items if x["category"] == "pharmacy" and x["subtype"] == "pharmacy_point")
    print(
        f"Импортировано в {args.output}: всего {len(items)} "
        f"(туалеты: {toilets_cnt}, аптеки: {pharmacies_cnt}, аптечные пункты: {points_cnt})"
    )


if __name__ == "__main__":
    main()