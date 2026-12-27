/**
 * Проверка доступа для отдельных платных продуктов (гастромаршрут).
 * Код берётся из ссылки ?code=... (после чтения сразу убирается из адресной строки)
 * либо из ранее сохранённого. Проверка — на сервере; демо-режима нет.
 */
import { getSavedAccess, redeemAccessCode, clearWalkAccess } from "./access-control.js";

export function takeCodeFromUrl() {
    const url = new URL(window.location.href);
    const code = (url.searchParams.get("code") || "").trim();
    if (code) {
        url.searchParams.delete("code");
        window.history.replaceState({}, "", url.toString()); // код не должен оседать в истории и Referer
    }
    return code;
}

export async function checkRouteAccess(productSlug) {
    const urlCode = takeCodeFromUrl();
    if (urlCode) {
        const res = await redeemAccessCode(productSlug, urlCode);
        if (res.ok) {
            return { unlocked: true };
        }
    }
    return { unlocked: Boolean(getSavedAccess(productSlug)) };
}

export function lockProduct(productSlug) {
    clearWalkAccess(productSlug);
}
