// js/walk-router.js — пешеходная прокладка маршрута с кэшем и безопасным фолбэком
(function () {
  const OSRM_FOOT_BASE = "https://router.project-osrm.org/route/v1/foot";
  const CACHE_PREFIX = "sp_walk_route_v1:";

  function isValidLatLng(pt) {
    return (
      Array.isArray(pt) &&
      pt.length === 2 &&
      Number.isFinite(Number(pt[0])) &&
      Number.isFinite(Number(pt[1])) &&
      Math.abs(Number(pt[0])) <= 90 &&
      Math.abs(Number(pt[1])) <= 180
    );
  }

  function haversineMeters(a, b) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(b[0] - a[0]);
    const dLon = toRad(b[1] - a[1]);
    const lat1 = toRad(a[0]);
    const lat2 = toRad(b[0]);

    const sinLat = Math.sin(dLat / 2);
    const sinLon = Math.sin(dLon / 2);
    const h =
      sinLat * sinLat +
      Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;

    return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function makeCacheKey(from, to) {
    return (
      CACHE_PREFIX +
      `${Number(from[0]).toFixed(5)},${Number(from[1]).toFixed(5)}->` +
      `${Number(to[0]).toFixed(5)},${Number(to[1]).toFixed(5)}`
    );
  }

  function readCachedRoute(key) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.coords) && parsed.coords.length >= 2) {
        return parsed;
      }
    } catch (_) {}
    return null;
  }

  function writeCachedRoute(key, payload) {
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
    } catch (_) {}
  }

  function getCurrentPosition(options = {}) {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) {
        reject(new Error("Geolocation is not supported by this browser."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve([pos.coords.latitude, pos.coords.longitude]);
        },
        (err) => reject(err),
        Object.assign(
          {
            enableHighAccuracy: true,
            timeout: 8000,
            maximumAge: 15000,
          },
          options
        )
      );
    });
  }

  /**
   * Строит пешеходный маршрут между двумя точками [lat, lon].
   * Возвращает { coords: [[lat, lon], ...], distanceMeters, durationSec, isFallback }
   */
  async function buildWalkingRoute(from, to, opts = {}) {
    if (!isValidLatLng(from) || !isValidLatLng(to)) {
      throw new Error("Invalid route coordinates.");
    }

    const start = [Number(from[0]), Number(from[1])];
    const end = [Number(to[0]), Number(to[1])];
    const cacheKey = makeCacheKey(start, end);

    if (!opts.skipCache) {
      const cached = readCachedRoute(cacheKey);
      if (cached) return cached;
    }

    const controller = new AbortController();
    const timeoutMs = opts.timeoutMs || 7000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const url =
      `${OSRM_FOOT_BASE}/${start[1]},${start[0]};${end[1]},${end[0]}` +
      `?overview=full&geometries=geojson&steps=false`;

    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        throw new Error(`OSRM HTTP ${res.status}`);
      }

      const data = await res.json();
      const route = Array.isArray(data?.routes) ? data.routes[0] : null;
      const lineCoords = route?.geometry?.coordinates;

      if (!Array.isArray(lineCoords) || lineCoords.length < 2) {
        throw new Error("Empty geometry returned by OSRM.");
      }

      // GeoJSON хранит [lon, lat], Leaflet ждёт [lat, lon]
      const latLngs = lineCoords
        .filter((pair) => Array.isArray(pair) && pair.length >= 2)
        .map((pair) => [Number(pair[1]), Number(pair[0])]);

      const result = {
        coords: latLngs,
        distanceMeters: Math.round(Number(route.distance) || haversineMeters(start, end)),
        durationSec: Math.round(Number(route.duration) || 0),
        isFallback: false,
      };

      writeCachedRoute(cacheKey, result);
      return result;
    } catch (_) {
      const directMeters = Math.round(haversineMeters(start, end));
      // Средняя скорость пешком ~4.5 км/ч = 1.25 м/с
      const fallbackResult = {
        coords: [start, end],
        distanceMeters: directMeters,
        durationSec: Math.round(directMeters / 1.25),
        isFallback: true,
      };
      return fallbackResult;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Строит пешеходный маршрут от текущего GPS пользователя до целевой точки [lat, lon].
   */
  async function routeFromUserTo(targetLatLng, fallbackOrigin = null, opts = {}) {
    let origin = fallbackOrigin;
    try {
      origin = await getCurrentPosition(opts.geoOptions);
    } catch (_) {
      if (!isValidLatLng(origin)) {
        throw new Error("Unable to determine starting position.");
      }
    }
    const route = await buildWalkingRoute(origin, targetLatLng, opts);
    return Object.assign({ origin, target: targetLatLng }, route);
  }

  function formatWalkSummary(routeInfo, lang = "ru") {
    const meters = Number(routeInfo?.distanceMeters) || 0;
    const sec = Number(routeInfo?.durationSec) || 0;
    const distText =
      meters >= 1000
        ? `${(meters / 1000).toFixed(1)} ${lang === "ru" ? "км" : "km"}`
        : `${meters} ${lang === "ru" ? "м" : "m"}`;

    const mins = Math.max(1, Math.round(sec / 60));
    const timeText =
      lang === "ru" ? `~${mins} мин пешком` : `~${mins} min walk`;

    return `${distText} · ${timeText}`;
  }

  window.SevernyPulsRouter = {
    buildWalkingRoute,
    routeFromUserTo,
    formatWalkSummary,
    haversineMeters,
  };
})();