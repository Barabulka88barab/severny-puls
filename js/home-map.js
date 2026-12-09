// js/home-map.js — карта главного экрана «Северного пульса» с маршрутами и POI (аптеки, туалеты, кафе)
(function () {
  const MURMANSK_CENTER = [68.9707, 33.0749];
  const MURMANSK_ZOOM = 13;
  const CATALOG_URL = "data/catalog/walks.json";

  const TILE_CONFIG = {
    ru: {
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      options: {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      },
    },
    en: {
      url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager_labels_under/{z}/{x}/{y}{r}.png",
      options: {
        subdomains: "abcd",
        maxZoom: 20,
        attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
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
      routeTo: "Построить маршрут →",
      everyDay24: "Круглосуточно",
      city: "Мурманск",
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
      routeTo: "Directions →",
      everyDay24: "Open 24 hours",
      city: "Murmansk",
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
      routeTo: "导航前往 →",
      everyDay24: "24小时营业",
      city: "摩尔曼斯克",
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
      routeTo: "मार्ग देखें →",
      everyDay24: "24 घंटे खुला",
      city: "मुरमंस्क",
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

  function resolveLang(lang) {
    const candidate =
      lang ||
      localStorage.getItem("sp_lang") ||
      localStorage.getItem("lang") ||
      document.documentElement.lang ||
      "ru";
    if (I18N[candidate]) return candidate;
    const lower = String(candidate).toLowerCase();
    if (lower.startsWith("zh")) return "zh-CN";
    if (lower.startsWith("hi")) return "hi";
    if (lower.startsWith("en")) return "en";
    return "ru";
  }

  function resolveTileMode(lang) {
    return lang === "ru" ? "ru" : "en";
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

  function is24Hours(hours) {
    const text = String(hours || "").toLowerCase();
    return (
      text.includes("24") ||
      text.includes("круглосуточ") ||
      (text.includes("00:00") && text.includes("24:00"))
    );
  }

  function getPoiVisualMeta(item, dict) {
    const cat = String(item.category || "").toLowerCase();
    const sub = String(item.subcategory || item.subtype || "").toLowerCase();

    if (cat === "pharmacy" || cat === "pharmacy_point") {
      const h24 = sub.includes("24") || is24Hours(item.opening_hours);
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

  function buildPoiPopupHtml(item, lat, lon, lang, dict) {
    const meta = getPoiVisualMeta(item, dict);
    const title = escapeHtml(item.name || meta.label);
    const badge = item.needs_check
      ? `<div class="sp-popup-badge">${escapeHtml(dict.needsCheck)}</div>`
      : "";

    const addressText = localizeAddress(item.address, lang, dict);
    const hoursText = localizeHours(item.opening_hours, lang, dict);
    const notesText = localizeNotes(item.notes, lang);

    const rows = [
      addressText ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.address)}:</strong> ${escapeHtml(addressText)}</div>` : "",
      hoursText ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.hours)}:</strong> ${escapeHtml(hoursText)}</div>` : "",
      item.access ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.access)}:</strong> ${escapeHtml(item.access)}</div>` : "",
      item.phone ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.phone)}:</strong> ${escapeHtml(item.phone)}</div>` : "",
      notesText ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.notes)}:</strong> ${escapeHtml(notesText)}</div>` : "",
    ].join("");

    const osmUrl = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lon)}#map=17/${encodeURIComponent(lat)}/${encodeURIComponent(lon)}`;

    return `
      <div class="sp-popup">
        ${badge}
        <div class="sp-popup-meta">${escapeHtml(meta.label)}</div>
        <div class="sp-popup-title">${title}</div>
        ${rows}
        <a class="sp-popup-link" href="${osmUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(dict.routeTo)}</a>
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
    let activeTileMode = null;
    let currentTileLayer = null;

    const activeFilters = {
      routes: true,
      pharmacy: true,
      toilet: true,
      cafe: true,
    };

    const map = L.map(mapContainer, {
      center: MURMANSK_CENTER,
      zoom: MURMANSK_ZOOM,
      zoomControl: true,
    });
    window.map = map;

    function applyBaseTileLayer(lang) {
      const nextMode = resolveTileMode(lang);
      if (nextMode === activeTileMode && currentTileLayer) return;

      const cfg = TILE_CONFIG[nextMode] || TILE_CONFIG.en;
      const nextLayer = L.tileLayer(cfg.url, cfg.options).addTo(map);
      if (currentTileLayer) {
        map.removeLayer(currentTileLayer);
      }
      currentTileLayer = nextLayer;
      activeTileMode = nextMode;
    }

    const layers = {
      routes: L.layerGroup().addTo(map),
      pharmacy: L.layerGroup().addTo(map),
      toilet: L.layerGroup().addTo(map),
      cafe: L.layerGroup().addTo(map),
    };

    const rawPoiItems = Array.isArray(window.SEVERNY_PULS_POI?.items)
      ? window.SEVERNY_PULS_POI.items
      : [];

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

    async function loadCatalogRoutes() {
      const catalog = await safeFetchJson(CATALOG_URL);
      const walks = Array.isArray(catalog?.walks) ? catalog.walks : [];

      for (const entry of walks) {
        if (!entry || entry.status === "coming_soon" || !entry.dataPath) {
          continue;
        }
        const walkData = await safeFetchJson(entry.dataPath);
        if (!walkData) continue;

        const isPaid = entry.accessType === "paid" || walkData.accessType === "paid";
        const legs = Array.isArray(walkData.legs) ? walkData.legs : [];

        for (const leg of legs) {
          if (!leg?.geometryRef) continue;
          const geom = await safeFetchJson(leg.geometryRef);
          if (geom) {
            addRouteGeometry(geom, { paid: isPaid });
          }
        }
      }
    }

    function renderPoiLayer(categoryKey) {
      const group = layers[categoryKey];
      if (!group) return;

      let openPoiId = null;
      group.eachLayer((layer) => {
        if (layer.isPopupOpen && layer.isPopupOpen() && layer._poiItem) {
          openPoiId = layer._poiItem.id;
        }
      });

      group.clearLayers();
      if (!activeFilters[categoryKey]) return;

      const dict = I18N[currentLang] || I18N.ru;

      for (const item of rawPoiItems) {
        if (!Array.isArray(item.coords) || item.coords.length !== 2) continue;
        const lat = Number(item.coords[0]);
        const lon = Number(item.coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

        const meta = getPoiVisualMeta(item, dict);
        if (meta.categoryKey !== categoryKey) continue;

        const marker = L.marker([lat, lon], {
          icon: createPoiDivIcon(item, dict),
        });
        marker._poiItem = item;
        marker.bindPopup(buildPoiPopupHtml(item, lat, lon, currentLang, dict), {
          maxWidth: 300,
        });
        marker.addTo(group);

        if (openPoiId && item.id === openPoiId) {
          marker.openPopup();
        }
      }
    }

    function applyLocaleTexts() {
      const dict = I18N[currentLang] || I18N.ru;
      const isCollapsed = card?.classList.contains("is-collapsed");

      const titleEl = section.querySelector("[data-hm-title]");
      const legendFreeEl = section.querySelector("[data-hm-legend-free]");
      const legendPaidEl = section.querySelector("[data-hm-legend-paid]");

      if (titleEl) titleEl.textContent = dict.title;
      if (legendFreeEl) legendFreeEl.textContent = dict.legendFree;
      if (legendPaidEl) legendPaidEl.textContent = dict.legendPaid;
      if (toggleBtn) toggleBtn.textContent = isCollapsed ? dict.expand : dict.collapse;

      for (const btn of filterButtons) {
        const key = btn.getAttribute("data-hm-filter");
        if (key && dict[key]) {
          btn.textContent = dict[key];
        }
      }
    }

    function renderAll() {
      applyBaseTileLayer(currentLang);
      renderPoiLayer("pharmacy");
      renderPoiLayer("toilet");
      renderPoiLayer("cafe");
      applyLocaleTexts();
    }

    filterButtons.forEach((btn) => {
      const key = btn.getAttribute("data-hm-filter");
      if (!key) return;

      btn.addEventListener("click", () => {
        activeFilters[key] = !activeFilters[key];
        btn.classList.toggle("is-active", activeFilters[key]);

        if (key === "routes") {
          if (activeFilters.routes) {
            layers.routes.addTo(map);
          } else {
            map.removeLayer(layers.routes);
          }
        } else {
          renderPoiLayer(key);
        }
      });
    });

    if (toggleBtn && card) {
      toggleBtn.addEventListener("click", () => {
        card.classList.toggle("is-collapsed");
        const collapsed = card.classList.contains("is-collapsed");
        const dict = I18N[currentLang] || I18N.ru;
        toggleBtn.textContent = collapsed ? dict.expand : dict.collapse;
        if (!collapsed) {
          setTimeout(() => map.invalidateSize(), 150);
        }
      });
    }

    const htmlObserver = new MutationObserver(() => {
      const nextLang = resolveLang(document.documentElement.lang);
      if (nextLang !== currentLang) {
        currentLang = nextLang;
        renderAll();
      }
    });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang"],
    });

    renderAll();
    loadCatalogRoutes();

    window.HomeOverviewMap = {
      map,
      layers,
      setRoutesData(geoJsonOrLatLngs, options = {}) {
        layers.routes.clearLayers();
        addRouteGeometry(geoJsonOrLatLngs, options);
      },
      setLanguage(nextLang) {
        currentLang = resolveLang(nextLang);
        renderAll();
      },
      refresh: renderAll,
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHomeOverviewMap);
  } else {
    initHomeOverviewMap();
  }
})();