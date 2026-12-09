import {
    SUPPORTED_LANGUAGES,
    getSavedLanguage,
    getActiveLanguage,
    setSavedLanguage,
    loadLocale,
    translate,
    isWeChatBrowser,
    isSupportedLanguage
} from "./i18n.js";

// Адрес API: задайте до загрузки скрипта, например <script>window.SP_API_BASE = "https://api.example.com"</script>.
// Локально по умолчанию http://127.0.0.1:8000, на боевом домене — тот же origin (если API проксируется туда же).
const RIDES_API_BASE = String(
    window.SP_API_BASE ??
        (["localhost", "127.0.0.1"].includes(window.location.hostname) ? "http://127.0.0.1:8000" : "")
).replace(/\/$/, "");
// Демо-режим (заявки только в sessionStorage) включается явно: ?demo=1 в адресе страницы.
const RIDES_DEMO_MODE = new URLSearchParams(window.location.search).get("demo") === "1";
const RIDES_REQUEST_TIMEOUT_MS = 15000;
const DRIVER_SESSION_KEY = "severny_puls_qr_driver";
const DEMO_RIDES_STORAGE_KEY = "severny_puls_demo_rides";
const WALK_PAGE_PATH = "routes/intro.html";
const RIDES_TIME_ZONE = "Europe/Moscow";

const languageGate = document.getElementById("language-gate");
const openLanguageGateBtn = document.getElementById("open-language-gate");
const currentLangBadge = document.getElementById("current-lang-badge");
const routesList = document.getElementById("routes-list");

let cachedCatalog = null;
let currentDict = null;
let activeDriverCode = "";
let shouldScrollToRidesAfterGate = false;

function resolveLocalizedField(field, lang, dict = null) {
    if (!field) {
        return dict ? translate(dict, "home.inProgress") : "";
    }
    if (typeof field === "string") {
        return field;
    }
    if (typeof field !== "object") {
        return dict ? translate(dict, "home.inProgress") : "";
    }
    if (typeof field[lang] === "string" && field[lang].trim() !== "") {
        return field[lang];
    }
    return dict ? translate(dict, "home.inProgress") : "";
}

async function fetchCatalog() {
    if (cachedCatalog) {
        return cachedCatalog;
    }

    const response = await fetch("data/catalog/walks.json");
    if (!response.ok) {
        throw new Error(`Не удалось загрузить каталог: HTTP ${response.status}`);
    }

    cachedCatalog = await response.json();
    return cachedCatalog;
}

function updateActiveLanguageButton(lang) {
    const langMeta = SUPPORTED_LANGUAGES.find((item) => item.code === lang);
    if (currentLangBadge && langMeta) {
        currentLangBadge.textContent = langMeta.short;
    }

    if (!languageGate) {
        return;
    }

    languageGate.querySelectorAll(".language-choice-btn").forEach((button) => {
        const isSelected = button.dataset.lang === lang;
        button.classList.toggle("is-active", isSelected);
        button.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });
}

function normalizeDriverCode(raw) {
    if (typeof raw !== "string") {
        return "";
    }
    // Сервер принимает коды до 32 символов; лишнее (пробелы, спецсимволы) отбрасываем сразу
    return raw.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
}

function resolveDriverCode() {
    if (activeDriverCode) {
        return activeDriverCode;
    }

    let fromUrl = "";
    try {
        const params = new URLSearchParams(window.location.search);
        fromUrl = normalizeDriverCode(params.get("driver") || "");
    } catch {
        fromUrl = "";
    }

    if (fromUrl) {
        activeDriverCode = fromUrl;
        try {
            window.sessionStorage.setItem(DRIVER_SESSION_KEY, fromUrl);
        } catch {
            // Игнорируем ошибку хранилища
        }
        return activeDriverCode;
    }

    try {
        const fromSession = normalizeDriverCode(window.sessionStorage.getItem(DRIVER_SESSION_KEY) || "");
        if (fromSession) {
            activeDriverCode = fromSession;
            return activeDriverCode;
        }
    } catch {
        // Игнорируем ошибку хранилища
    }

    return "";
}

