// js/home-map.js — карта главного экрана «Северного пульса» с маршрутами, POI и пешеходной прокладкой
(function () {
  const MURMANSK_CENTER = [68.9707, 33.0749];
  const MURMANSK_ZOOM = 13;
  const MURMANSK_BOUNDS = [
    [68.88, 32.90],
    [69.05, 33.25],
  ];
  const CATALOG_URL = "data/catalog/walks.json";
  const FOOT_ROUTER_URLS = [
    "https://routing.openstreetmap.de/routed-foot/route/v1/foot",
    "https://router.project-osrm.org/route/v1/foot",
  ];
  const ROUTE_CACHE_PREFIX = "sp_hm_foot_v2:";
  const LANG_STORAGE_KEYS = ["severny_puls_lang", "sp_lang", "lang"];

  const TILE_CONFIG = {
    ru: {
      url: "tiles/murmansk/{z}/{x}/{y}.png",
      options: {
        minZoom: 12,
        maxNativeZoom: 15,
        maxZoom: 15,
        bounds: MURMANSK_BOUNDS,
        attribution: "&copy; OpenStreetMap contributors",
      },
    },
    en: {
      url: "tiles/murmansk-en/{z}/{x}/{y}.png",
      options: {
        minZoom: 12,
        maxNativeZoom: 15,
        maxZoom: 15,
        bounds: MURMANSK_BOUNDS,
        attribution: "&copy; OpenStreetMap contributors",
      },
    },
  };

  const I18N = {
    ru: {
      title: "Карта города и маршрутов",
      collapse: "Свернуть",
      expand: "Развернуть",
      routes: "Маршруты",
      pharmacy: "Аптеки",
      toilet: "Туалеты",
      cafe: "Кафе",
      legendFree: "Бесплатный маршрут",
      legendPaid: "Платный маршрут",
      catToilet: "Туалет",
      catPharmacy: "Аптека",
      catCafe: "Кафе",
      address: "Адрес",
      hours: "Часы работы",
      access: "Доступ",
      phone: "Телефон",
      notes: "Примечание",
      needsCheck: "Требует проверки точки/режима",
      routeTo: "Построить пеший маршрут",
      buildingRoute: "Строим пеший маршрут...",
      walkSummaryPrefix: "Пешком",
      walkFallbackNote: "Прямой ориентир (офлайн/фолбэк)",
      everyDay24: "Круглосуточно",
      city: "Мурманск",
      metersUnit: "м",
      kmUnit: "км",
      minUnit: "мин",
    },
    en: {
      title: "City & Routes Map",
      collapse: "Collapse",
      expand: "Expand",
      routes: "Routes",
      pharmacy: "Pharmacies",
      toilet: "Restrooms",
      cafe: "Cafes",
      legendFree: "Free route",
      legendPaid: "Paid route",
      catToilet: "Restroom",
      catPharmacy: "Pharmacy",
      catCafe: "Cafe",
      address: "Address",
      hours: "Hours",
      access: "Access",
      phone: "Phone",
      notes: "Note",
      needsCheck: "Needs location/hours check",
      routeTo: "Walking directions",
      buildingRoute: "Building walking route...",
      walkSummaryPrefix: "Walking",
      walkFallbackNote: "Direct line (offline/fallback)",
      everyDay24: "Open 24 hours",
      city: "Murmansk",
      metersUnit: "m",
      kmUnit: "km",
      minUnit: "min",
    },
    "zh-CN": {
      title: "城市与路线地图",
      collapse: "收起",
      expand: "展开",
      routes: "路线",
      pharmacy: "药店",
      toilet: "洗手间",
      cafe: "咖啡馆",
      legendFree: "免费路线",
      legendPaid: "付费路线",
      catToilet: "洗手间",
      catPharmacy: "药店",
      catCafe: "咖啡馆",
      address: "地址",
      hours: "营业时间",
      access: "通行说明",
      phone: "电话",
      notes: "备注",
      needsCheck: "待核实位置或营业时间",
      routeTo: "步行路线",
      buildingRoute: "正在规划步行路线...",
      walkSummaryPrefix: "步行",
      walkFallbackNote: "直线参考（离线/备用）",
      everyDay24: "24小时营业",
      city: "摩尔曼斯克",
      metersUnit: "米",
      kmUnit: "公里",
      minUnit: "分钟",
    },
    hi: {
      title: "शहर और मार्ग मानचित्र",
      collapse: "समेड़ें",
      expand: "विस्तार करें",
      routes: "मार्ग",
      pharmacy: "फार्मेसी",
      toilet: "शौचालय",
      cafe: "कैफ़े",
      legendFree: "निःशुल्क मार्ग",
      legendPaid: "सशुल्क मार्ग",
      catToilet: "शौचालय",
      catPharmacy: "फार्मेसी",
      catCafe: "कैफ़े",
      address: "पता",
      hours: "समय",
      access: "पहुँच",
      phone: "फ़ोन",
      notes: "नोट",
      needsCheck: "स्थान या समय की जाँच आवश्यक",
      routeTo: "पैदल मार्ग बनाएं",
      buildingRoute: "पैदल मार्ग बनाया जा रहा है...",
      walkSummaryPrefix: "पैदल",
      walkFallbackNote: "सीधी रेखा (ऑफ़लाइन/फ़ॉलबैक)",
      everyDay24: "24 घंटे खुला",
      city: "मुरमंस्क",
      metersUnit: "मी",
      kmUnit: "किमी",
      minUnit: "मिनट",
    },
  };

  const DAY_ORDER = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

  const DAYS_MAP = {
    Пн: { ru: "Пн", en: "Mon", "zh-CN": "周一", hi: "सोम" },
    Вт: { ru: "Вт", en: "Tue", "zh-CN": "周二", hi: "मंगल" },
    Ср: { ru: "Ср", en: "Wed", "zh-CN": "周三", hi: "बुध" },
    Чт: { ru: "Чт", en: "Thu", "zh-CN": "周四", hi: "गुरु" },
    Пт: { ru: "Пт", en: "Fri", "zh-CN": "周五", hi: "शुक्र" },
    Сб: { ru: "Сб", en: "Sat", "zh-CN": "周六", hi: "शनि" },
    Вс: { ru: "Вс", en: "Sun", "zh-CN": "周日", hi: "रवि" },
  };

  const RUBRIC_MAP = {
    "аптеки": { en: "Pharmacies", "zh-CN": "药店", hi: "फार्मेसी" },
    "аптечные пункты": { en: "Pharmacy points", "zh-CN": "药房点", hi: "फार्मेसी पॉइंट" },
    "бады": { en: "Dietary supplements", "zh-CN": "膳食补充剂", hi: "सप्लीमेंट्स" },
    "ветеринарные аптеки": { en: "Veterinary pharmacies", "zh-CN": "兽用药店", hi: "पशु चिकित्सा फार्मेसी" },
    "медицинские товары": { en: "Medical supplies", "zh-CN": "医疗用品", hi: "चिकित्सा सामग्री" },
    "ортопедические изделия": { en: "Orthopedic goods", "zh-CN": "矫形用品", hi: "ऑर्थोपेडिक सामान" },
    "оптика": { en: "Optics", "zh-CN": "眼镜店", hi: "ऑप्टिक्स" },
    "доставка лекарств": { en: "Medicine delivery", "zh-CN": "药品配送", hi: "दवा डिलीवरी" },
    "заказ лекарств": { en: "Medicine order", "zh-CN": "药品预订", hi: "दवा ऑर्डर" },
    "доставка еды": { en: "Food delivery", "zh-CN": "外卖配送", hi: "फूड डिलीवरी" },
    "бары": { en: "Bars", "zh-CN": "酒吧", hi: "बार" },
    "гастробары": { en: "Gastropubs", "zh-CN": "美食酒吧", hi: "गैस्ट्रोबार" },
    "кафе": { en: "Cafes", "zh-CN": "咖啡馆", hi: "कैफे" },
    "кофейни": { en: "Coffee shops", "zh-CN": "咖啡店", hi: "कॉफी शॉप" },
    "рестораны": { en: "Restaurants", "zh-CN": "餐厅", hi: "रेस्तरां" },
    "быстрое питание": { en: "Fast food", "zh-CN": "快餐", hi: "फास्ट फूड" },
    "общественные туалеты": { en: "Public restrooms", "zh-CN": "公共卫生间", hi: "सार्वजनिक शौचालय" },
    "туалеты": { en: "Restrooms", "zh-CN": "卫生间", hi: "शौचालय" },
    "азс": { en: "Gas stations", "zh-CN": "加油站", hi: "पेट्रोल पंप" },
    "заправочные станции": { en: "Gas stations", "zh-CN": "加油站", hi: "पेट्रोल पंप" },
    "торговые центры": { en: "Shopping malls", "zh-CN": "购物中心", hi: "शॉपिंग मॉल" },
    "супермаркеты": { en: "Supermarkets", "zh-CN": "超市", hi: "सुपरमार्केट" },
    "гипермаркеты": { en: "Hypermarkets", "zh-CN": "大卖场", hi: "हाइपरमार्केट" },
    "гостиницы": { en: "Hotels", "zh-CN": "酒店", hi: "होटल" },
  };

  const STREET_TYPE_RULES = [
    { re: /\bпроспект\b/gi, en: "Avenue" },
    { re: /\bпр-?кт\.?/gi, en: "Avenue" },
    { re: /\bулица\b/gi, en: "Street" },
    { re: /\bул\.?/gi, en: "Street" },
    { re: /\bплощадь\b/gi, en: "Square" },
    { re: /\bпл\.?/gi, en: "Square" },
    { re: /\bпереулок\b/gi, en: "Lane" },
    { re: /\bпер\.?/gi, en: "Lane" },
    { re: /\bпроезд\b/gi, en: "Passage" },
    { re: /\bнабережная\b/gi, en: "Embankment" },
    { re: /\bнаб\.?/gi, en: "Embankment" },
    { re: /\bшоссе\b/gi, en: "Highway" },
    { re: /\bбульвар\b/gi, en: "Boulevard" },
  ];

  const KNOWN_STREETS = {
    "полярные зори": "Polyarnye Zori",
    "героев-североморцев": "Geroev-Severomortsev",
    "ленина": "Lenina",
    "кольский": "Kolsky",
    "карла маркса": "Karla Marksa",
    "воровского": "Vorovskogo",
    "шмидта": "Shmidta",
    "челюскинцев": "Chelyuskintsev",
    "коминтерна": "Kominterna",
    "самойловой": "Samoilovoi",
    "папанина": "Papanina",
    "книповича": "Knipovicha",
    "баумана": "Baumana",
    "скальная": "Skalnaya",
    "лобова": "Lobova",
    "зои космодемьянской": "Zoi Kosmodemyanskoy",
    "героев рыбачьего": "Geroev Rybachyego",
    "александрова": "Aleksandrova",
    "свердлова": "Sverdlova",
    "старостина": "Starostina",
    "марата": "Marata",
    "буркова": "Burkova",
    "егорова": "Egorova",
    "профсоюзов": "Profsoyuzov",
    "пять углов": "Pyat Uglov",
  };

  const TRANSLIT_MAP = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
    з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
    п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
    ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function readStoredLang() {
    for (const key of LANG_STORAGE_KEYS) {
      try {
        const val = window.localStorage.getItem(key);
        if (val) return val;
      } catch (_) {}
    }
    return "";
  }

  function resolveLang(lang) {
    const candidate =
      lang ||
      readStoredLang() ||
      document.documentElement.lang ||
      "ru";
    if (I18N[candidate]) return candidate;
    const lower = String(candidate).toLowerCase();
    if (lower.startsWith("zh")) return "zh-CN";
    if (lower.startsWith("hi")) return "hi";
    if (lower.startsWith("en")) return "en";
    return "ru";
  }

  function getTileModeForLang(lang) {
    return resolveLang(lang) === "ru" ? "ru" : "en";
  }

  function extractCoords(item) {
    if (!item || typeof item !== "object") return [NaN, NaN];
    const c = item.coords;
    if (Array.isArray(c) && c.length >= 2) {
      return [Number(c[0]), Number(c[1])];
    }
    if (c && typeof c === "object") {
      return [
        Number(c.lat ?? c.latitude),
        Number(c.lon ?? c.lng ?? c.longitude),
      ];
    }
    return [
      Number(item.lat ?? item.latitude),
      Number(item.lon ?? item.lng ?? item.longitude),
    ];
  }

  function resolvePoiTitle(item, lang, fallbackLabel) {
    if (item?.title && typeof item.title === "object") {
      const localized = item.title[lang] || item.title.en || item.title.ru;
      if (typeof localized === "string" && localized.trim()) {
        return localized.trim();
      }
    }
    if (typeof item?.name === "string" && item.name.trim()) {
      return item.name.trim();
    }
    return fallbackLabel;
  }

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

  function getUserLocation(timeoutMs = 7000) {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) {
        reject(new Error("Geolocation unavailable"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve([Number(pos.coords.latitude), Number(pos.coords.longitude)]);
        },
        (err) => reject(err),
        {
          enableHighAccuracy: true,
          timeout: timeoutMs,
          maximumAge: 15000,
        }
      );
    });
  }

  function makeRouteCacheKey(from, to) {
    return (
      ROUTE_CACHE_PREFIX +
      `${Number(from[0]).toFixed(5)},${Number(from[1]).toFixed(5)}->` +
      `${Number(to[0]).toFixed(5)},${Number(to[1]).toFixed(5)}`
    );
  }

  function readCachedRoute(key) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data && Array.isArray(data.coords) && data.coords.length >= 2) {
        return data;
      }
    } catch (_) {}
    return null;
  }

  function writeCachedRoute(key, payload) {
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
    } catch (_) {}
  }

  async function requestFootEndpoint(baseUrl, start, end, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const url =
      `${baseUrl}/${start[1]},${start[0]};${end[1]},${end[0]}` +
      `?overview=full&geometries=geojson&steps=false`;

    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        throw new Error(`Foot router status ${res.status}`);
      }

      const json = await res.json();
      const firstRoute = Array.isArray(json?.routes) ? json.routes[0] : null;
      const lineCoords = firstRoute?.geometry?.coordinates;

      if (!Array.isArray(lineCoords) || lineCoords.length < 2) {
        throw new Error("Empty foot router geometry");
      }

      const latLngs = lineCoords
        .filter((pair) => Array.isArray(pair) && pair.length >= 2)
        .map((pair) => [Number(pair[1]), Number(pair[0])]);

      const distanceMeters = Math.round(
        Number(firstRoute.distance) || haversineMeters(start, end)
      );
      const durationSec = Math.round(
        Number(firstRoute.duration) || distanceMeters / 1.25
      );

      return {
        coords: latLngs,
        distanceMeters,
        durationSec,
        isFallback: false,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function computeFootRoute(from, to, timeoutMs = 6500) {
    const start = [Number(from[0]), Number(from[1])];
    const end = [Number(to[0]), Number(to[1])];
    const cacheKey = makeRouteCacheKey(start, end);

    const cached = readCachedRoute(cacheKey);
    if (cached) return cached;

    for (const baseUrl of FOOT_ROUTER_URLS) {
      try {
        const result = await requestFootEndpoint(baseUrl, start, end, timeoutMs);
        writeCachedRoute(cacheKey, result);
        return result;
      } catch (_) {
        // Переходим к следующему пешеходному роутеру
      }
    }

    const directMeters = Math.round(haversineMeters(start, end));
    return {
      coords: [start, end],
      distanceMeters: directMeters,
      durationSec: Math.round(directMeters / 1.25),
      isFallback: true,
    };
  }

  function formatWalkingSummary(routeInfo, dict) {
    const meters = Number(routeInfo?.distanceMeters) || 0;
    const sec = Number(routeInfo?.durationSec) || 0;

    const distStr =
      meters >= 1000
        ? `${(meters / 1000).toFixed(1)} ${dict.kmUnit}`
        : `${meters} ${dict.metersUnit}`;

    const mins = Math.max(1, Math.round(sec / 60));
    const base = `${dict.walkSummaryPrefix}: ${distStr} · ~${mins} ${dict.minUnit}`;
    return routeInfo?.isFallback ? `${base} (${dict.walkFallbackNote})` : base;
  }

  function transliterateRu(str) {
    return String(str || "")
      .toLowerCase()
      .split("")
      .map((ch) => (ch in TRANSLIT_MAP ? TRANSLIT_MAP[ch] : ch))
      .join("")
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }

  function transliterateHouseSuffix(house) {
    return String(house || "")
      .replace(/\s*корп\.?\s*/gi, "k")
      .replace(/\s*к\s*/gi, "k")
      .replace(/\s*стр\.?\s*/gi, "s")
      .replace(/\s+/g, "")
      .replace(/[а-яё]/gi, (ch) => (TRANSLIT_MAP[ch.toLowerCase()] || ch).toUpperCase());
  }

  function localizeStreetSegment(segment) {
    let s = String(segment || "").trim();
    if (!s) return "";

    if (/^\d+(?:\s*(?:\/|к|корп\.?|стр\.?)\s*\d+[а-яa-z]*)?$/i.test(s)) {
      return transliterateHouseSuffix(s);
    }

    let detectedType = "";
    for (const rule of STREET_TYPE_RULES) {
      if (rule.re.test(s)) {
        detectedType = rule.en;
        rule.re.lastIndex = 0;
        s = s.replace(rule.re, " ");
      }
      rule.re.lastIndex = 0;
    }

    s = s.replace(/\s+/g, " ").trim();

    const houseMatch = s.match(/^(.*?)\s+(\d+(?:\s*(?:\/|к|корп\.?|стр\.?)\s*\d+[а-яa-z]*)?)$/i);
    let streetPart = s;
    let housePart = "";
    if (houseMatch && houseMatch[1].trim()) {
      streetPart = houseMatch[1].trim();
      housePart = transliterateHouseSuffix(houseMatch[2]);
    }

    const lookupKey = streetPart.toLowerCase().replace(/ё/g, "е");
    const baseName = KNOWN_STREETS[lookupKey] || transliterateRu(streetPart);

    const formattedStreet =
      detectedType && !/\b(street|avenue|square|lane|passage|embankment|highway|boulevard)$/i.test(baseName)
        ? `${baseName} ${detectedType}`
        : baseName;

    return housePart ? `${formattedStreet}, ${housePart}` : formattedStreet;
  }

  function localizeAddress(text, lang, dict) {
    const raw = String(text ?? "").trim();
    if (!raw || lang === "ru") return raw;

    const segments = raw.split(",").map((x) => x.trim()).filter(Boolean);
    if (!segments.length) return raw;

    const firstLower = segments[0].toLowerCase().replace(/^г\.?\s*/, "");
    const hasMurmansk = firstLower === "мурманск";
    const rest = hasMurmansk ? segments.slice(1) : segments;

    const translatedRest = rest.map(localizeStreetSegment).filter(Boolean);
    return hasMurmansk ? [dict.city, ...translatedRest].join(", ") : translatedRest.join(", ");
  }

  function compactSchedule(raw, lang, dict) {
    const parts = raw.split(/\s*;\s*/).filter(Boolean);
    const parsed = [];

    for (const part of parts) {
      const m = part.match(/^(Пн|Вт|Ср|Чт|Пт|Сб|Вс)\s+(.+)$/);
      if (!m) return null;
      parsed.push({ day: m[1], idx: DAY_ORDER.indexOf(m[1]), time: m[2].trim() });
    }

    if (!parsed.length) return null;

    const groups = [];
    for (const entry of parsed) {
      const prev = groups[groups.length - 1];
      if (prev && prev.time === entry.time && entry.idx === prev.endIdx + 1) {
        prev.endDay = entry.day;
        prev.endIdx = entry.idx;
      } else {
        groups.push({
          startDay: entry.day,
          endDay: entry.day,
          endIdx: entry.idx,
          time: entry.time,
        });
      }
    }

    return groups
      .map((g) => {
        const d1 = DAYS_MAP[g.startDay]?.[lang] || g.startDay;
        const d2 = DAYS_MAP[g.endDay]?.[lang] || g.endDay;
        const dayLabel = g.startDay === g.endDay ? d1 : `${d1}–${d2}`;
        const timeLabel = /^круглосуточно$/i.test(g.time) ? dict.everyDay24 : g.time;
        return `${dayLabel} ${timeLabel}`;
      })
      .join("; ");
  }

  function localizeHours(text, lang, dict) {
    const raw = String(text ?? "").trim();
    if (!raw) return "";

    if (/^круглосуточно$/i.test(raw)) {
      return dict.everyDay24;
    }

    const compacted = compactSchedule(raw, lang, dict);
    if (compacted) return compacted;

    if (lang === "ru") return raw;
    return raw.replace(/\b(Пн|Вт|Ср|Чт|Пт|Сб|Вс)\b/g, (d) => DAYS_MAP[d]?.[lang] || d);
  }

  function localizeNotes(text, lang) {
    const raw = String(text ?? "").trim();
    if (!raw || lang === "ru") return raw;

    return raw
      .split(/\s*;\s*/)
      .filter(Boolean)
      .map((part) => RUBRIC_MAP[part.trim().toLowerCase()]?.[lang] || part.trim())
      .join("; ");
  }

  function is24Hours(item, hoursText) {
    if (item?.is24h === true) return true;
    const text = String(hoursText || "").toLowerCase();
    return (
      text.includes("24") ||
      text.includes("круглосуточ") ||
      (text.includes("00:00") && text.includes("24:00"))
    );
  }

  function getPoiVisualMeta(item, dict) {
    const cat = String(item.category || "").toLowerCase();
    const sub = String(item.subtype || item.subcategory || "").toLowerCase();
    const rawHours = item.opening_hours || item.hours || "";

    if (cat === "pharmacy" || cat === "pharmacy_point") {
      const h24 = sub.includes("24") || is24Hours(item, rawHours);
      return {
        categoryKey: "pharmacy",
        label: dict.catPharmacy,
        symbol: "✚",
        modifierClass: h24 ? "sp-poi-pharmacy-24h" : "sp-poi-pharmacy-day",
      };
    }

    if (cat === "toilet") {
      let modifierClass = "sp-poi-toilet-free";
      if (sub.includes("gas") || sub.includes("azs") || sub.includes("fuel")) {
        modifierClass = "sp-poi-toilet-gas_station";
      } else if (sub.includes("supermarket") || sub.includes("mall") || sub.includes("shop")) {
        modifierClass = "sp-poi-toilet-supermarket";
      }
      return {
        categoryKey: "toilet",
        label: dict.catToilet,
        symbol: "WC",
        modifierClass,
      };
    }

    return {
      categoryKey: cat || "other",
      label: dict.catCafe,
      symbol: "☕",
      modifierClass: "sp-poi-cafe",
    };
  }

  function buildPoiPopupHtml(item, lat, lon, lang, dict, routeSummary = "") {
    const meta = getPoiVisualMeta(item, dict);
    const title = escapeHtml(resolvePoiTitle(item, lang, meta.label));
    const badge = item.needs_check
      ? `<div class="sp-popup-badge">${escapeHtml(dict.needsCheck)}</div>`
      : "";

    const rawHours = item.opening_hours || item.hours || "";
    const rawNotes = item.notes || item.note || "";

    const addressText = localizeAddress(item.address, lang, dict);
    const hoursText = localizeHours(rawHours, lang, dict);
    const notesText = localizeNotes(rawNotes, lang);

    const rows = [
      addressText ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.address)}:</strong> ${escapeHtml(addressText)}</div>` : "",
      hoursText ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.hours)}:</strong> ${escapeHtml(hoursText)}</div>` : "",
      item.access ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.access)}:</strong> ${escapeHtml(item.access)}</div>` : "",
      item.phone ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.phone)}:</strong> ${escapeHtml(item.phone)}</div>` : "",
      notesText ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.notes)}:</strong> ${escapeHtml(notesText)}</div>` : "",
      routeSummary
        ? `<div class="sp-popup-meta" data-hm-route-summary><strong>${escapeHtml(routeSummary)}</strong></div>`
        : `<div class="sp-popup-meta" data-hm-route-summary style="display:none;"></div>`,
    ].join("");

    return `
      <div class="sp-popup">
        ${badge}
        <div class="sp-popup-meta">${escapeHtml(meta.label)}</div>
        <div class="sp-popup-title">${title}</div>
        ${rows}
        <button type="button" class="sp-popup-link" data-hm-route-lat="${escapeHtml(lat)}" data-hm-route-lon="${escapeHtml(lon)}">${escapeHtml(dict.routeTo)}</button>
      </div>
    `;
  }

  function createPoiDivIcon(item, dict) {
    const meta = getPoiVisualMeta(item, dict);
    return L.divIcon({
      className: "",
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14],
      html: `<div class="sp-poi-marker ${escapeHtml(meta.modifierClass)}" aria-hidden="true">${escapeHtml(meta.symbol)}</div>`,
    });
  }

  async function safeFetchJson(url) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  function initHomeOverviewMap() {
    const section = document.getElementById("home-overview-map-section");
    const mapContainer = document.getElementById("home-overview-map");
    if (!section || !mapContainer || typeof L === "undefined") return;

    const card = section.querySelector(".home-map-card");
    const toggleBtn = section.querySelector("[data-hm-toggle]");
    const filterButtons = Array.from(section.querySelectorAll("[data-hm-filter]"));

    let currentLang = resolveLang();
    let currentTileMode = null;
    let currentTileLayer = null;
    let lastWalkTarget = null;
    let lastWalkRouteInfo = null;

    const activeFilters = {
      routes: true,
      pharmacy: true,
      toilet: true,
      cafe: true,
    };

    const map = L.map(mapContainer, {
      center: MURMANSK_CENTER,
      zoom: MURMANSK_ZOOM,
      minZoom: 12,
      maxZoom: 15,
      maxBounds: MURMANSK_BOUNDS,
      maxBoundsViscosity: 1.0,
      zoomControl: true,
    });
    window.map = map;

    function applyBaseTileLayer() {
      const nextMode = getTileModeForLang(currentLang);
      if (currentTileLayer && currentTileMode === nextMode) return;

      if (currentTileLayer) {
        map.removeLayer(currentTileLayer);
        currentTileLayer = null;
      }

      const cfg = TILE_CONFIG[nextMode] || TILE_CONFIG.en;
      currentTileLayer = L.tileLayer(cfg.url, cfg.options).addTo(map);
      if (typeof currentTileLayer.bringToBack === "function") {
        currentTileLayer.bringToBack();
      }
      currentTileMode = nextMode;
    }

    const layers = {
      routes: L.layerGroup().addTo(map),
      pharmacy: L.layerGroup().addTo(map),
      toilet: L.layerGroup().addTo(map),
      cafe: L.layerGroup().addTo(map),
      walkRoute: L.layerGroup().addTo(map),
    };

    function clearWalkingRoute() {
      layers.walkRoute.clearLayers();
      lastWalkTarget = null;
      lastWalkRouteInfo = null;
    }

    async function drawWalkingRouteTo(targetLatLng, opts = {}) {
      if (!isValidLatLng(targetLatLng)) return null;
      const target = [Number(targetLatLng[0]), Number(targetLatLng[1])];

      let origin = opts.origin;
      if (!isValidLatLng(origin)) {
        try {
          origin = await getUserLocation(opts.geoTimeoutMs || 6500);
        } catch (_) {
          origin = MURMANSK_CENTER;
        }
      }
      origin = [Number(origin[0]), Number(origin[1])];

      const routeInfo = await computeFootRoute(origin, target, opts.routeTimeoutMs || 6500);
      lastWalkTarget = target;
      lastWalkRouteInfo = routeInfo;

      layers.walkRoute.clearLayers();

      const polyline = L.polyline(routeInfo.coords, {
        color: "#0284c7",
        weight: 5,
        opacity: 0.95,
        dashArray: routeInfo.isFallback ? "8, 8" : null,
      }).addTo(layers.walkRoute);

      L.circleMarker(origin, {
        radius: 6,
        color: "#ffffff",
        weight: 2,
        fillColor: "#0284c7",
        fillOpacity: 1,
      }).addTo(layers.walkRoute);

      L.circleMarker(target, {
        radius: 7,
        color: "#ffffff",
        weight: 2,
        fillColor: "#10b981",
        fillOpacity: 1,
      }).addTo(layers.walkRoute);

      if (opts.fitBounds !== false && routeInfo.coords.length >= 2) {
        map.fitBounds(polyline.getBounds(), { padding: [36, 36], maxZoom: 15 });
      }

      return Object.assign({ origin, target }, routeInfo);
    }

    function addRouteGeometry(geoJsonOrLatLngs, options = {}) {
      if (!geoJsonOrLatLngs) return;
      const style = Object.assign(
        {
          color: options.paid ? "#f59e0b" : "#10b981",
          weight: 4,
          opacity: 0.9,
        },
        options.style || {}
      );
      if (Array.isArray(geoJsonOrLatLngs) && geoJsonOrLatLngs.length > 0) {
        L.polyline(geoJsonOrLatLngs, style).addTo(layers.routes);
      } else if (typeof geoJsonOrLatLngs === "object") {
        L.geoJSON(geoJsonOrLatLngs, { style }).addTo(layers.routes);
      }
    }

    function extractRouteCoords(walkData) {
      if (!walkData || typeof walkData !== "object") return null;
      if (walkData.routeGeoJson) return walkData.routeGeoJson;
      if (Array.isArray(walkData.route) && walkData.route.length > 1) return walkData.route;
      if (Array.isArray(walkData.points) && walkData.points.length > 1) {
        const pts = walkData.points
          .map((p) => (Array.isArray(p) ? p : [p?.lat, p?.lon ?? p?.lng]))
          .filter(isValidLatLng);
        if (pts.length > 1) return pts;
      }
      return null;
    }

    async function loadCatalogRoutes() {
      const catalog = await safeFetchJson(CATALOG_URL);
      const walks = Array.isArray(catalog?.walks) ? catalog.walks : [];

      for (const entry of walks) {
        if (!entry || entry.status === "coming_soon" || !entry.dataPath) {
          continue;
        }
        const walkData = await safeFetchJson(entry.dataPath);
        if (!walkData) continue;

        const isPaid =
          entry.accessType === "paid" ||
          walkData.accessType === "paid" ||
          Boolean(entry.isPaid) ||
          Boolean(walkData.isPaid);

        if (walkData.routeUrl) {
          const geo = await safeFetchJson(walkData.routeUrl);
          if (geo) addRouteGeometry(geo, { paid: isPaid });
        }

        const inlineGeom = extractRouteCoords(walkData);
        if (inlineGeom) {
          addRouteGeometry(inlineGeom, { paid: isPaid });
        }
      }
    }

    function renderPoiMarkers() {
      const dict = I18N[currentLang] || I18N.ru;
      const items = Array.isArray(window.SEVERNY_PULS_POI?.items)
        ? window.SEVERNY_PULS_POI.items
        : [];

      layers.pharmacy.clearLayers();
      layers.toilet.clearLayers();
      layers.cafe.clearLayers();

      for (const item of items) {
        if (!item) continue;
        const [lat, lon] = extractCoords(item);
        if (!isValidLatLng([lat, lon])) continue;

        const meta = getPoiVisualMeta(item, dict);
        const targetLayer = layers[meta.categoryKey];
        if (!targetLayer) continue;

        const marker = L.marker([lat, lon], {
          icon: createPoiDivIcon(item, dict),
        });

        const existingSummary =
          lastWalkTarget &&
          haversineMeters(lastWalkTarget, [lat, lon]) < 2 &&
          lastWalkRouteInfo
            ? formatWalkingSummary(lastWalkRouteInfo, dict)
            : "";

        marker.bindPopup(() =>
          buildPoiPopupHtml(item, lat, lon, currentLang, dict, existingSummary)
        );
        marker.addTo(targetLayer);
      }
    }

    function applyFilters() {
      const layerKeys = ["routes", "pharmacy", "toilet", "cafe"];
      for (const key of layerKeys) {
        const grp = layers[key];
        if (!grp) continue;
        if (activeFilters[key]) {
          if (!map.hasLayer(grp)) map.addLayer(grp);
        } else if (map.hasLayer(grp)) {
          map.removeLayer(grp);
        }
      }
    }

    function applyLocalization() {
      applyBaseTileLayer();

      const dict = I18N[currentLang] || I18N.ru;
      const titleEl = section.querySelector("[data-hm-title]");
      if (titleEl) titleEl.textContent = dict.title;

      const legendFreeEl = section.querySelector("[data-hm-legend-free]");
      if (legendFreeEl) legendFreeEl.textContent = dict.legendFree;

      const legendPaidEl = section.querySelector("[data-hm-legend-paid]");
      if (legendPaidEl) legendPaidEl.textContent = dict.legendPaid;

      for (const btn of filterButtons) {
        const key = btn.getAttribute("data-hm-filter");
        const labelEl = btn.querySelector("[data-hm-filter-label]") || btn;
        if (key && dict[key]) {
          labelEl.textContent = dict[key];
        }
      }

      if (toggleBtn) {
        const collapsed = Boolean(card?.classList.contains("is-collapsed"));
        toggleBtn.textContent = collapsed ? dict.expand : dict.collapse;
      }

      renderPoiMarkers();

      if (lastWalkRouteInfo) {
        const popupEl = mapContainer.querySelector(".leaflet-popup-content");
        const summaryEl = popupEl?.querySelector("[data-hm-route-summary]");
        if (summaryEl) {
          summaryEl.style.display = "";
          summaryEl.innerHTML = `<strong>${escapeHtml(
            formatWalkingSummary(lastWalkRouteInfo, dict)
          )}</strong>`;
        }
      }
    }

    function applyLanguage(nextLang) {
      currentLang = resolveLang(nextLang);
      applyLocalization();
    }

    filterButtons.forEach((btn) => {
      const key = btn.getAttribute("data-hm-filter");
      if (!key || !(key in activeFilters)) return;
      btn.setAttribute("aria-pressed", String(activeFilters[key]));
      btn.classList.toggle("is-active", activeFilters[key]);

      btn.addEventListener("click", () => {
        activeFilters[key] = !activeFilters[key];
        btn.setAttribute("aria-pressed", String(activeFilters[key]));
        btn.classList.toggle("is-active", activeFilters[key]);
        applyFilters();
      });
    });

    if (toggleBtn && card) {
      toggleBtn.addEventListener("click", () => {
        const nextCollapsed = !card.classList.contains("is-collapsed");
        card.classList.toggle("is-collapsed", nextCollapsed);
        const dict = I18N[currentLang] || I18N.ru;
        toggleBtn.textContent = nextCollapsed ? dict.expand : dict.collapse;
        if (!nextCollapsed) {
          setTimeout(() => map.invalidateSize(), 120);
        }
      });
    }

    mapContainer.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-hm-route-lat][data-hm-route-lon]");
      if (!btn) return;

      const lat = Number(btn.getAttribute("data-hm-route-lat"));
      const lon = Number(btn.getAttribute("data-hm-route-lon"));
      if (!isValidLatLng([lat, lon])) return;

      const dict = I18N[currentLang] || I18N.ru;
      const popupContent = btn.closest(".leaflet-popup-content");
      const summaryEl = popupContent?.querySelector("[data-hm-route-summary]");

      btn.disabled = true;
      const prevLabel = btn.textContent;
      btn.textContent = dict.buildingRoute;
      if (summaryEl) {
        summaryEl.style.display = "";
        summaryEl.textContent = dict.buildingRoute;
      }

      try {
        const res = await drawWalkingRouteTo([lat, lon]);
        if (res && summaryEl) {
          summaryEl.innerHTML = `<strong>${escapeHtml(
            formatWalkingSummary(res, dict)
          )}</strong>`;
        }
      } finally {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    });

    window.addEventListener("sp:langchange", (ev) => {
      applyLanguage(ev?.detail?.lang);
    });

    window.addEventListener("storage", (ev) => {
      if (!ev.key || LANG_STORAGE_KEYS.includes(ev.key)) {
        applyLanguage(ev.newValue);
      }
    });

    const langSelect = document.querySelector("[data-lang-select], #lang-select");
    if (langSelect) {
      langSelect.addEventListener("change", () => {
        applyLanguage(langSelect.value);
      });
    }

    const mapApi = {
      map,
      drawWalkingRouteTo,
      clearWalkingRoute,
      setLang: applyLanguage,
      setLanguage: applyLanguage,
    };

    window.SevernyPulsHomeMap = Object.assign({}, window.SevernyPulsHomeMap, mapApi);
    window.HomeOverviewMap = Object.assign({}, window.HomeOverviewMap, mapApi);

    applyBaseTileLayer();
    applyFilters();
    applyLocalization();
    loadCatalogRoutes();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHomeOverviewMap);
  } else {
    initHomeOverviewMap();
  }
})();