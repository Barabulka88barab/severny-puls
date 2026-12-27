/**
 * Доступ к платным прогулкам.
 *
 * Источник истины — сервер: код доступа проверяется через POST /api/walks/access, а платные файлы
 * отдаются только с заголовком X-Access-Code (GET /api/walks/<slug>/files/<путь>).
 * Здесь хранится лишь выданный код и срок его действия, чтобы не вводить код повторно.
 * Никаких промокодов и «демо-токенов» в клиентском коде нет.
 */
import { API_BASE } from "./api-config.js";

const ACCESS_STORAGE_KEY = "severny_puls_access_v2";
const REQUEST_TIMEOUT_MS = 15000;

// Платные прогулки временно открыты, пока платный контент не вынесен на сервер (папка paid/)
// и не подключена оплата. Перед запуском продаж поставьте false (см. FRONTEND_CHANGES.md).
export const PAYWALL_DISABLED = false;
// Проверка покупки: цена 0 ₽. Переключается командой python tools/test_mode.py on/off
export const TEST_FREE = true;

export class AccessError extends Error {
    constructor(message) {
        super(message);
        this.name = "AccessError";
    }
}

function readStore() {
    try {
        const parsed = JSON.parse(window.localStorage.getItem(ACCESS_STORAGE_KEY) || "{}");
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

function writeStore(store) {
    try {
        window.localStorage.setItem(ACCESS_STORAGE_KEY, JSON.stringify(store));
    } catch {
        // приватный режим / нет квоты — доступ просто не запомнится
    }
}

function isExpired(entry) {
    if (!entry?.expires_at) {
        return false; // старые выдачи без срока
    }
    const ts = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(entry.expires_at) ? entry.expires_at : `${entry.expires_at}Z`);
    return Number.isFinite(ts) && ts <= Date.now();
}

export function isWalkFree(walkOrEntry) {
    if (PAYWALL_DISABLED) {
        return true;
    }
    return walkOrEntry?.accessType === "free" || Number(walkOrEntry?.price ?? walkOrEntry?.priceRub ?? 0) <= 0;
}

export function getSavedAccess(slug) {
    const entry = readStore()[String(slug || "").trim()];
    return entry && typeof entry.code === "string" && entry.code && !isExpired(entry) ? entry : null;
}

export function hasWalkAccess(walkOrEntry) {
    if (!walkOrEntry) {
        return false;
    }
    if (isWalkFree(walkOrEntry)) {
        return true;
    }
    return Boolean(getSavedAccess(walkOrEntry.slug));
}

// Купленное сохраняется в телефоне, чтобы открываться без интернета до конца срока кода
const PAID_CACHE = "sp-paid-v1";
const OFFLINE_CACHE = "sp-offline-v1";

function paidKey(slug, relPath) {
    return `${window.location.origin}/__paid__/${slug}/${relPath}`;
}

async function forgetPaid(slug) {
    if (!("caches" in window)) return;
    const cache = await caches.open(PAID_CACHE);
    const prefix = paidKey(slug, "");
    await Promise.all((await cache.keys()).filter((r) => r.url.startsWith(prefix)).map((r) => cache.delete(r)));
}

let saveTimer = 0;
function savePageForOffline() {
    if (!("caches" in window)) return;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(async () => {
        const cache = await caches.open(OFFLINE_CACHE);
        const urls = [window.location.href, ...performance.getEntriesByType("resource").map((e) => e.name),
            ...[...document.images].map((img) => img.src)];
        for (const href of new Set(urls)) {
            const url = new URL(href, window.location.href);
            if (url.origin !== window.location.origin || url.pathname.startsWith("/api/") || url.pathname.endsWith(".mp4")) continue;
            try {
                if (!(await cache.match(url.pathname))) await cache.add(url.pathname);
            } catch { /* один файл не должен мешать остальным */ }
        }
    }, 4000);
}

export function clearWalkAccess(slug) {
    forgetPaid(String(slug || "").trim()).catch(() => {});
    const store = readStore();
    delete store[String(slug || "").trim()];
    writeStore(store);
}

async function apiFetch(path, options = {}) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        return await fetch(`${API_BASE}${path}`, { ...options, signal: controller.signal });
    } finally {
        window.clearTimeout(timer);
    }
}

/**
 * Проверяет код на сервере и при успехе запоминает его.
 * Возвращает { ok: true, expires_at } или { ok: false, reason: "invalid" | "rate" | "network" }.
 */
export async function redeemAccessCode(slug, code) {
    const cleanSlug = String(slug || "").trim();
    const cleanCode = String(code || "").trim();
    if (!cleanSlug || !cleanCode) {
        return { ok: false, reason: "invalid" };
    }
    let res;
    try {
        res = await apiFetch("/api/walks/access", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ walk_slug: cleanSlug, code: cleanCode })
        });
    } catch {
        return { ok: false, reason: "network" };
    }
    if (res.status === 429) {
        return { ok: false, reason: "rate" };
    }
    if (!res.ok) {
        return { ok: false, reason: "invalid" };
    }
    const data = await res.json().catch(() => ({}));
    const store = readStore();
    store[cleanSlug] = { code: cleanCode, expires_at: data.expires_at || null };
    writeStore(store);
    return { ok: true, expires_at: data.expires_at || null };
}

/** Платный файл: сначала сервер, без связи — сохранённая копия. */
async function fetchPaid(slug, relPath) {
    const saved = getSavedAccess(slug);
    if (!saved) {
        throw new AccessError("Нет действующего кода доступа");
    }
    const key = paidKey(slug, relPath);
    const cache = "caches" in window ? await caches.open(PAID_CACHE) : null;
    // аудио не меняется на ходу: сохранённую дорожку повторно не скачиваем
    if (cache && relPath.endsWith(".mp3")) {
        const hit = await cache.match(key);
        if (hit) return hit;
    }
    const safePath = String(relPath).split("/").map(encodeURIComponent).join("/");
    let res = null;
    try {
        res = await fetch(`${API_BASE}/api/walks/${encodeURIComponent(slug)}/files/${safePath}`, {
            headers: { "X-Access-Code": saved.code },
            cache: "no-store"
        });
    } catch { /* нет связи */ }
    if (res?.status === 403) {
        clearWalkAccess(slug); // код истёк или отозван: при следующем открытии покажем окно ввода
        throw new AccessError("Код доступа недействителен или срок истёк");
    }
    if (res?.ok) {
        try {
            await cache?.put(key, res.clone());
        } catch { /* нет места */ }
        savePageForOffline();
        return res;
    }
    const copy = await cache?.match(key);
    if (copy) return copy;
    throw new Error(`Не удалось загрузить ${relPath}`);
}

/** Читает платный JSON. Путь — относительно корня проекта. */
export async function fetchPaidJson(slug, relPath) {
    return (await fetchPaid(slug, String(relPath))).json();
}

/** Платная аудиодорожка в виде локальной ссылки для плеера. */
export async function fetchPaidAudioUrl(slug, relPath) {
    return URL.createObjectURL(await (await fetchPaid(slug, String(relPath))).blob());
}

// Тестовый режим: когда срок кода вышел, открытая страница закрывается сама
if (TEST_FREE) {
    const active = new Set();
    window.setInterval(() => {
        for (const slug of ["murmansk-2h", "icebreaker-lenin", "gastro-walk"]) {
            if (getSavedAccess(slug)) {
                active.add(slug);
            } else if (active.delete(slug)) {
                window.location.reload();
            }
        }
    }, 2000);
}
