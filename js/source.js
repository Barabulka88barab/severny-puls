// Запоминает именной QR-код (?src=...) на 30 дней и один раз сообщает о переходе
import { API_BASE } from "./api-config.js";

try {
    const code = (new URLSearchParams(window.location.search).get("src") || "").slice(0, 32);
    const store = window.localStorage;
    if (Date.now() - Number(store.getItem("sp_src_at") || 0) > 30 * 864e5) {
        store.removeItem("sp_src");
    }
    if (code) {
        store.setItem("sp_src", code);
        store.setItem("sp_src_at", String(Date.now()));
        let visitor = store.getItem("sp_visitor");
        if (!visitor) {
            visitor = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
            store.setItem("sp_visitor", visitor);
        }
        fetch(`${API_BASE}/api/visit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ src: code, visitor })
        }).catch(() => {});
    }
} catch { /* приватный режим */ }
