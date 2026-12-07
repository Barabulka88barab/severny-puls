import {
    SUPPORTED_LANGUAGES,
    getSavedLanguage,
    getActiveLanguage,
    setSavedLanguage,
    loadLocale,
    translate,
    isWeChatBrowser
} from "./i18n.js";

const RIDES_API_BASE = "http://127.0.0.1:8000";
const RIDES_DEMO_MODE = true;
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

function resolveLocalizedField(field, lang) {
    if (!field || typeof field !== "object") {
        return "";
    }
    if (typeof field[lang] === "string" && field[lang].trim() !== "") {
        return field[lang];
    }
    return field.ru || "";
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
    return raw.trim().slice(0, 80);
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

// Сегодняшняя дата по Мурманску (МСК) в формате ГГГГ-ММ-ДД.
// toISOString() даёт дату по UTC, и с 00:00 до 03:00 подставлялось «вчера».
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
        const walkTitle = resolveLocalizedField(walk.title, lang);
        title.textContent = walkTitle;

        const description = document.createElement("p");
        description.textContent = resolveLocalizedField(walk.shortDescription, lang);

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
                const response = await fetch(`${RIDES_API_BASE}/api/rides`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });

                result = await response.json().catch(() => ({}));
                if (!response.ok) {
                    throw new Error(result.detail || `HTTP ${response.status}`);
                }
            }

            const okMsg = translate(currentDict, "rides.success", { id: result.id });
            const driverSuffix = currentDriver ? ` · Водитель: ${currentDriver}` : "";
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
            showFeedback(
                errMsg || `Не удалось отправить заявку: ${err.message}`,
                "error"
            );
        } finally {
            submitBtn.disabled = false;
        }
    });
}

// Карточка ледокола «Ленин»: прогулка пока не готова, вместо перехода на несуществующую страницу показываем «скоро».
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

    const fromWeChat = isWeChatBrowser();
    const savedLang = getSavedLanguage();
    const initialLang = getActiveLanguage();

    updateActiveLanguageButton(initialLang);

    // Если зашли из WeChat и язык ещё не был сохранён — сразу ставим китайский и не блокируем экран окном выбора языка.
    if (!savedLang && !fromWeChat) {
        showLanguageGate();
    } else {
        hideLanguageGate();
    }

    await selectAndRenderLanguage(initialLang);
    initRidesBooking();
    initLeninCard();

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