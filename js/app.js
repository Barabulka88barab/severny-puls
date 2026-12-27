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
import { hasWalkAccess, isWalkFree } from "./access-control.js";
import { API_BASE } from "./api-config.js";

// Адрес API: задайте до загрузки скрипта, например <script>window.SP_API_BASE = "https://api.example.com"</script>.
// Локально по умолчанию http://127.0.0.1:8000, на боевом домене — тот же origin (если API проксируется туда же).
const RIDES_API_BASE = API_BASE;
// Демо-режим (заявки только в sessionStorage) включается явно: ?demo=1 в адресе страницы.
const RIDES_DEMO_MODE = new URLSearchParams(window.location.search).get("demo") === "1";
const RIDES_REQUEST_TIMEOUT_MS = 15000;
const DRIVER_SESSION_KEY = "severny_puls_qr_driver";
const DEMO_RIDES_STORAGE_KEY = "severny_puls_demo_rides";
const WALK_PAGE_PATH = "routes/intro.html";
const RIDES_TIME_ZONE = "Europe/Moscow";

const WECHAT_TEXTS = {
    ru: {
        title: "Заявка принята №",
        hint: "Добавьте нас в WeChat и пришлите номер заявки, чтобы быстрее получить подтверждение.",
        copyRide: "Скопировать номер заявки",
        copied: "Скопировано!",
        openWechat: "Открыть в WeChat",
        wechatIdLabel: "WeChat ID:"
    },
    en: {
        title: "Booking received #",
        hint: "Add us on WeChat and send your booking number for faster confirmation.",
        copyRide: "Copy booking number",
        copied: "Copied!",
        openWechat: "Open in WeChat",
        wechatIdLabel: "WeChat ID:"
    },
    zh: {
        title: "预订已收到，订单号：",
        hint: "请扫描二维码添加我们的微信，并发送订单号以便尽快确认行程。",
        copyRide: "复制订单号",
        copied: "已复制！",
        openWechat: "打开微信",
        wechatIdLabel: "微信号："
    },
    hi: {
        title: "बुकिंग प्राप्त हुई #",
        hint: "तेज़ पुष्टि के लिए हमें WeChat पर जोड़ें और बुकिंग नंबर भेजें।",
        copyRide: "बुकिंग नंबर कॉपी करें",
        copied: "कॉपी हो गया!",
        openWechat: "WeChat में खोलें",
        wechatIdLabel: "WeChat ID:"
    }
};

const languageGate = document.getElementById("language-gate");
const openLanguageGateBtn = document.getElementById("open-language-gate");
const currentLangBadge = document.getElementById("current-lang-badge");
const routesList = document.getElementById("routes-list");

let cachedCatalog = null;
let currentDict = null;
let activeDriverCode = "";
let shouldScrollToRidesAfterGate = false;

function resolveSuccessLocale(locale = "ru") {
    const normalized = String(locale || "ru").toLowerCase();
    if (normalized.startsWith("zh")) return "zh";
    if (normalized.startsWith("en")) return "en";
    if (normalized.startsWith("hi")) return "hi";
    return "ru";
}

function fallbackCopy(text, onDone) {
    const input = document.createElement("textarea");
    input.value = text;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    try {
        document.execCommand("copy");
    } finally {
        document.body.removeChild(input);
    }
    onDone();
}

function copyTextWithFeedback(text, btn, defaultLabel, copiedLabel) {
    const done = () => {
        btn.textContent = copiedLabel;
        window.setTimeout(() => {
            btn.textContent = defaultLabel;
        }, 1800);
    };

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
        fallbackCopy(text, done);
    }
}

function showRideSuccess(rideId, locale = "ru", showWechat = true) {
    const card = document.getElementById("ride-success-card");
    if (!card) {
        return;
    }

    const lang = resolveSuccessLocale(locale);
    const t = WECHAT_TEXTS[lang];

    const titleEl = document.getElementById("success-title");
    const rideIdEl = document.getElementById("success-ride-id");
    const hintEl = document.getElementById("success-hint");
    const copyRideBtn = document.getElementById("copy-ride-id-btn");
    const openWechatBtn = document.getElementById("open-wechat-btn");
    const ourWechatEl = document.getElementById("our-wechat-id");
    const wechatIdLine = card.querySelector(".wechat-id-line");
    const wechatBox = card.querySelector(".wechat-box");

    if (titleEl && titleEl.firstChild) {
        titleEl.firstChild.textContent = t.title;
    }
    if (rideIdEl) {
        rideIdEl.textContent = String(rideId);
    }
    if (hintEl) {
        hintEl.textContent = t.hint;
    }
    if (copyRideBtn) {
        copyRideBtn.textContent = t.copyRide;
        copyRideBtn.onclick = () => copyTextWithFeedback(String(rideId), copyRideBtn, t.copyRide, t.copied);
    }
    const idValue = ourWechatEl ? ourWechatEl.textContent.trim() : "";
    if (openWechatBtn) {
        openWechatBtn.textContent = t.openWechat;
        openWechatBtn.onclick = () => {
            if (idValue && idValue !== "YOUR_WECHAT_ID") {
                copyTextWithFeedback(idValue, openWechatBtn, t.openWechat, t.copied);
            }
        };
    }
    if (wechatIdLine && ourWechatEl) {
        wechatIdLine.innerHTML = `${t.wechatIdLabel} <strong id="our-wechat-id">${idValue}</strong>`;
    }
    if (wechatBox) {
        wechatBox.style.display = showWechat ? "flex" : "none";
    }

    card.hidden = false;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
}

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

