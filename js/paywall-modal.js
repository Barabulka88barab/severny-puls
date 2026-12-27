import { redeemAccessCode, TEST_FREE } from "./access-control.js";
import { API_BASE } from "./api-config.js";

// кнопка, поле, принято, ошибка, заказ машины
const ORDER = {
    ru: ["Купить", "Ваш WeChat / Telegram / телефон", "Заказ №{n} принят. Мы свяжемся с вами по оплате и пришлём код.", "Не удалось отправить заказ. Проверьте контакт и интернет.", "Пройти этот маршрут на машине"],
    en: ["Buy", "Your WeChat / Telegram / phone", "Order #{n} received. We will contact you about payment and send the code.", "Could not send the order. Check the contact and your connection.", "Take this route by car"],
    "zh-CN": ["购买", "您的微信 / Telegram / 电话", "订单 {n} 已收到。我们会联系您付款并发送访问码。", "订单发送失败，请检查联系方式和网络。", "乘车游览这条路线"],
    hi: ["खरीदें", "आपका WeChat / Telegram / फ़ोन", "ऑर्डर {n} मिल गया। भुगतान के लिए हम संपर्क करेंगे और कोड भेजेंगे।", "ऑर्डर नहीं भेजा जा सका। संपर्क और इंटरनेट जाँचें।", "यह मार्ग कार से घूमें"]
};

function orderBlock(slug) {
    let lang = "ru";
    try { lang = window.localStorage.getItem("sp_lang") || "ru"; } catch { /* noop */ }
    const [buy, hint, done, fail, car] = ORDER[lang] || ORDER.ru;
    const box = el("div", "display:grid;gap:8px;margin-bottom:12px;");
    const css = "min-height:44px;width:100%;box-sizing:border-box;padding:8px 12px;border-radius:12px;border:1px solid rgba(255,255,255,0.3);color:#fff;font-size:15px;";
    const channel = el("select", css + "background:#0b2440;");
    [["wechat", "WeChat"], ["telegram", "Telegram"], ["phone", "Phone"]].forEach(([v, n]) => {
        const o = el("option", "", n); o.value = v; channel.appendChild(o);
    });
    const contact = el("input", css + "background:rgba(5,18,34,0.7);");
    contact.placeholder = hint;
    contact.maxLength = 128;
    const button = el("button", css + "background:#1968d1;font-weight:700;cursor:pointer;", buy);
    button.type = "button";
    const note = el("div", "font-size:13px;line-height:1.4;");
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    button.addEventListener("click", async () => {
        button.disabled = true;
        try {
            const res = await fetch(`${API_BASE}/api/orders`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ walk_slug: slug, contact_channel: channel.value, contact_value: contact.value.trim(), lang, client_request_id: requestId, src: window.localStorage.getItem("sp_src") })
            });
            if (!res.ok) throw new Error(String(res.status));
            note.textContent = done.replace("{n}", (await res.json()).id);
        } catch {
            note.textContent = fail;
            button.disabled = false;
        }
    });
    box.append(channel, contact, button, note);
    if (slug === "murmansk-2h") {
        const link = el("a", "color:#8fd8ff;text-align:center;font-size:14px;", car);
        link.href = "../index.html?ride=walk2h";
        box.appendChild(link);
    }
    return box;
}

let activeOverlay = null;
let onEscapeHandler = null;

const TEXTS = {
    ru: {
        badge: "ПЛАТНЫЙ МАРШРУТ · АУДИОГИД И КАРТА",
        desc: "Откроет все точки маршрута, описания, фотогалерею, карту с треком и GPS-подсказки.",
        price: (p) => `Стоимость доступа: ${p} ₽`,
        how: "Получите код доступа у гида, водителя или напишите нам — затем введите его ниже.",
        placeholder: "Код доступа",
        apply: "Открыть",
        close: "Закрыть",
        invalid: "Код недействителен или срок доступа истёк",
        rate: "Слишком много попыток. Повторите чуть позже.",
        network: "Нет связи с сервером. Проверьте интернет и повторите."
    },
    en: {
        badge: "PAID ROUTE · AUDIO GUIDE AND MAP",
        desc: "Unlocks every stop, descriptions, the photo gallery, the route map and GPS hints.",
        price: (p) => `Access price: ${p} ₽`,
        how: "Get an access code from your guide or driver, or message us — then enter it below.",
        placeholder: "Access code",
        apply: "Unlock",
        close: "Close",
        invalid: "The code is invalid or the access has expired",
        rate: "Too many attempts. Please try again later.",
        network: "Cannot reach the server. Check your connection and try again."
    },
    "zh-CN": {
        badge: "付费路线 · 语音导览与地图",
        desc: "解锁全部站点、介绍、照片、路线地图和 GPS 提示。",
        price: (p) => `访问价格：${p} ₽`,
        how: "请向导游或司机索取访问码，或联系我们，然后在下方输入。",
        placeholder: "访问码",
        apply: "解锁",
        close: "关闭",
        invalid: "访问码无效或已过期",
        rate: "尝试次数过多，请稍后再试。",
        network: "无法连接服务器，请检查网络后重试。"
    },
    hi: {
        badge: "सशुल्क मार्ग · ऑडियो गाइड और मानचित्र",
        desc: "सभी पड़ाव, विवरण, फ़ोटो गैलरी, मार्ग का नक्शा और GPS संकेत खोलता है।",
        price: (p) => `एक्सेस की कीमत: ${p} ₽`,
        how: "अपने गाइड या ड्राइवर से एक्सेस कोड लें या हमें लिखें — फिर नीचे दर्ज करें।",
        placeholder: "एक्सेस कोड",
        apply: "खोलें",
        close: "बंद करें",
        invalid: "कोड अमान्य है या एक्सेस की अवधि समाप्त हो चुकी है",
        rate: "बहुत अधिक प्रयास। कृपया थोड़ी देर बाद फिर कोशिश करें।",
        network: "सर्वर से संपर्क नहीं हो पा रहा। इंटरनेट जाँचकर फिर कोशिश करें।"
    }
};

