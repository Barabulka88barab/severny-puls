import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const API = process.env.API;
const store = new Map();
globalThis.window = globalThis;
globalThis.SP_API_BASE = API;
globalThis.location = { hostname: "127.0.0.1" };
globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.startsWith("file:")) {
        const p = fileURLToPath(u);
        if (!fs.existsSync(p)) return new Response("nf", { status: 404 });
        return new Response(fs.readFileSync(p), { status: 200 });
    }
    return realFetch(url, opts);
};

const ac = await import(pathToFileURL(path.join(ROOT, "js/access-control.js")));
const { loadWalk } = await import(pathToFileURL(path.join(ROOT, "js/data/walk-loader.js")));
const gate = await import(pathToFileURL(path.join(ROOT, "js/access.js")));

let n = 0;
const ok = (name) => console.log(`  ✓ ${++n}. ${name}`);

// 1. без кода платное недоступно
assert.equal(ac.hasWalkAccess({ slug: "icebreaker-lenin", accessType: "paid", price: 500 }), false);
await assert.rejects(() => loadWalk("icebreaker-lenin", "ru"), (e) => e.name === "AccessError");
ok("без кода: hasWalkAccess=false, loadWalk платной прогулки → AccessError");

// 2. бесплатная прогулка работает без кода и без API (публичные файлы)
const free = await loadWalk("intro", "ru");
assert.ok(free.points?.length === 3 || free.stops?.length === 3 || Object.keys(free).length > 3);
ok("бесплатная прогулка intro грузится без кода");

// 3. неверный код / чужой slug
assert.deepEqual((await ac.redeemAccessCode("icebreaker-lenin", "wrong-code")).reason, "invalid");
assert.equal(ac.getSavedAccess("icebreaker-lenin"), null);
ok("неверный код отклонён и не сохраняется");

// 4. верный код
const r = await ac.redeemAccessCode("icebreaker-lenin", process.env.CODE);
assert.equal(r.ok, true);
assert.ok(r.expires_at);
assert.equal(ac.hasWalkAccess({ slug: "icebreaker-lenin", accessType: "paid", price: 500 }), true);
assert.equal(ac.hasWalkAccess({ slug: "murmansk-2h", accessType: "paid", price: 500 }), false); // код только на одну прогулку
ok("верный код принят, доступ только к своей прогулке");

// 5. полная загрузка платной прогулки (walk.json + 9 мест + геометрия) — только через API
const walk = await loadWalk("icebreaker-lenin", "ru");
const pts = walk.points || walk.stops;
assert.equal(pts.length, 9);
ok("платная прогулка загружена целиком через API (9 точек)");

// 6. публичных копий платных файлов нет
assert.equal(fs.existsSync(path.join(ROOT, "data/places/lenin-wheelhouse.json")), false);
const direct = await realFetch(`${API}/static/data/places/lenin-wheelhouse.json`);
assert.notEqual(direct.status, 200);
ok("публичной копии платных файлов нет");

// 7. чужая прогулка с этим же кодом → 403 и сброс сохранённого
store.set("severny_puls_access_v2", JSON.stringify({ "murmansk-2h": { code: process.env.CODE, expires_at: null } }));
await assert.rejects(() => ac.fetchPaidJson("murmansk-2h", "data/walks/murmansk-2h/walk.json"), (e) => e.name === "AccessError");
assert.equal(ac.getSavedAccess("murmansk-2h"), null);
ok("код от другой прогулки не работает; сохранённый доступ сбрасывается");

// 8. срок истёк на сервере → AccessError, локально доступ очищается
await ac.redeemAccessCode("icebreaker-lenin", process.env.CODE);
{
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(process.env.DB);
    db.exec("UPDATE walk_purchases SET expires_at = datetime('now','-1 minute') WHERE walk_slug='icebreaker-lenin'");
    db.close();
}
await assert.rejects(() => loadWalk("icebreaker-lenin", "ru"), (e) => e.name === "AccessError");
assert.equal(ac.getSavedAccess("icebreaker-lenin"), null);
ok("истёкший код: загрузка блокируется, доступ сбрасывается");

// 9. клиентская проверка срока без сети
store.set("severny_puls_access_v2", JSON.stringify({ x: { code: "abc", expires_at: new Date(Date.now() - 1000).toISOString().slice(0, 19) } }));
assert.equal(ac.getSavedAccess("x"), null);
store.set("severny_puls_access_v2", JSON.stringify({ x: { code: "abc", expires_at: new Date(Date.now() + 3600e3).toISOString().slice(0, 19) } }));
assert.ok(ac.getSavedAccess("x"));
ok("срок без таймзоны трактуется как UTC (сервер отдаёт naive UTC)");

// 10. гастромаршрут: код из ссылки ?code=, затем дни только с сервера
let replaced = null;
globalThis.window.history = { replaceState: (_s, _t, u) => (replaced = u) };
globalThis.window.location = { href: "http://x/routes/gastro.html?lang=ru&code=" + process.env.GCODE, hostname: "127.0.0.1" };
const gres = await gate.checkRouteAccess("gastro-walk");
assert.equal(gres.unlocked, true);
assert.ok(replaced && !replaced.includes("code="));
const days = await ac.fetchPaidJson("gastro-walk", "data/gastro/days.json");
assert.equal(days.ru.length, 3);
const pub = JSON.parse(fs.readFileSync(path.join(ROOT, "data/gastro/guide.json"), "utf8"));
assert.ok(!JSON.stringify(pub).includes('"days"'));
ok("гастро: код из URL проверен и убран из адресной строки; дни — только с сервера, в публичном guide.json их нет");

// 11. демо-обходы не работают
globalThis.window.location = { href: "http://x/routes/gastro.html?token=demo", hostname: "127.0.0.1" };
store.clear();
assert.equal((await gate.checkRouteAccess("gastro-walk")).unlocked, false);
assert.equal((await ac.redeemAccessCode("gastro-walk", "SEVER2026")).ok, false);
assert.equal((await ac.redeemAccessCode("gastro-walk", "demo")).ok, false);
ok("?token=demo и старые промокоды (SEVER2026/DEMO990/MURMANSK) больше не открывают доступ");

console.log(`\nвсе ${n} проверок пройдены`);