function applyGastroTranslations(dict) {
    const setText = (id, key) => {
        const el = document.getElementById(id);
        const value = translate(dict, key);
        if (el && value) {
            el.textContent = value;
        }
    };

    setText("gastro-badge", "gastro.badge");
    setText("gastro-heading", "gastro.heading");
    setText("gastro-description", "gastro.description");
    setText("gastro-info", "gastro.info");
    setText("gastro-guide-btn", "gastro.guideButton");
}

function applyIceFloatingTranslations(dict) {
    const setText = (id, key) => {
        const el = document.getElementById(id);
        const value = translate(dict, key);
        if (el && value) {
            el.textContent = value;
        }
    };

    setText("ice-floating-badge", "iceFloating.badge");
    setText("ice-floating-heading", "iceFloating.heading");
    setText("ice-floating-description", "iceFloating.description");
    setText("ice-floating-info", "iceFloating.info");
    setText("ice-floating-guide-btn", "iceFloating.guideButton");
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
    setText("ride-consent", "rides.consent");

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
    // Пока язык не выбран, приглашение остаётся на всех четырёх языках
    if (getSavedLanguage()) {
        setText("language-gate-welcome", "languageGate.welcome");
        setText("language-gate-hint", "languageGate.hint");
    }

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
    applyGastroTranslations(dict);
    applyIceFloatingTranslations(dict);
    applyRidesTranslations(dict);
}

function openWalkOrPaywall({ slug, title, entry, dict }) {
    const isReadyToOpen = Boolean(
        entry &&
        entry.status === "published" &&
        slug &&
        entry.dataPath
    );

    if (isReadyToOpen) {
        window.location.href = `${WALK_PAGE_PATH}?slug=${encodeURIComponent(slug)}`;
        return;
    }

    window.alert(
        translate(dict, "home.comingSoonAlert", { title })
    );
}

function renderCatalogCards(catalog, dict, lang) {
    if (!routesList) {
        return;
    }

    routesList.innerHTML = "";

    const walks = (Array.isArray(catalog?.walks) ? catalog.walks : [])
        .filter((walk) => !walk.hiddenFromCatalog);

    walks.forEach((walk) => {
        const walkTitle = resolveLocalizedField(walk.title, lang, dict);

        const article = document.createElement("article");
        article.className = "route-card route-card--full-bg";

        const bgDiv = document.createElement("div");
        bgDiv.className = "route-full-bg";
        bgDiv.setAttribute("role", "img");
        bgDiv.setAttribute("aria-label", walkTitle);
        if (walk.coverImage) {
            bgDiv.style.backgroundImage = `url("${walk.coverImage}")`;
        }

        const content = document.createElement("div");
        content.className = "route-content route-full-content";

        const isFree = isWalkFree(walk);
        const unlocked = hasWalkAccess(walk);

        const hideBadge = walk.slug === "murmansk-2h";
        let label = null;

        if (!hideBadge) {
            label = document.createElement("div");
            label.className = `route-label ${isFree ? "free" : "paid"}`;
            label.textContent = translate(
                dict,
                isFree ? "home.badgeFree" : "home.badgePaid"
            );
        }

        const title = document.createElement("h3");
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
            isFree || unlocked ? "home.buttonFree" : "home.buttonPaid"
        );

        button.addEventListener("click", () => {
            openWalkOrPaywall({
                slug: walk.slug || "",
                title: walkTitle,
                entry: walk,
                catalog,
                dict,
                lang
            });
        });

        if (label) { content.appendChild(label); }
        content.appendChild(title);
        content.appendChild(description);
        content.appendChild(info);
        content.appendChild(button);

        article.appendChild(bgDiv);
        article.appendChild(content);
        routesList.appendChild(article);
    });
}