function getTodayIsoDate() {
    try {
        return new Intl.DateTimeFormat("en-CA", {
            timeZone: RIDES_TIME_ZONE,
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(new Date());
    } catch {
        const now = new Date();
        const pad = (value) => String(value).padStart(2, "0");
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }
}

// Поездка в прошлом по Москве (сервер проверяет так же): ловим на клиенте, чтобы ответ был на языке туриста
function isRideInPast(dateStr, timeStr) {
    const time = /^\d{2}:\d{2}$/.test(timeStr) ? `${timeStr}:00` : timeStr;
    const ts = Date.parse(`${dateStr}T${time}+03:00`); // Москва — UTC+3 без перехода на летнее время
    return Number.isFinite(ts) && ts < Date.now() - 5 * 60 * 1000;
}

// FastAPI в detail отдаёт строку (бизнес-ошибка) или массив (ошибка валидации 422)
function formatApiError(detail, status) {
    if (Array.isArray(detail)) {
        return detail.map((item) => item && item.msg).filter(Boolean).join("; ") || `HTTP ${status}`;
    }
    return typeof detail === "string" && detail ? detail : `HTTP ${status}`;
}

function saveDemoRide(payload) {
    const demoId = `DEMO-${Math.floor(1000 + Math.random() * 9000)}`;
    const entry = {
        id: demoId,
        createdAt: new Date().toISOString(),
        ...payload
    };

    try {
        const existingRaw = window.sessionStorage.getItem(DEMO_RIDES_STORAGE_KEY);
        const list = existingRaw ? JSON.parse(existingRaw) : [];
        list.unshift(entry);
        window.sessionStorage.setItem(DEMO_RIDES_STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
    } catch {
        // Игнорируем ошибку хранилища
    }

    console.log("[Severny Puls Demo Ride]", entry);
    return { id: demoId, demo: true };
}

function scrollToRidesIfNeeded() {
    if (!shouldScrollToRidesAfterGate) {
        return;
    }
    if (languageGate && !languageGate.hidden) {
        return;
    }
    shouldScrollToRidesAfterGate = false;
    const ridesSection = document.getElementById("rides");
    ridesSection?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function applyLeninTranslations(dict) {
    const setText = (id, key) => {
        const el = document.getElementById(id);
        const value = translate(dict, key);
        if (el && value) {
            el.textContent = value;
        }
    };

    setText("lenin-badge", "lenin.badge");
    setText("lenin-heading", "lenin.heading");
    setText("lenin-description", "lenin.description");
    setText("lenin-info", "lenin.info");
    setText("lenin-guide-btn", "lenin.guideButton");
}

function applyRidesTranslations(dict) {
    const setText = (id, key) => {
        const el = document.getElementById(id);
        const value = translate(dict, key);
        if (el && value) {
            el.textContent = value;
        }
    };

    setText("rides-heading", "rides.heading");
    setText("rides-description", "rides.description");
    setText("label-direction", "rides.direction");
    setText("opt-dir-city", "rides.dirCity");
    setText("opt-dir-teriberka", "rides.dirTeriberka");
    setText("opt-dir-kirovsk", "rides.dirKirovsk");
    setText("opt-dir-custom", "rides.dirCustom");
    setText("label-seats", "rides.seats");
    setText("label-pickup", "rides.pickup");
    setText("label-dropoff", "rides.dropoff");
    setText("label-date", "rides.date");
    setText("label-time", "rides.time");
    setText("label-contact-channel", "rides.contactChannel");
    setText("opt-channel-phone", "rides.channelPhone");
    setText("label-contact-value", "rides.contactValue");
    setText("label-name", "rides.name");
    setText("label-note", "rides.note");
    setText("ride-submit-btn", "rides.submit");

    const setPlaceholder = (id, key) => {
        const el = document.getElementById(id);
        const value = translate(dict, key);
        if (el && value) {
            el.setAttribute("placeholder", value);
        }
    };
    setPlaceholder("ride-pickup", "rides.pickupPlaceholder");
    setPlaceholder("ride-dropoff", "rides.dropoffPlaceholder");
    setPlaceholder("ride-contact-value", "rides.contactPlaceholder");
    setPlaceholder("ride-note", "rides.notePlaceholder");

    const driverCode = resolveDriverCode();
    const banner = document.getElementById("ride-driver-banner");
    if (banner) {
        if (driverCode) {
            banner.hidden = false;
            const tpl = translate(dict, "rides.driverBadge");
            banner.textContent = tpl
                ? tpl.replace("{code}", driverCode)
                : `Водитель по QR: ${driverCode}`;
        } else {
            banner.hidden = true;
            banner.textContent = "";
        }
    }
}

function applyHomeTranslations(dict, lang) {
    document.documentElement.lang = lang;

    const metaTitle = translate(dict, "meta.title");
    if (metaTitle) {
        document.title = metaTitle;
    }

    const metaDesc = document.querySelector('meta[name="description"]');
    const descText = translate(dict, "meta.description");
    if (metaDesc && descText) {
        metaDesc.setAttribute("content", descText);
    }

    const setText = (id, key) => {
        const el = document.getElementById(id);
        const value = translate(dict, key);
        if (el && value) {
            el.textContent = value;
        }
    };

    setText("language-gate-title", "languageGate.brand");
    setText("language-gate-welcome", "languageGate.welcome");
    setText("language-gate-hint", "languageGate.hint");

    setText("home-logo", "home.logo");
    setText("home-subtitle", "home.subtitle");
    setText("home-hero-description", "home.heroDescription");
    setText("home-start-button", "home.startButton");
    setText("home-routes-heading", "home.routesHeading");
    setText("home-routes-description", "home.routesDescription");
    setText("home-footer-copyright", "home.footerCopyright");
    setText("home-footer-location", "home.footerLocation");

    const heroTitle = document.getElementById("home-hero-title");
    const line1 = translate(dict, "home.heroTitleLine1");
    const line2 = translate(dict, "home.heroTitleLine2");
    if (heroTitle && line1 && line2) {
        heroTitle.replaceChildren(
            document.createTextNode(line1),
            document.createElement("br"),
            document.createTextNode(line2)
        );
    }

    if (openLanguageGateBtn) {
        const label = translate(dict, "home.changeLanguageLabel");
        if (label) {
            openLanguageGateBtn.setAttribute("aria-label", label);
        }
    }

    applyLeninTranslations(dict);
    applyRidesTranslations(dict);
}

function renderCatalogCards(catalog, dict, lang) {
    if (!routesList) {
        return;
    }

    routesList.innerHTML = "";

    const walks = Array.isArray(catalog?.walks) ? catalog.walks : [];

    walks.forEach((walk) => {
        const article = document.createElement("article");
        article.className = "route-card";

        const imageDiv = document.createElement("div");
        imageDiv.className = "route-image";
        if (walk.coverImage) {
            imageDiv.style.backgroundImage = `url("${walk.coverImage}")`;
        }

        const content = document.createElement("div");
        content.className = "route-content";

        const isFree = walk.accessType === "free";
        const label = document.createElement("div");
        label.className = `route-label ${isFree ? "free" : "paid"}`;
        label.textContent = translate(
            dict,
            isFree ? "home.badgeFree" : "home.badgePaid"
        );

        const title = document.createElement("h3");
        const walkTitle = resolveLocalizedField(walk.title, lang, dict);
        title.textContent = walkTitle;

        const description = document.createElement("p");
        description.textContent = resolveLocalizedField(walk.shortDescription, lang, dict);

        const info = document.createElement("div");
        info.className = "route-info";

        const infoParts = [translate(dict, "home.formatWalk")];
        if (Number.isFinite(walk.stopsCount)) {
            infoParts.push(translate(dict, "home.stopsCount", { count: walk.stopsCount }));
        } else if (Number.isFinite(walk.durationMinutes)) {
            infoParts.push(
                translate(dict, "home.durationMinutes", { min: walk.durationMinutes })
            );
        }
        infoParts.push(translate(dict, "home.audioLabel"));
        info.textContent = infoParts.filter(Boolean).join(" · ");

        const button = document.createElement("button");
        button.type = "button";
        button.className = "route-button";
        button.textContent = translate(
            dict,
            isFree ? "home.buttonFree" : "home.buttonPaid"
        );

        button.addEventListener("click", () => {
            if (isFree && walk.status === "published" && walk.slug) {
                window.location.href = `${WALK_PAGE_PATH}?slug=${encodeURIComponent(walk.slug)}`;
                return;
            }

            window.alert(
                translate(dict, "home.comingSoonAlert", { title: walkTitle })
            );
        });

        content.appendChild(label);
        content.appendChild(title);
        content.appendChild(description);
        content.appendChild(info);
        content.appendChild(button);

        article.appendChild(imageDiv);
        article.appendChild(content);
        routesList.appendChild(article);
    });
}

function initRidesBooking() {
    const form = document.getElementById("ride-booking-form");
    const feedback = document.getElementById("ride-feedback");
    const submitBtn = document.getElementById("ride-submit-btn");
    if (!form || !feedback || !submitBtn) {
        return;
    }

    const dateInput = document.getElementById("ride-date");
    if (dateInput && !dateInput.value) {
        dateInput.value = getTodayIsoDate();
    }

    const driverCode = resolveDriverCode();
    if (driverCode) {
        shouldScrollToRidesAfterGate = true;
        scrollToRidesIfNeeded();
    }

    const showFeedback = (text, type = "") => {
        feedback.hidden = false;
        feedback.className = "ride-feedback";
        if (type === "success") {
            feedback.classList.add("ride-feedback--success");
        }
        if (type === "error") {
            feedback.classList.add("ride-feedback--error");
        }
        feedback.textContent = text;
    };

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const currentDriver = resolveDriverCode();
        const fromWeChat = isWeChatBrowser();
        const data = new FormData(form);
        const pickup = String(data.get("pickup_location") || "").trim();
        const dropoff = String(data.get("dropoff_location") || "").trim();
        const rideDate = String(data.get("ride_date") || "").trim();
        const rideTime = String(data.get("ride_time") || "").trim();
        const contactValue = String(data.get("contact_value") || "").trim();
        const seatsCount = Number.parseInt(String(data.get("seats_count") || "1"), 10) || 1;

        if (!pickup || !dropoff || !rideDate || !rideTime || !contactValue) {
            showFeedback(
                translate(currentDict, "rides.errRequired") || "Заполните обязательные поля.",
                "error"
            );
            return;
        }

        if (isRideInPast(rideDate, rideTime)) {
            showFeedback(
                translate(currentDict, "rides.errPast") || "Время поездки уже прошло — выберите будущую дату и время.",
                "error"
            );
            return;
        }

        const payload = {
            source: currentDriver
                ? "qr_driver"
                : (fromWeChat ? "wechat_webview" : "pwa_button"),
            driver_code: currentDriver || null,
            locale: getActiveLanguage(),
            direction_type: String(data.get("direction_type") || "custom"),
            pickup_location: pickup,
            dropoff_location: dropoff,
            ride_date: rideDate,
            ride_time: rideTime,
            seats_count: seatsCount,
            passenger_name: String(data.get("passenger_name") || "").trim(),
            contact_channel: String(data.get("contact_channel") || (fromWeChat ? "wechat" : "telegram")),
            contact_value: contactValue,
            passenger_note: String(data.get("passenger_note") || "").trim()
        };

        submitBtn.disabled = true;
        showFeedback(
            translate(currentDict, "rides.sending") || "Отправляем заявку...",
            ""
        );

        try {
            let result;

            if (RIDES_DEMO_MODE) {
                result = saveDemoRide(payload);
            } else {
                const controller = new AbortController();
                const timeoutId = window.setTimeout(() => controller.abort(), RIDES_REQUEST_TIMEOUT_MS);
                let response;
                try {
                    response = await fetch(`${RIDES_API_BASE}/api/rides`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload),
                        signal: controller.signal
                    });
                } finally {
                    window.clearTimeout(timeoutId);
                }

                result = await response.json().catch(() => ({}));
                if (!response.ok) {
                    throw new Error(formatApiError(result.detail, response.status));
                }
            }

            const okMsg = translate(currentDict, "rides.success", { id: result.id });
            const driverLabel = currentDriver
                ? (translate(currentDict, "rides.driverBadge", { code: currentDriver }) || `${currentDriver}`)
                : "";
            const driverSuffix = driverLabel ? ` · ${driverLabel}` : "";
            showFeedback(
                (okMsg || `Заявка №${result.id} отправлена на согласование.`) + driverSuffix,
                "success"
            );
            form.reset();
            if (dateInput) {
                dateInput.value = getTodayIsoDate();
            }
        } catch (err) {
            const errMsg = translate(currentDict, "rides.errSend");
            // Причину от сервера (например, занятое время) показываем рядом с общим текстом; обрыв по таймауту — без неё
            const reason = err && err.name !== "AbortError" && err.message ? ` (${err.message})` : "";
            showFeedback(
                errMsg ? `${errMsg}${reason}` : `Не удалось отправить заявку${reason}`,
                "error"
            );
        } finally {
            submitBtn.disabled = false;
        }
    });
}

