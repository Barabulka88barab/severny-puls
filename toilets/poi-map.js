// poi-map.js — слой POI (туалеты, аптеки и аптечные пункты) для «Северного пульса»
(function () {
  const MURMANSK_CENTER = [68.9707, 33.0749];
  const MURMANSK_ZOOM = 13;

  const UI_LABELS = {
    ru: {
      toilet: "Туалет",
      pharmacy: "Аптека",
      pharmacy_point: "Аптечный пункт",
      address: "Адрес",
      hours: "Часы работы",
      note: "Примечание",
      everyDay24: "Круглосуточно",
      city: "Мурманск",
    },
    en: {
      toilet: "Restroom",
      pharmacy: "Pharmacy",
      pharmacy_point: "Pharmacy Point",
      address: "Address",
      hours: "Hours",
      note: "Note",
      everyDay24: "Open 24 hours",
      city: "Murmansk",
    },
    "zh-CN": {
      toilet: "卫生间",
      pharmacy: "药店",
      pharmacy_point: "药房点",
      address: "地址",
      hours: "营业时间",
      note: "备注",
      everyDay24: "24小时营业",
      city: "摩尔曼斯克",
    },
    hi: {
      toilet: "शौचालय",
      pharmacy: "फार्मेसी",
      pharmacy_point: "फार्मेसी पॉइंट",
      address: "पता",
      hours: "समय",
      note: "नोट",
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

  const CATEGORY_COLORS = {
    toilet: "#2563eb",
    pharmacy: "#16a34a",
    pharmacy_point: "#0d9488",
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function resolveLang(explicitLang) {
    const candidate =
      explicitLang ||
      localStorage.getItem("lang") ||
      localStorage.getItem("language") ||
      document.documentElement.lang ||
      "ru";

    if (UI_LABELS[candidate]) return candidate;
    const short = String(candidate).toLowerCase();
    if (short.startsWith("zh")) return "zh-CN";
    if (short.startsWith("hi")) return "hi";
    if (short.startsWith("en")) return "en";
    return "ru";
  }

  function compactSchedule(raw, lang) {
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
        const timeLabel = /^круглосуточно$/i.test(g.time)
          ? UI_LABELS[lang].everyDay24
          : g.time;
        return `${dayLabel} ${timeLabel}`;
      })
      .join("; ");
  }

  function localizeHours(text, lang) {
    const raw = String(text ?? "").trim();
    if (!raw) return "";

    if (/^круглосуточно$/i.test(raw)) {
      return UI_LABELS[lang].everyDay24;
    }

    const compacted = compactSchedule(raw, lang);
    if (compacted) return compacted;

    if (lang === "ru") return raw;
    return raw.replace(/\b(Пн|Вт|Ср|Чт|Пт|Сб|Вс)\b/g, (d) => DAYS_MAP[d]?.[lang] || d);
  }

  function localizeNote(text, lang) {
    const raw = String(text ?? "").trim();
    if (!raw || lang === "ru") return raw;

    return raw
      .split(/\s*;\s*/)
      .filter(Boolean)
      .map((part) => RUBRIC_MAP[part.trim().toLowerCase()]?.[lang] || part.trim())
      .join("; ");
  }

  function localizeAddress(text, lang) {
    const raw = String(text ?? "").trim();
    if (!raw || lang === "ru") return raw;
    return raw.replace(/^Мурманск(?=,|\s|$)/, UI_LABELS[lang].city);
  }

  function pickBaseRu(item, baseKey, i18nKey) {
    const dict = item[i18nKey];
    if (dict && typeof dict === "object" && dict.ru) return dict.ru;
    return item[baseKey] || "";
  }

  function buildPopupHtml(item, lang) {
    const labels = UI_LABELS[lang] || UI_LABELS.ru;
    const catLabel = labels[item.category] || item.category || "";

    const title = pickBaseRu(item, "name", "title") || catLabel;
    const address = localizeAddress(pickBaseRu(item, "address", "addresses"), lang);
    const hours = localizeHours(pickBaseRu(item, "opening_hours", "hours"), lang);
    const note = localizeNote(pickBaseRu(item, "notes", "note"), lang);

    return `
      <div style="min-width:220px;max-width:310px;line-height:1.45;font-size:13px;">
        <div style="font-size:11px;font-weight:600;opacity:0.7;margin-bottom:2px;">${escapeHtml(catLabel)}</div>
        <div style="font-weight:700;font-size:14px;margin-bottom:6px;">${escapeHtml(title)}</div>
        ${address ? `<div><strong>${escapeHtml(labels.address)}:</strong> ${escapeHtml(address)}</div>` : ""}
        ${hours ? `<div><strong>${escapeHtml(labels.hours)}:</strong> ${escapeHtml(hours)}</div>` : ""}
        ${note ? `<div style="margin-top:4px;"><strong>${escapeHtml(labels.note)}:</strong> ${escapeHtml(note)}</div>` : ""}
      </div>
    `;
  }

  function initSevernyPulsPoiLayer(options = {}) {
    if (typeof L === "undefined") {
      console.warn("[SevernyPulsPoi] Leaflet (L) не найден.");
      return null;
    }

    const map =
      options.map ||
      window.map ||
      L.map(options.containerId || "map").setView(MURMANSK_CENTER, MURMANSK_ZOOM);

    if (!options.map && !window.map) {
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
    }

    const layerGroup = L.layerGroup().addTo(map);
    const rawItems = Array.isArray(window.SEVERNY_PULS_POI?.items)
      ? window.SEVERNY_PULS_POI.items
      : [];

    const state = {
      category: options.initialCategory || "all",
      lang: resolveLang(options.lang),
    };

    function render() {
      let openItemId = null;
      layerGroup.eachLayer((layer) => {
        if (layer.isPopupOpen && layer.isPopupOpen() && layer._poiItem) {
          openItemId = layer._poiItem.id;
        }
      });

      layerGroup.clearLayers();

      const filtered = rawItems.filter((item) => {
        if (!Array.isArray(item.coords) || item.coords.length !== 2) return false;
        const lat = Number(item.coords[0]);
        const lon = Number(item.coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
        if (state.category !== "all" && item.category !== state.category) return false;
        return true;
      });

      for (const item of filtered) {
        const [lat, lon] = item.coords;
        const color = CATEGORY_COLORS[item.category] || "#475569";
        const marker = L.circleMarker([lat, lon], {
          radius: item.category === "pharmacy_point" ? 6.5 : 7.5,
          fillColor: color,
          color: "#ffffff",
          weight: 2,
          opacity: 1,
          fillOpacity: 0.9,
        });

        marker._poiItem = item;
        marker.bindPopup(() => buildPopupHtml(item, state.lang));
        marker.on("click", () => {
          if (typeof options.onSelect === "function") {
            options.onSelect(item, marker);
          }
        });

        marker.addTo(layerGroup);
        if (openItemId && item.id === openItemId) {
          marker.openPopup();
        }
      }

      if (typeof options.onRender === "function") {
        options.onRender(filtered);
      }

      return filtered;
    }

    render();

    // Автоматически реагируем, если в приложении меняется атрибут lang у <html>
    const htmlObserver = new MutationObserver(() => {
      const nextLang = resolveLang(document.documentElement.lang);
      if (nextLang !== state.lang) {
        state.lang = nextLang;
        render();
      }
    });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang"],
    });

    const api = {
      map,
      layerGroup,
      items: rawItems,
      setFilter(next = {}) {
        Object.assign(state, next);
        if (next.lang) state.lang = resolveLang(next.lang);
        return render();
      },
      setLang(lang) {
        state.lang = resolveLang(lang);
        return render();
      },
      refresh: render,
    };

    window.SevernyPulsPoiMap = api;
    return api;
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (document.getElementById("map") && !window.SevernyPulsPoiMap) {
      initSevernyPulsPoiLayer();
    }
  });

  window.initSevernyPulsPoiLayer = initSevernyPulsPoiLayer;
})();