#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Единый пайплайн обработки справочника туалетов и аптек Мурманска для «Северного пульса».

Запуск:
  py process_murmansk_poi.py --input murmansk_toilets_pharmacies_geocoded.csv --skip-network
  py process_murmansk_poi.py --input murmansk_toilets_pharmacies_field_check.csv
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

    # Приоритет: сначала полный аудит, затем исходные таблицы (никогда не берём *_backlog.csv по умолчанию)
    candidates = [
        Path("murmansk_audit_full.csv"),
        Path("murmansk_toilets_pharmacies_field_check.csv"),
        Path("murmansk_toilets_pharmacies_geocoded.csv"),
        Path("murmansk_toilets_pharmacies.csv"),
        Path("../murmansk_audit_full.csv"),
        Path("../murmansk_toilets_pharmacies_field_check.csv"),
        Path("../murmansk_toilets_pharmacies_geocoded.csv"),
        Path("../murmansk_toilets_pharmacies.csv"),
    ]
    for c in candidates:
        if c.exists():
            return c

    for folder in (Path("."), Path("..")):
        if folder.exists():
            for p in sorted(folder.glob("*murmansk*.csv")):
                low = p.name.lower()
                if "backlog" not in low and "audit_full" not in low:
                    return p

    raise SystemExit(
        "Не найден исходный CSV-файл. Укажите путь явно: "
        "py process_murmansk_poi.py --input murmansk_toilets_pharmacies_geocoded.csv"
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
