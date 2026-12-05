import {
    SUPPORTED_LANGUAGES,
    getSavedLanguage,
    getActiveLanguage,
    setSavedLanguage,
    loadLocale,
    translate
} from "./i18n.js";

const languageGate = document.getElementById("language-gate");
const openLanguageGateBtn = document.getElementById("open-language-gate");
const currentLangBadge = document.getElementById("current-lang-badge");
const routesList = document.getElementById("routes-list");

let cachedCatalog = null;
let currentDict = null;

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
        if (walk.slug === "intro") {
            infoParts.push(translate(dict, "home.stopsCount", { count: 3 }));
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
                window.location.href = `routes/intro.html?walk=${encodeURIComponent(walk.slug)}`;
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
    const savedLang = getSavedLanguage();
    const initialLang = getActiveLanguage();

    updateActiveLanguageButton(initialLang);

    if (!savedLang) {
        showLanguageGate();
    }

    await selectAndRenderLanguage(initialLang);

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
        navigator.serviceWorker.register("/sw.js")
            .then((registration) => {
                console.log("Service Worker зарегистрирован:", registration.scope);
            })
            .catch((error) => {
                console.error("Ошибка регистрации Service Worker:", error);
            });
    });
}

console.log("Северный пульс запущен");