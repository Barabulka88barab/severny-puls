#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Одноразовое геокодирование справочника Мурманска через публичный Nominatim.
Запуск:
  py geocode_murmansk.py murmansk_toilets_pharmacies.csv

Требования: Python 3.9+, интернет.
Перед запросами скрипт попросит указать контакт для User-Agent.
Публичный Nominatim: максимум 1 запрос/сек., один поток; результаты кэшируются.
Все найденные координаты помечаются как требующие визуальной проверки.
"""
import csv
import json
import sqlite3
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ENDPOINT = "https://nominatim.openstreetmap.org/search"
MIN_INTERVAL = 1.1
CACHE_FILE = Path("murmansk_geocode_cache.sqlite3")


def norm(value):
    return " ".join((value or "").strip().lower().split())


def geocode(query, user_agent):
    params = urllib.parse.urlencode({
        "q": query,
        "format": "jsonv2",
        "addressdetails": 1,
        "limit": 1,
        "countrycodes": "ru",
    })
    request = urllib.request.Request(
        ENDPOINT + "?" + params,
        headers={
            "User-Agent": user_agent,
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def main():
    if len(sys.argv) < 2:
        print("Укажите CSV: py geocode_murmansk.py murmansk_toilets_pharmacies.csv")
        raise SystemExit(2)

    source = Path(sys.argv[1])
    if not source.exists():
        print(f"Файл не найден: {source}")
        raise SystemExit(2)

    contact = input("Контакт для User-Agent (email или сайт проекта): ").strip()
    if not contact:
        print("Нужен контакт: публичный Nominatim требует идентифицирующий User-Agent.")
        raise SystemExit(2)
    user_agent = f"MurmanskPOI-Geocoder/1.0 ({contact})"

    with source.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        fieldnames = list(reader.fieldnames or [])
        rows = list(reader)

    extra_fields = [
        "geocode_status", "geocode_display_name", "geocode_type",
        "geocode_osm_type", "geocode_osm_id", "geocode_place_rank",
        "geocode_checked_at",
    ]
    for field in extra_fields:
        if field not in fieldnames:
            fieldnames.append(field)

    db = sqlite3.connect(CACHE_FILE)
    db.execute("""
        CREATE TABLE IF NOT EXISTS cache (
            query TEXT PRIMARY KEY,
            result_json TEXT NOT NULL,
            checked_at TEXT NOT NULL
        )
    """)
    db.commit()

    last_request = 0.0
    newly_requested = 0
    matched = 0
    no_match = 0
    skipped_existing = 0

    for index, row in enumerate(rows, 1):
        lat = (row.get("latitude") or "").strip()
        lon = (row.get("longitude") or "").strip()
        if lat and lon:
            skipped_existing += 1
            row.setdefault("geocode_status", "coordinates_already_present")
            continue

        query = (row.get("map_query") or "").strip()
        if not query:
            address = (row.get("address") or "").strip()
            query = f"{address}, Мурманск, Россия" if address else ""

        if not query:
            row["geocode_status"] = "missing_query"
            no_match += 1
            continue

        cached = db.execute(
            "SELECT result_json, checked_at FROM cache WHERE query=?",
            (norm(query),)
        ).fetchone()

        if cached:
            results = json.loads(cached[0])
            checked_at = cached[1]
        else:
            wait = MIN_INTERVAL - (time.monotonic() - last_request)
            if wait > 0:
                time.sleep(wait)
            last_request = time.monotonic()
            try:
                results = geocode(query, user_agent)
                newly_requested += 1
                checked_at = datetime.now(timezone.utc).isoformat()
                db.execute(
                    "INSERT OR REPLACE INTO cache(query,result_json,checked_at) VALUES(?,?,?)",
                    (norm(query), json.dumps(results, ensure_ascii=False), checked_at)
                )
                db.commit()
            except Exception as exc:
                row["geocode_status"] = f"request_error: {type(exc).__name__}: {exc}"
                no_match += 1
                print(f"[{index}/{len(rows)}] Ошибка запроса: {query} — {exc}")
                continue

        row["geocode_checked_at"] = checked_at
        if not results:
            row["geocode_status"] = "no_match"
            no_match += 1
            print(f"[{index}/{len(rows)}] Не найдено: {query}")
            continue

        result = results[0]
        address_parts = result.get("address") or {}
        place_text = " ".join([
            result.get("display_name", ""),
            " ".join(str(v) for v in address_parts.values()),
        ]).lower()

        # Не принимаем совпадения из другого города/страны.
        if "мурманск" not in place_text and "росляково" not in place_text:
            row["geocode_status"] = "review_wrong_locality"
            no_match += 1
            print(f"[{index}/{len(rows)}] Другой населённый пункт: {query}")
            continue

        row["latitude"] = result.get("lat", "")
        row["longitude"] = result.get("lon", "")
        row["geocode_display_name"] = result.get("display_name", "")
        row["geocode_type"] = result.get("type", "")
        row["geocode_osm_type"] = result.get("osm_type", "")
        row["geocode_osm_id"] = result.get("osm_id", "")
        row["geocode_place_rank"] = result.get("place_rank", "")
        row["geocode_status"] = "found_needs_visual_check"
        matched += 1
        print(f"[{index}/{len(rows)}] Найдено (проверить): {query}")

    output_csv = source.with_name(source.stem + "_geocoded.csv")
    with output_csv.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)

    features = []
    for row in rows:
        try:
            lat = float(row.get("latitude") or "")
            lon = float(row.get("longitude") or "")
        except (TypeError, ValueError):
            lat = lon = None

        geometry = (
            {"type": "Point", "coordinates": [lon, lat]}
            if lat is not None and lon is not None else None
        )
        properties = {k: v for k, v in row.items()
                      if k not in ("latitude", "longitude")}
        features.append({
            "type": "Feature",
            "geometry": geometry,
            "properties": properties,
        })

    geojson = {
        "type": "FeatureCollection",
        "name": "Murmansk toilets and pharmacies",
        "attribution": "© OpenStreetMap contributors",
        "features": features,
    }
    output_geojson = source.with_name(source.stem + "_geocoded.geojson")
    output_geojson.write_text(
        json.dumps(geojson, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    db.close()
    print("\nГотово.")
    print(f"Всего записей: {len(rows)}")
    print(f"Найдено координат (требуют проверки): {matched}")
    print(f"Не найдено/ошибки/другая локация: {no_match}")
    print(f"Уже имели координаты: {skipped_existing}")
    print(f"Новых запросов к Nominatim: {newly_requested}")
    print(f"CSV: {output_csv}")
    print(f"GeoJSON: {output_geojson}")
    print(f"Кэш: {CACHE_FILE}")
    print("Важно: найденная точка не подтверждает, что организация/туалет сейчас работает.")
    print("Для карты укажите атрибуцию © OpenStreetMap contributors.")


if __name__ == "__main__":
    main()
