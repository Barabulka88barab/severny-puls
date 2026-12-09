(function () {
  "use strict";

  const UI_LABELS = {
    ru: {
      title: "Карта города и маршрутов",
      collapse: "Свернуть",
      expand: "Развернуть",
      filterRoutes: "Маршруты",
      filterPharmacy: "Аптеки",
      filterToilet: "Туалеты",
      filterCafe: "Кафе",
      legendFree: "Бесплатный маршрут",
      legendPaid: "Платный маршрут",
      openWalk: "Открыть маршрут",
      comingSoon: "Скоро",
      sponsored: "Партнёр",
      inProgress: "Материал в разработке"
    },
    en: {
      title: "City & Routes Map",
      collapse: "Collapse",
      expand: "Expand",
      filterRoutes: "Routes",
      filterPharmacy: "Pharmacies",
      filterToilet: "Restrooms",
      filterCafe: "Cafes",
      legendFree: "Free route",
      legendPaid: "Paid route",
      openWalk: "Open route",
      comingSoon: "Coming soon",
      sponsored: "Partner",
      inProgress: "Content in progress"
    },
    "zh-CN": {
      title: "城市与路线地图",
      collapse: "收起",
      expand: "展开",
      filterRoutes: "步行路线",
      filterPharmacy: "药店",
      filterToilet: "卫生间",
      filterCafe: "咖啡馆/餐厅",
      legendFree: "免费路线",
      legendPaid: "付费路线",
      openWalk: "打开路线",
      comingSoon: "即将推出",
      sponsored: "合作伙伴",
      inProgress: "内容制作中"
    },
    hi: {
      title: "शहर और मार्ग मानचित्र",
      collapse: "छोटा करें",
      expand: "खोलें",
      filterRoutes: "मार्ग",
      filterPharmacy: "फार्मेसी",
      filterToilet: "शौचालय",
      filterCafe: "कैफ़े",
      legendFree: "निःशुल्क मार्ग",
      legendPaid: "सशुल्क मार्ग",
      openWalk: "मार्ग खोलें",
      comingSoon: "जल्द आ रहा है",
      sponsored: "पार्टनर",
      inProgress: "सामग्री निर्माणाधीन है"
    }
  };

  const state = {
    map: null,
    lang: "ru",
    layers: {
      routes: null,
      pharmacy: null,
      toilet: null,
      cafe: null
    },
    active: {
      routes: true,
      pharmacy: true,
      toilet: true,
      cafe: true
    },
    catalogData: [],
    poiData: []
  };

  function getLang() {
    const saved =
      localStorage.getItem("sp_lang") ||
      localStorage.getItem("lang") ||
      document.documentElement.lang ||
      "ru";
    return UI_LABELS[saved] ? saved : "ru";
  }

  function t(key) {
    const dict = UI_LABELS[state.lang] || UI_LABELS.ru;
    return dict[key] || UI_LABELS.ru[key] || key;
  }

  // Без автоматической подстановки русского при отсутствии перевода
  function pickLocalized(field) {
    if (!field) return t("inProgress");
    if (typeof field === "string") return field;
    const val = field[state.lang];
    return val && String(val).trim() ? String(val).trim() : t("inProgress");
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getPoiVisual(item) {
    if (item.category === "pharmacy") {
      return item.subtype === "24h"
        ? { icon: "24", cls: "sp-poi-pharmacy-24h" }
        : { icon: "✚", cls: "sp-poi-pharmacy-day" };
    }
    if (item.category === "toilet") {
      if (item.subtype === "gas_station") return { icon: "⛽", cls: "sp-poi-toilet-gas_station" };
      if (item.subtype === "supermarket") return { icon: "🛒", cls: "sp-poi-toilet-supermarket" };
      return { icon: "WC", cls: "sp-poi-toilet-free" };
    }
    return { icon: "☕", cls: "sp-poi-cafe" };
  }

  function buildPoiPopup(item) {
    const badge = item.isSponsored
      ? `<div class="sp-popup-badge">${escapeHtml(t("sponsored"))}</div>`
      : "";
    const title = escapeHtml(pickLocalized(item.title));
    const address = escapeHtml(pickLocalized(item.address));
    const hours = escapeHtml(pickLocalized(item.hours));
    const note = escapeHtml(pickLocalized(item.note));

    return `
      <div class="sp-popup">
        ${badge}
        <div class="sp-popup-title">${title}</div>
        <div class="sp-popup-meta">📍 ${address}</div>
        <div class="sp-popup-meta">🕒 ${hours}</div>
        <div class="sp-popup-meta">${note}</div>
      </div>
    `;
  }

  function renderPoiMarkers() {
    state.layers.pharmacy.clearLayers();
    state.layers.toilet.clearLayers();
    state.layers.cafe.clearLayers();

    state.poiData.forEach((item) => {
      if (!Array.isArray(item.coords) || item.coords.length < 2) return;
      const targetLayer = state.layers[item.category];
      if (!targetLayer) return;

      const vis = getPoiVisual(item);
      const markerIcon = L.divIcon({
        className: "",
        html: `<div class="sp-poi-marker ${vis.cls}">${vis.icon}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -15]
      });

      L.marker(item.coords, { icon: markerIcon })
        .bindPopup(buildPoiPopup(item))
        .addTo(targetLayer);
    });
  }

  async function loadWalkGeoJsonPaths(walkEntry) {
    const slug = walkEntry.slug || walkEntry.id;
    const walkUrl = walkEntry.walkFile || `data/walks/${slug}/walk.json`;

    try {
      const walkRes = await fetch(walkUrl);
      if (!walkRes.ok) return [];
      const walkJson = await walkRes.json();
      const segments = Array.isArray(walkJson.segments) ? walkJson.segments : [];
      const paths = [];

      for (const seg of segments) {
        if (seg && seg.geometryFile) {
          paths.push(seg.geometryFile);
        }
      }
      if (paths.length === 0 && walkJson.geometryFile) {
        paths.push(walkJson.geometryFile);
      }
      return paths;
    } catch (_) {
      return [];
    }
  }

  async function renderRoutes() {
    state.layers.routes.clearLayers();
    const bounds = [];

    for (const walk of state.catalogData) {
      const isFree =
        walk.isFree === true ||
        Number(walk.price || 0) === 0 ||
        walk.access === "free";
      const isComingSoon = walk.status === "coming_soon";
      const color = isFree ? "#10b981" : "#f59e0b";
      const title = escapeHtml(pickLocalized(walk.title));
      const slug = encodeURIComponent(walk.slug || walk.id || "intro");

      const geoFiles = await loadWalkGeoJsonPaths(walk);
      for (const file of geoFiles) {
        try {
          const res = await fetch(file);
          if (!res.ok) continue;
          const geojson = await res.json();

          const layer = L.geoJSON(geojson, {
            style: {
              color,
              weight: 5,
              opacity: isComingSoon ? 0.65 : 0.92,
              dashArray: isComingSoon ? "8, 8" : null
            }
          });

          const actionHtml = isComingSoon
            ? `<div class="sp-popup-meta"><strong>${escapeHtml(t("comingSoon"))}</strong></div>`
            : `<a class="sp-popup-link" href="walk.html?walk=${slug}">${escapeHtml(t("openWalk"))}</a>`;

          layer.bindPopup(`
            <div class="sp-popup">
              <div class="sp-popup-title">${title}</div>
              ${actionHtml}
            </div>
          `);

          layer.addTo(state.layers.routes);
          const layerBounds = layer.getBounds();
          if (layerBounds && layerBounds.isValid()) {
            bounds.push(layerBounds);
          }
        } catch (_) {
          // Пропускаем недоступный файл сегмента без падения карты
        }
      }
    }

    if (bounds.length > 0) {
      const total = bounds.reduce((acc, b) => acc.extend(b), L.latLngBounds(bounds[0]));
      state.map.fitBounds(total, { padding: [28, 28], maxZoom: 15 });
    }
  }

  function updateStaticTexts(root) {
    const titleEl = root.querySelector("[data-hm-title]");
    if (titleEl) titleEl.textContent = t("title");

    const toggleEl = root.querySelector("[data-hm-toggle]");
    if (toggleEl) {
      const collapsed = root.classList.contains("is-collapsed");
      toggleEl.textContent = collapsed ? t("expand") : t("collapse");
    }

    const mapKeys = {
      routes: "filterRoutes",
      pharmacy: "filterPharmacy",
      toilet: "filterToilet",
      cafe: "filterCafe"
    };
    Object.keys(mapKeys).forEach((layerKey) => {
      const btn = root.querySelector(`[data-hm-filter="${layerKey}"]`);
      if (btn) btn.textContent = t(mapKeys[layerKey]);
    });

    const freeEl = root.querySelector("[data-hm-legend-free]");
    if (freeEl) freeEl.textContent = t("legendFree");

    const paidEl = root.querySelector("[data-hm-legend-paid]");
    if (paidEl) paidEl.textContent = t("legendPaid");
  }

  function syncLayersVisibility() {
    Object.keys(state.layers).forEach((key) => {
      const layer = state.layers[key];
      if (!layer) return;
      if (state.active[key]) {
        if (!state.map.hasLayer(layer)) layer.addTo(state.map);
      } else if (state.map.hasLayer(layer)) {
        state.map.removeLayer(layer);
      }
    });
  }

  async function initHomeMap() {
    const root = document.getElementById("home-overview-map-section");
    const canvas = document.getElementById("home-overview-map");
    if (!root || !canvas || typeof L === "undefined") return;

    state.lang = getLang();
    updateStaticTexts(root);

    state.map = L.map(canvas, {
      center: [68.9702, 33.0744],
      zoom: 14,
      zoomControl: true
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }).addTo(state.map);

    state.layers.routes = L.layerGroup().addTo(state.map);
    state.layers.pharmacy = L.layerGroup().addTo(state.map);
    state.layers.toilet = L.layerGroup().addTo(state.map);
    state.layers.cafe = L.layerGroup().addTo(state.map);

    root.querySelectorAll("[data-hm-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-hm-filter");
        if (!key || !(key in state.active)) return;
        state.active[key] = !state.active[key];
        btn.classList.toggle("is-active", state.active[key]);
        syncLayersVisibility();
      });
    });

    const toggleBtn = root.querySelector("[data-hm-toggle]");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        root.classList.toggle("is-collapsed");
        updateStaticTexts(root);
        if (!root.classList.contains("is-collapsed")) {
          setTimeout(() => state.map.invalidateSize(), 60);
        }
      });
    }

    try {
      const catRes = await fetch("data/catalog/walks.json");
      if (catRes.ok) {
        const parsed = await catRes.json();
        state.catalogData = Array.isArray(parsed) ? parsed : (parsed.walks || []);
      }
    } catch (_) {}

    try {
      const poiRes = await fetch("data/poi/murmansk-poi.json");
      if (poiRes.ok) {
        const parsedPoi = await poiRes.json();
        state.poiData = Array.isArray(parsedPoi.items) ? parsedPoi.items : [];
      }
    } catch (_) {}

    await renderRoutes();
    renderPoiMarkers();

    window.HomeOverviewMap = {
      async setLanguage(newLang) {
        state.lang = UI_LABELS[newLang] ? newLang : "ru";
        updateStaticTexts(root);
        renderPoiMarkers();
        await renderRoutes();
      },
      reload: async () => {
        await renderRoutes();
        renderPoiMarkers();
      }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHomeMap);
  } else {
    initHomeMap();
  }
})();