function initLeninCard() {
    const button = document.getElementById("lenin-guide-btn");
    if (!button) {
        return;
    }

    button.addEventListener("click", (event) => {
        event.preventDefault();
        const heading = document.getElementById("lenin-heading");
        const title = heading ? heading.textContent.trim() : "";
        const message = currentDict
            ? translate(currentDict, "home.comingSoonAlert", { title })
            : "";
        window.alert(message || `${title} — скоро`);
    });
}

function showLanguageGate() {
    if (!languageGate) {
        return;
    }
    languageGate.hidden = false;
    document.body.style.overflow = "hidden";
}

function hideLanguageGate() {
    if (!languageGate) {
        return;
    }
    languageGate.hidden = true;
    document.body.style.overflow = "";
    scrollToRidesIfNeeded();
}

async function selectAndRenderLanguage(lang) {
    setSavedLanguage(lang);
    updateActiveLanguageButton(lang);

    if (window.HomeOverviewMap && typeof window.HomeOverviewMap.setLanguage === "function") {
        try {
            await window.HomeOverviewMap.setLanguage(lang);
        } catch (error) {
            console.error("Ошибка обновления карты при смене языка:", error);
        }
    }

    try {
        currentDict = await loadLocale(lang);
        applyHomeTranslations(currentDict, lang);

        const catalog = await fetchCatalog();
        renderCatalogCards(catalog, currentDict, lang);
    } catch (error) {
        console.error("Ошибка загрузки локализации или каталога:", error);
    }
}