function currentTexts() {
    let lang = "ru";
    try {
        lang = window.localStorage.getItem("sp_lang") || "ru";
    } catch {
        // noop
    }
    return TEXTS[lang] || TEXTS.ru;
}

function closeModal() {
    if (activeOverlay && activeOverlay.parentNode) {
        activeOverlay.parentNode.removeChild(activeOverlay);
    }
    activeOverlay = null;
    if (onEscapeHandler) {
        document.removeEventListener("keydown", onEscapeHandler);
        onEscapeHandler = null;
    }
}

function el(tag, css, text) {
    const node = document.createElement(tag);
    if (css) node.style.cssText = css;
    if (text !== undefined) node.textContent = text;
    return node;
}

/**
 * Окно «платный маршрут»: цена и поле для кода доступа. Код проверяет сервер.
 * Кнопки «оплатить» здесь нет намеренно: оплата не подключена, а разблокировка без проверки
 * превращала платный маршрут в бесплатный.
 */
export function openPaywallModal({ slug, title, priceRub = 500, onUnlocked }) {
    closeModal();
    const t = currentTexts();
    const priceValue = TEST_FREE ? 0 : Number.isFinite(Number(priceRub)) && Number(priceRub) > 0 ? Number(priceRub) : 500;

    const overlay = el(
        "div",
        "position:fixed;inset:0;z-index:9900;display:flex;align-items:center;justify-content:center;padding:16px;" +
            "background:rgba(3,14,29,0.82);backdrop-filter:blur(18px)"
    );
    overlay.className = "sp-paywall-backdrop";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");

    const card = el(
        "div",
        "position:relative;width:100%;max-width:420px;padding:24px 20px;border-radius:24px;" +
            "background:linear-gradient(155deg,rgba(24,72,122,0.94),rgba(9,28,50,0.96));" +
            "border:1px solid rgba(155,224,255,0.42);color:#ffffff;box-shadow:0 20px 50px rgba(0,0,0,0.5)"
    );

    const badge = el("div", "font-size:11px;font-weight:700;letter-spacing:1.2px;color:#8fd8ff;margin-bottom:8px;", t.badge);
    const heading = el("h2", "margin:0 0 8px;font-size:22px;line-height:1.25;", title || slug);
    const desc = el("p", "margin:0 0 14px;font-size:14px;line-height:1.45;color:#d6ecff;", t.desc);
    const priceBox = el(
        "div",
        "padding:10px 14px;border-radius:14px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.18);" +
            "font-size:15px;font-weight:700;margin-bottom:12px;",
        t.price(priceValue)
    );
    const how = el("p", "margin:0 0 10px;font-size:13px;line-height:1.45;color:#d6ecff;", t.how);

    const row = el("div", "display:flex;gap:8px;margin-bottom:10px;");
    const input = el(
        "input",
        "flex:1;min-width:0;min-height:44px;padding:8px 12px;border-radius:12px;border:1px solid rgba(255,255,255,0.25);" +
            "background:rgba(5,18,34,0.7);color:#ffffff;font-size:15px"
    );
    input.type = "text";
    input.maxLength = 64;
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.placeholder = t.placeholder;
    const applyBtn = el(
        "button",
        "min-height:44px;padding:0 16px;border-radius:12px;border:1px solid #9ad9ff;" +
            "background:linear-gradient(135deg,#56beff,#1968d1);color:#ffffff;font-size:14px;font-weight:700;cursor:pointer",
        t.apply
    );
    applyBtn.type = "button";
    row.append(input, applyBtn);

    const feedback = el("div", "min-height:18px;font-size:12px;color:#ffb8b8;margin-bottom:10px;");
    feedback.setAttribute("role", "status");

    const closeBtn = el(
        "button",
        "width:100%;min-height:40px;border-radius:12px;border:1px solid rgba(255,255,255,0.22);background:transparent;" +
            "color:#d9eeff;font-size:13px;cursor:pointer",
        t.close
    );
    closeBtn.type = "button";

    let busy = false;
    const submit = async () => {
        if (busy) return;
        busy = true;
        applyBtn.disabled = true;
        feedback.textContent = "";
        const res = await redeemAccessCode(slug, input.value);
        busy = false;
        applyBtn.disabled = false;
        if (!res.ok) {
            feedback.textContent = t[res.reason] || t.invalid;
            return;
        }
        closeModal();
        if (typeof onUnlocked === "function") {
            onUnlocked();
        }
    };
    applyBtn.addEventListener("click", submit);
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") submit();
    });
    closeBtn.addEventListener("click", closeModal);
    overlay.addEventListener("click", (e) => {
        if (e.target === overlay) closeModal();
    });
    onEscapeHandler = (e) => {
        if (e.key === "Escape") closeModal();
    };
    document.addEventListener("keydown", onEscapeHandler);

    card.style.maxHeight = "92vh";
    card.style.overflowY = "auto";
    card.append(badge, heading, desc, priceBox, orderBlock(slug), how, row, feedback, closeBtn);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    activeOverlay = overlay;
}
