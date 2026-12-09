#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Единый пайплайн обработки справочника туалетов и аптек Мурманска для «Северного пульса».

Запуск:
  py process_murmansk_poi.py --skip-network
  py process_murmansk_poi.py --input путь/к/файлу.csv
"""
import argparse
import csv
import json
import re
import sqlite3
import time
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ENDPOINT = "https://nominatim.openstreetmap.org/search"
MIN_INTERVAL = 1.15
DEFAULT_CACHE = Path("murmansk_geocode_cache.sqlite3")
DEFAULT_OVERRIDES = Path("manual_overrides.json")

MURMANSK_BBOX = {
    "lat_min": 68.895,
    "lat_max": 69.065,
    "lon_min": 33.000,
    "lon_max": 33.250,
}

INITIAL_OVERRIDES = {
    "toilet-gas-01": {
        "comment": "АЗС ЛУКОЙЛ, пр. Кольский, 112А (Nominatim уводил в Колу; уточнить пин на спутнике)",
        "latitude": None,
        "longitude": None,
        "field_ready_for_map": False
    },
    "pharmacy-058": {
        "comment": "Аптека Апрель, ул. Юрия Гагарина, 6 (развести с pharmacy-077)",
        "latitude": None,
        "longitude": None,
        "field_ready_for_map": False
    },
    "pharmacy-077": {
        "comment": "Аптека Алоэ, ул. Юрия Гагарина, 3 (развести с pharmacy-058)",
        "latitude": None,
        "longitude": None,
        "field_ready_for_map": False
    }
}


def resolve_input_file(explicit_input: str | None) -> Path:
    if explicit_input:
        p = Path(explicit_input)
        if p.exists():
            return p
        raise SystemExit(f"Указанный файл не найден: {p}")

    # Ищем подходящий CSV в текущей папке и в родительской
    candidates = [
        Path("murmansk_toilets_pharmacies_field_check.csv"),
        Path("murmansk_toilets_pharmacies_geocoded.csv"),
        Path("murmansk_toilets_pharmacies.csv"),
        Path("../murmansk_toilets_pharmacies_field_check.csv"),
        Path("../murmansk_toilets_pharmacies_geocoded.csv"),
        Path("../murmansk_toilets_pharmacies.csv"),
    ]
    for c in candidates:
        if c.exists():
            return c

    # Берём первый CSV с murmansk в названии, если он есть
    for folder in (Path("."), Path("..")):
        if folder.exists():
            for p in sorted(folder.glob("*murmansk*.csv")):
                return p

    raise SystemExit(
        "Не найден входной CSV-файл. Положите CSV рядом со скриптом или укажите путь: "
        "py process_murmansk_poi.py --input путЬ\к\файлу.csv"
    )


def norm(value: str) -> str:
    return " ".join((value or "").strip().lower().split())


def in_murmansk_bbox(lat: float, lon: float) -> bool:
    return (
        MURMANSK_BBOX["lat_min"] <= lat <= MURMANSK_BBOX["lat_max"]
        and MURMANSK_BBOX["lon_min"] <= lon <= MURMANSK_BBOX["lon_max"]
    )


def build_query_variants(row: dict) -> list[str]:
    variants = []
    raw_query = (row.get("map_query") or "").strip()
    address = (row.get("address") or "").strip()

    if raw_query:
        variants.append(raw_query)

    if address:
        base = f"{address}, Мурманск, Россия"
        if base not in variants:
            variants.append(base)

        cleaned = re.sub(
            r"^(сквер|зона отдыха|зелёная зона|зеленая зона|район|здание у автобусной остановки|автостоянка)[,\s]+",
            "",
            address,
            flags=re.IGNORECASE,
        ).strip()
        cleaned_korp = re.sub(r",?\s*корпус\s*(\d+)", r"к\1", cleaned, flags=re.IGNORECASE)

        for cand in (cleaned, cleaned_korp):
            if cand and cand != address:
                q = f"{cand}, Мурманск, Россия"
                if q not in variants:
                    variants.append(q)

    return variants


def fetch_nominatim(query: str, user_agent: str) -> list[dict]:
    params = urllib.parse.urlencode({
        "q": query,
        "format": "jsonv2",
        "addressdetails": 1,
        "limit": 3,
        "countrycodes": "ru",
    })
    req = urllib.request.Request(
        f"{ENDPOINT}?{params}",
        headers={"User-Agent": user_agent, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def query_with_cache(
    db: sqlite3.Connection,
    query: str,
    user_agent: str,
    skip_network: bool,
    last_req_ts: list[float],
) -> tuple[list[dict] | None, str]:
    key = norm(query)
    cached = db.execute(
        "SELECT result_json, checked_at FROM cache WHERE query=?", (key,)
    ).fetchone()
    if cached:
        return json.loads(cached[0]), cached[1]

    if skip_network:
        return None, ""

    wait = MIN_INTERVAL - (time.monotonic() - last_req_ts[0])
    if wait > 0:
        time.sleep(wait)
    last_req_ts[0] = time.monotonic()

    results = fetch_nominatim(query, user_agent)
    checked_at = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT OR REPLACE INTO cache(query, result_json, checked_at) VALUES(?,?,?)",
        (key, json.dumps(results, ensure_ascii=False), checked_at),
    )
    db.commit()
    return results, checked_at


def extract_house_number(address: str) -> str:
    m = re.search(r"\b(\d+[а-яА-Яa-zA-Z]?(?:[/кК]\d+)?)\b", address or "")
    return m.group(1).lower() if m else ""


def classify_row(row: dict, coord_counts: Counter) -> None:
    lat_str = (row.get("latitude") or "").strip()
    lon_str = (row.get("longitude") or "").strip()
    address = (row.get("address") or "").strip()
    display_name = (row.get("geocode_display_name") or "").strip()
    g_type = (row.get("geocode_type") or "").strip().lower()
    place_rank = str(row.get("geocode_place_rank") or "").strip()

    if not lat_str or not lon_str:
        row["review_class"] = "NO_COORDINATES"
        row["review_status_ru"] = "Координаты не найдены"
        row["field_bucket"] = "no_coords_backlog"
        row["next_action"] = "Уточнить адрес или ориентир и поставить точку вручную."
        return

    try:
        lat = float(lat_str)
        lon = float(lon_str)
    except ValueError:
        row["review_class"] = "INVALID_COORDINATES"
        row["review_status_ru"] = "Некорректный формат координат"
        row["field_bucket"] = "bad_coords_fix_before_ride"
        row["next_action"] = "Исправить формат координат."
        return

    if not in_murmansk_bbox(lat, lon) or (
        display_name and "мурманск" not in display_name.lower() and "росляково" not in display_name.lower()
    ):
        row["review_class"] = "LOCATION_MISMATCH"
        row["review_status_ru"] = "Другая локация (за пределами Мурманска) — координаты не использовать"
        row["field_bucket"] = "bad_coords_fix_before_ride"
        row["next_action"] = "Не использовать координаты; задать точку вручную в Мурманске."
        return

    coord_key = (round(lat, 6), round(lon, 6))
    if coord_counts[coord_key] > 1:
        row["duplicate_coordinates"] = f"ДУБЛЬ ({coord_counts[coord_key]} записи с теми же координатами)"
        row["review_class"] = "DUPLICATE_COORDINATES"
        row["review_status_ru"] = "Дубль координат — возможна привязка к центру улицы"
        row["field_bucket"] = "bad_coords_fix_before_ride"
        row["next_action"] = "Развести координаты по конкретным зданиям вручную."
        return
    else:
        row["duplicate_coordinates"] = ""

    if row.get("geocode_status") == "manual_verified":
        row["review_class"] = "MANUAL_VERIFIED"
        row["review_status_ru"] = "Координаты подтверждены вручную"
        row["field_bucket"] = "ready_for_map"
        row["next_action"] = "Готово к публикации на карте."
        return

    expected_house = extract_house_number(address)
    if expected_house and (g_type in {"residential", "tertiary", "secondary", "primary", "unclassified", "road", "pedestrian"} or place_rank == "26"):
        row["review_class"] = "STREET_MATCH_NUMBER_UNCONFIRMED"
        row["review_status_ru"] = "Найдена только улица, номер дома не подтверждён"
        row["field_bucket"] = "ready_for_field_ride"
        row["next_action"] = "Уточнить номер дома на карте перед публикацией."
        return

    if not expected_house:
        row["review_class"] = "STREET_OR_PLACE_ONLY"
        row["review_status_ru"] = "Найден ориентир или улица, точный вход не подтверждён"
        row["field_bucket"] = "ready_for_field_ride"
        row["next_action"] = "Проверить точное расположение модуля/входа на карте."
        return

    row["review_class"] = "ADDRESS_MATCH_CANDIDATE"
    row["review_status_ru"] = "Кандидат: адрес совпадает, нужна проверка точки и работы"
    row["field_bucket"] = "ready_for_field_ride"
    row["next_action"] = "Сверить метку на карте и актуальный режим работы."


def main():
    parser = argparse.ArgumentParser(description="Геокодирование и аудит POI Мурманска")
    parser.add_argument("--input", default="", help="Путь к входному CSV")
    parser.add_argument("--cache", default=str(DEFAULT_CACHE), help="SQLite-кэш Nominatim")
    parser.add_argument("--overrides", default=str(DEFAULT_OVERRIDES), help="JSON с ручными правками")
    parser.add_argument("--skip-network", action="store_true", help="Не делать новые запросы в сеть")
    parser.add_argument("--contact", default="", help="Контакт для User-Agent Nominatim")
    parser.add_argument("--only-verified", action="store_true", help="В релизный GeoJSON включать только field_ready_for_map=True")
    args = parser.parse_args()

    source = resolve_input_file(args.input or None)
    print(f"Использую входной файл: {source}")

    overrides_path = Path(args.overrides)
    if not overrides_path.exists():
        overrides_path.write_text(
            json.dumps(INITIAL_OVERRIDES, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(f"Создан шаблон ручных правок: {overrides_path}")
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))

    with source.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        fieldnames = list(reader.fieldnames or [])
        rows = list(reader)

    required_cols = [
        "latitude", "longitude", "geocode_status", "geocode_display_name",
        "geocode_type", "geocode_osm_type", "geocode_osm_id", "geocode_place_rank",
        "geocode_checked_at", "review_class", "review_status_ru",
        "duplicate_coordinates", "field_bucket", "next_action", "field_ready_for_map",
    ]
    for col in required_cols:
        if col not in fieldnames:
            fieldnames.append(col)

    user_agent = ""
    if not args.skip_network:
        contact = args.contact.strip() or input("Контакт для User-Agent Nominatim (email/сайт, Enter для пропуска сети): ").strip()
        if not contact:
            print("Контакт не указан — переключаюсь в офлайн-режим (--skip-network).")
            args.skip_network = True
        else:
            user_agent = f"SevernyPuls-POI-Pipeline/1.0 ({contact})"

    db = sqlite3.connect(args.cache)
    db.execute("""
        CREATE TABLE IF NOT EXISTS cache (
            query TEXT PRIMARY KEY,
            result_json TEXT NOT NULL,
            checked_at TEXT NOT NULL
        )
    """)
    db.commit()

    last_req_ts = [0.0]

    for row in rows:
        row_id = (row.get("id") or "").strip()

        if row_id in overrides:
            ov = overrides[row_id]
            if ov.get("latitude") is not None and ov.get("longitude") is not None:
                row["latitude"] = str(ov["latitude"])
                row["longitude"] = str(ov["longitude"])
                row["geocode_status"] = "manual_verified"
                row["geocode_checked_at"] = datetime.now(timezone.utc).isoformat()
            if "field_ready_for_map" in ov:
                row["field_ready_for_map"] = str(bool(ov["field_ready_for_map"]))
            if ov.get("address"):
                row["address"] = ov["address"]
            if ov.get("opening_hours"):
                row["opening_hours"] = ov["opening_hours"]

        lat = (row.get("latitude") or "").strip()
        lon = (row.get("longitude") or "").strip()
        if lat and lon:
            continue

        matched_result = None
        matched_checked_at = ""
        for q in build_query_variants(row):
            results, checked_at = query_with_cache(
                db, q, user_agent, args.skip_network, last_req_ts
            )
            if results:
                for cand in results:
                    c_lat = float(cand["lat"])
                    c_lon = float(cand["lon"])
                    if in_murmansk_bbox(c_lat, c_lon):
                        matched_result = cand
                        matched_checked_at = checked_at
                        break
            if matched_result:
                break

        if matched_result:
            row["latitude"] = str(matched_result.get("lat", ""))
            row["longitude"] = str(matched_result.get("lon", ""))
            row["geocode_display_name"] = matched_result.get("display_name", "")
            row["geocode_type"] = matched_result.get("type", "")
            row["geocode_osm_type"] = matched_result.get("osm_type", "")
            row["geocode_osm_id"] = str(matched_result.get("osm_id", ""))
            row["geocode_place_rank"] = str(matched_result.get("place_rank", ""))
            row["geocode_status"] = "found_needs_visual_check"
            row["geocode_checked_at"] = matched_checked_at
        elif not args.skip_network:
            row["geocode_status"] = "no_match"

    db.close()

    coord_counts = Counter()
    for row in rows:
        try:
            lat = round(float(row.get("latitude") or ""), 6)
            lon = round(float(row.get("longitude") or ""), 6)
            coord_counts[(lat, lon)] += 1
        except ValueError:
            pass

    for row in rows:
        classify_row(row, coord_counts)

    full_csv = Path("murmansk_audit_full.csv")
    with full_csv.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)

    backlog_rows = [
        r for r in rows
        if r.get("field_bucket") in {"no_coords_backlog", "bad_coords_fix_before_ride"}
    ]
    backlog_csv = Path("murmansk_field_backlog.csv")
    with backlog_csv.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(backlog_rows)

    features = []
    for row in rows:
        if row.get("field_bucket") in {"no_coords_backlog", "bad_coords_fix_before_ride"}:
            continue
        status = (row.get("status") or "").lower()
        if "closed" in status:
            continue
        if args.only_verified and str(row.get("field_ready_for_map")).lower() != "true":
            continue

        try:
            lat = float(row["latitude"])
            lon = float(row["longitude"])
        except (KeyError, ValueError):
            continue

        is_verified = str(row.get("field_ready_for_map")).lower() == "true"
        props = {
            "id": row.get("id"),
            "name": row.get("name"),
            "category": row.get("category"),
            "subcategory": row.get("subcategory"),
            "address": row.get("address"),
            "opening_hours": row.get("opening_hours") or None,
            "access": row.get("access") or None,
            "phone": row.get("phone") or None,
            "status": row.get("status"),
            "review_class": row.get("review_class"),
            "verified": is_verified,
            "notes": row.get("notes") or None,
            "source": row.get("source") or None,
        }
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": props,
        })

    release_geojson = Path("murmansk_map_release.geojson")
    release_geojson.write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "name": "severny_puls_murmansk_poi",
                "attribution": "© OpenStreetMap contributors",
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "features": features,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    bucket_stats = Counter(r.get("field_bucket") for r in rows)
    print("\n=== ИТОГИ ОБРАБОТКИ ===")
    print(f"Всего записей: {len(rows)}")
    for k, v in bucket_stats.items():
        print(f"  {k}: {v}")
    print(f"Точек в murmansk_map_release.geojson: {len(features)}")
    print(f"Точек в бэклоге (murmansk_field_backlog.csv): {len(backlog_rows)}")


if __name__ == "__main__":
    main()
