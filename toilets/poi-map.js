// poi-map.js — слой POI (туалеты, аптеки и аптечные пункты) для «Северного пульса»
(function () {
  const MURMANSK_CENTER = [68.9707, 33.0749];
  const MURMANSK_ZOOM = 13;

  const CATEGORY_META = {
    toilet: { label: "Туалет", color: "#2563eb" },
    pharmacy: { label: "Аптека", color: "#16a34a" },
    pharmacy_point: { label: "Аптечный пункт", color: "#0d9488" },
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getCategoryMeta(category) {
    return CATEGORY_META[category] || { label: category || "Точка", color: "#475569" };
  }

  function buildPopupHtml(item) {
    const meta = getCategoryMeta(item.category);
    const title = escapeHtml(item.name || meta.label);
    const catLabel = escapeHtml(meta.label);
    const address = item.address
      ? `<div><strong>Адрес:</strong> ${escapeHtml(item.address)}</div>`
      : "";
    const hours = item.opening_hours
      ? `<div><strong>Часы:</strong> ${escapeHtml(item.opening_hours)}</div>`
      : "";
    const notes = item.notes
      ? `<div style="margin-top:4px;opacity:0.85;">${escapeHtml(item.notes)}</div>`
      : "";

    return `
      <div style="min-width:210px;max-width:290px;line-height:1.45;font-size:13px;">
        <div style="font-size:11px;text-transform:uppercase;opacity:0.7;margin-bottom:2px;">${catLabel}</div>
        <div style="font-weight:700;font-size:14px;margin-bottom:6px;">${title}</div>
        ${address}
        ${hours}
        ${notes}
      </div>
    `;
  }

  function createMarker(item, onSelect) {
    const [lat, lon] = item.coords;
    const meta = getCategoryMeta(item.category);

    const marker = L.circleMarker([lat, lon], {
      radius: item.category === "pharmacy_point" ? 6.5 : 7.5,
      fillColor: meta.color,
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: 0.9,
    });

    marker.bindPopup(buildPopupHtml(item));
    marker.on("click", () => {
      if (typeof onSelect === "function") {
        onSelect(item, marker);
      }
    });

    return marker;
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
    };

    function render() {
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
        createMarker(item, options.onSelect).addTo(layerGroup);
      }

      if (typeof options.onRender === "function") {
        options.onRender(filtered);
      }

      return filtered;
    }

    render();

    const api = {
      map,
      layerGroup,
      items: rawItems,
      setFilter(next = {}) {
        Object.assign(state, next);
        return render();
      },
      getStats() {
        return {
          total: rawItems.length,
          toilets: rawItems.filter((i) => i.category === "toilet").length,
          pharmacies: rawItems.filter((i) => i.category === "pharmacy").length,
          pharmacyPoints: rawItems.filter((i) => i.category === "pharmacy_point").length,
        };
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