// js/home-map.js — карта главного экрана «Северного пульса» с маршрутами и POI (аптеки, туалеты, кафе)
(function () {
  const MURMANSK_CENTER = [68.9707, 33.0749];
  const MURMANSK_ZOOM = 13;
  const CATALOG_URL = "data/catalog/walks.json";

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
    },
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
      document.documentElement.lang ||
      "ru";
    if (I18N[candidate]) return candidate;
    const base = String(candidate).split("-")[0];
    return I18N[base] ? base : "ru";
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
    const sub = String(item.subcategory || "").toLowerCase();

    if (cat === "pharmacy") {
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

  function buildPoiPopupHtml(item, lat, lon, dict) {
    const meta = getPoiVisualMeta(item, dict);
    const title = escapeHtml(item.name || meta.label);
    const badge = item.needs_check
      ? `<div class="sp-popup-badge">${escapeHtml(dict.needsCheck)}</div>`
      : "";

    const rows = [
      item.address ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.address)}:</strong> ${escapeHtml(item.address)}</div>` : "",
      item.opening_hours ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.hours)}:</strong> ${escapeHtml(item.opening_hours)}</div>` : "",
      item.access ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.access)}:</strong> ${escapeHtml(item.access)}</div>` : "",
      item.phone ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.phone)}:</strong> ${escapeHtml(item.phone)}</div>` : "",
      item.notes ? `<div class="sp-popup-meta"><strong>${escapeHtml(dict.notes)}:</strong> ${escapeHtml(item.notes)}</div>` : "",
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

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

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
        marker.bindPopup(buildPoiPopupHtml(item, lat, lon, dict), {
          maxWidth: 300,
        });
        marker.addTo(group);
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