async function initHomePage() {
    resolveDriverCode();

    let urlLang = "";
    try {
        urlLang = new URLSearchParams(window.location.search).get("lang") || "";
    } catch {
        urlLang = "";
    }

    const fromWeChat = isWeChatBrowser();
    const savedLang = getSavedLanguage();
    const initialLang = getActiveLanguage();

    updateActiveLanguageButton(initialLang);

    if (!savedLang && !fromWeChat && !isSupportedLanguage(urlLang)) {
        showLanguageGate();
    } else {
        hideLanguageGate();
    }

    // Обработчики вешаем ДО загрузки словаря и каталога: иначе при медленной сети окно выбора языка «мёртвое»
    if (languageGate) {
        languageGate.querySelectorAll(".language-choice-btn").forEach((button) => {
            button.addEventListener("click", async () => {
                const chosenLang = button.dataset.lang;
                if (!chosenLang) {
                    return;
                }
                await selectAndRenderLanguage(chosenLang);
                hideLanguageGate();
            });
        });
    }

    await selectAndRenderLanguage(initialLang);
    initRidesBooking();
    initLeninCard();

    if (openLanguageGateBtn) {
        openLanguageGateBtn.addEventListener("click", () => {
            updateActiveLanguageButton(getActiveLanguage());
            showLanguageGate();
        });
    }
}

initHomePage();

// =========================================
// РЕГИСТРАЦИЯ SERVICE WORKER
// =========================================

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js")
            .then((registration) => {
                console.log("Service Worker зарегистрирован:", registration.scope);
            })
            .catch((error) => {
                console.error("Ошибка регистрации Service Worker:", error);
            });
    });
}

console.log("Северный пульс запущен");