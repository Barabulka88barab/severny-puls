const STORAGE_KEY = "severny_puls_lang";

export const SUPPORTED_LANGUAGES = [
    { code: "ru", label: "Русский", short: "RU" },
    { code: "en", label: "English", short: "EN" },
    { code: "zh-CN", label: "中文", short: "中文" },
    { code: "hi", label: "हिन्दी", short: "हिन्दी" }
];

const SUPPORTED_CODES = new Set(SUPPORTED_LANGUAGES.map((item) => item.code));
const ROOT_FROM_MODULE = "../";

function projectUrl(path) {
    return new URL(ROOT_FROM_MODULE + path, import.meta.url);
}

export function isWeChatBrowser() {
    try {
        const ua = navigator.userAgent || "";
        return /MicroMessenger|WeChat/i.test(ua);
    } catch {
        return false;
    }
}

export function isSupportedLanguage(code) {
    return typeof code === "string" && SUPPORTED_CODES.has(code);
}

export function getSavedLanguage() {
    try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        return isSupportedLanguage(saved) ? saved : null;
    } catch {
        return null;
    }
}

export function setSavedLanguage(code) {
    if (!isSupportedLanguage(code)) {
        return false;
    }

    try {
        window.localStorage.setItem(STORAGE_KEY, code);
    } catch {
        // Игнорируем ошибку, если хранилище ограничено настройками браузера
    }

    document.documentElement.lang = code;
    return true;
}

export function getActiveLanguage() {
    try {
        const fromUrl = new URLSearchParams(window.location.search).get("lang");
        if (isSupportedLanguage(fromUrl)) {
            setSavedLanguage(fromUrl);
            return fromUrl;
        }
    } catch {
        // Игнорируем ошибку URLSearchParams
    }

    const saved = getSavedLanguage();
    if (saved) {
        return saved;
    }

    if (isWeChatBrowser()) {
        setSavedLanguage("zh-CN");
        return "zh-CN";
    }

    return "ru";
}

export async function loadLocale(code) {
    const targetLang = isSupportedLanguage(code) ? code : "ru";
    const response = await fetch(projectUrl(`data/locales/${targetLang}.json`));

    if (!response.ok) {
        throw new Error(`Не удалось загрузить словарь ${targetLang}: HTTP ${response.status}`);
    }

    return response.json();
}

export function translate(dict, keyPath, params = {}) {
    const parts = keyPath.split(".");
    let current = dict;

    for (const part of parts) {
        if (!current || typeof current !== "object" || !(part in current)) {
            return "";
        }
        current = current[part];
    }

    if (typeof current !== "string") {
        return "";
    }

    return current.replace(/\{(\w+)\}/g, (_, token) => {
        return token in params ? String(params[token]) : `{${token}}`;
    });
}