function initRidesBooking() {
    const form = document.getElementById("ride-booking-form");
    const feedback = document.getElementById("ride-feedback");
    const successCard = document.getElementById("ride-success-card");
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

        if (successCard) {
            successCard.hidden = true;
        }

        const currentDriver = resolveDriverCode();
        const fromWeChat = isWeChatBrowser();
        const activeLocale = getActiveLanguage();
        const data = new FormData(form);
        const pickup = String(data.get("pickup_location") || "").trim();
        const dropoff = String(data.get("dropoff_location") || "").trim();
        const rideDate = String(data.get("ride_date") || "").trim();
        const rideTime = String(data.get("ride_time") || "").trim();
        const contactValue = String(data.get("contact_value") || "").trim();
        const contactChannel = String(data.get("contact_channel") || (fromWeChat ? "wechat" : "telegram"));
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

        // Один id на заявку: повтор после обрыва/таймаута не создаёт дубль (сервер вернёт ту же заявку).
        if (!pendingRequestId) {
            pendingRequestId = newClientRequestId();
        }

        const payload = {
            client_request_id: pendingRequestId,
            source: currentDriver
                ? "qr_driver"
                : (fromWeChat ? "wechat_webview" : "pwa_button"),
            driver_code: currentDriver || null,
            src: window.localStorage.getItem("sp_src"),
            locale: activeLocale,
            direction_type: String(data.get("direction_type") || "custom"),
            pickup_location: pickup,
            dropoff_location: dropoff,
            ride_date: rideDate,
            ride_time: rideTime,
            seats_count: seatsCount,
            passenger_name: String(data.get("passenger_name") || "").trim(),
            contact_channel: contactChannel,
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
            showRideSuccess(
                result.id,
                activeLocale,
                contactChannel === "wechat" || activeLocale.startsWith("zh")
            );
            pendingRequestId = null; // заявка принята — следующая получит новый id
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

let pendingRequestId = null;

function newClientRequestId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
        return window.crypto.randomUUID();
    }
    return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function initLeninCard() {
    const button = document.getElementById("lenin-guide-btn");
    if (!button) {
        return;
    }

    button.addEventListener("click", (event) => {
        event.preventDefault();
        const lang = getActiveLanguage();
        const heading = document.getElementById("lenin-heading");
        const fallbackTitle = heading ? heading.textContent.trim() : "Ледокол «Ленин»";
        const slug = "icebreaker-lenin";
        const entry = cachedCatalog?.walks?.find((item) => item.slug === slug) || null;
        const walkTitle = entry
            ? resolveLocalizedField(entry.title, lang, currentDict) || fallbackTitle
            : fallbackTitle;

        openWalkOrPaywall({
            slug,
            title: walkTitle,
            entry,
            catalog: cachedCatalog,
            dict: currentDict,
            lang
        });
    });
}

function initGastroCard() {
    const button = document.getElementById("gastro-guide-btn");
    if (!button) {
        return;
    }

    button.addEventListener("click", (event) => {
        event.preventDefault();
        const lang = getActiveLanguage();
        window.location.href = `routes/gastro.html?lang=${encodeURIComponent(lang)}`;
    });
}

function initIceFloatingCard() {
    const button = document.getElementById("ice-floating-guide-btn");
    if (!button) {
        return;
    }

    button.addEventListener("click", (event) => {
        event.preventDefault();
        const heading = document.getElementById("ice-floating-heading");
        const title = heading ? heading.textContent.trim() : "Айс-флоатинг в Мурманске";
        window.alert(
            translate(currentDict, "home.comingSoonAlert", { title })
        );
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

async function selectAndRenderLanguage(lang, { save = true } = {}) {
    // При первом визите не запоминаем язык по умолчанию: иначе окно выбора больше не появится
    if (save) {
        setSavedLanguage(lang);
    }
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
        // Подписи фоновых картинок берём из уже переведённых заголовков
        for (const name of ["lenin", "gastro", "ice-floating"]) {
            const heading = document.getElementById(`${name}-heading`);
            document.querySelector(`.${name}-full-bg`)?.setAttribute("aria-label", heading.textContent.trim());
        }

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

    await selectAndRenderLanguage(initialLang, { save: false });
    initRidesBooking();
    initLeninCard();
    initGastroCard();
    initIceFloatingCard();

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
// Переход со страницы прогулки «2 часа»: заполняем форму заказа машины
if (new URLSearchParams(window.location.search).get("ride") === "walk2h") {
    const dropoff = document.getElementById("ride-dropoff");
    const note = document.getElementById("ride-note");
    if (dropoff && note) {
        // defaultValue переживает очистку формы после отправки; поле не редактируется
        dropoff.defaultValue = "Мурманск за 2 часа";
        dropoff.value = dropoff.defaultValue;
        dropoff.readOnly = true;
        note.value = "Прогулка «Мурманск за 2 часа» на машине / Murmansk 2h walk by car";
        window.addEventListener("load", () => setTimeout(() => dropoff.scrollIntoView({ block: "center" }), 600));
    }
}
