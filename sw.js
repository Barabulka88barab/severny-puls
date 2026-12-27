const CACHE_NAME = "severny-puls-v35";
const CACHE_PREFIX = "severny-puls-";
const TILE_REL_PREFIXES = [
    "tiles/murmansk/",
    "tiles/murmansk-en/"
];

// Только заранее разрешённые статические файлы.
// API, персональные данные, платный контент и видео сюда не добавлять.

const APP_FILES = [
    "./",
    "index.html",
    "manifest.json",

    // Основные стили и скрипты
    "css/style.css",
    "css/home-map.css",
    "js/app.js",
    "js/i18n.js",
    "js/walk-progress.js",
    "js/data/walk-loader.js",
    "js/home-map.js",
    "js/access-control.js",
    "js/api-config.js",
    "js/paywall-modal.js",
    "toilets/murmansk_poi_severny_puls.js",

    // Словари локализации
    "data/locales/ru.json",
    "data/locales/en.json",
    "data/locales/zh-CN.json",
    "data/locales/hi.json",

    // Каталог, данные прогулки и библиотека Place
    "data/catalog/walks.json",
    "data/walks/intro/walk.json",
    "data/places/five-corners.json",
    "data/places/intervention-victims.json",
    "data/places/cod-monument.json",

    // Страница бесплатной прогулки
    "routes/intro.html",
    "js/source.js",

    // Сохранённая геометрия пешеходного маршрута
    "routes/data/intro-route.geojson",

    // Локальная библиотека Leaflet
    "vendor/leaflet/leaflet.css",
    "vendor/leaflet/leaflet.js",

    // Изображения Leaflet
    "vendor/leaflet/images/layers.png",
    "vendor/leaflet/images/layers-2x.png",
    "vendor/leaflet/images/marker-icon.png",
    "vendor/leaflet/images/marker-icon-2x.png",
    "vendor/leaflet/images/marker-shadow.png",

    // Изображения карточек маршрутов и спецблоков
    "images/murmansk-center-optimized.jpg",
    "images/murmansk-view-optimized.jpg",
    "images/lenin.jpg",
    "images/gastro-walk.jpg",
    "images/ice-floating.jpg",

    // Фотографии точек бесплатной прогулки
    "images/points/five-corners/5conersmain.jpg",
    "images/points/five-corners/5conerarctikaold.jpg",
    "images/points/five-corners/5conersold.jpg",
    "images/points/five-corners/5conersview.jpg",
    "images/points/intervention-victims/pzimain.jpg",
    "images/points/intervention-victims/pziold.jpg",
    "images/points/intervention-victims/pziview.jpg",
    "images/points/cod-monument/treskamain.jpg",
    "images/points/cod-monument/treskaipalo.jpg",

    // Флаги переключателя языка на странице прогулки
    "icons/ru.png",
    "icons/en.png",
    "icons/zh-cn.png",
    "icons/hi.png",

    // Иконки приложения
    "images/icons/severny_puls_icon_192x192.png",
    "images/icons/severny_puls_icon_512x512.png"
];

// Сеть в приоритете, но без бесконечного ожидания: на слабом мобильном интернете через NETWORK_TIMEOUT_MS
// берём копию из кеша, а не держим пустую страницу.
const NETWORK_TIMEOUT_MS = 5000;

function fetchWithTimeout(request, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

// Папка, где лежит sw.js, считается корнем приложения.
// Так сайт работает и в корне домена, и в подпапке (например, /pulse/).
const BASE_URL = new URL("./", self.location.href);
const BASE_PATH = BASE_URL.pathname;

// Полные адреса файлов для кеширования
const APP_URLS = APP_FILES.map((file) => new URL(file, BASE_URL).href);

// Быстрый список разрешённых путей
const ALLOWED_PATHS = new Set(APP_URLS.map((href) => new URL(href).pathname));


// Аудио бесплатной прогулки: кешируется по запросу страницы, не при установке
const FREE_AUDIO_PATHS = new Set([
    "audio/ch5con.mp3",
    "audio/chinter.mp3",
    "audio/chcod.mp3",
    "audio/hi5con.mp3",
    "audio/hiinter.mp3",
    "audio/ru5con.mp3",
    "audio/ruinter.mp3",
    "audio/rucod.mp3",
    "audio/en5con.mp3",
    "audio/eninter.mp3",
    "audio/encod.mp3",
    "audio/hicod.mp3"
].map((file) => new URL(file, BASE_URL).pathname));

// Тайлы карты вокруг бесплатной прогулки (чуть шире самого маршрута)
const FREE_WALK_AREA = { south: 68.967, north: 68.975, west: 33.066, east: 33.086 };

function freeWalkTiles() {
    const urls = [];
    for (let z = 14; z <= 15; z++) {
        const n = 2 ** z;
        const toX = (lng) => Math.floor((lng + 180) / 360 * n);
        const toY = (lat) => {
            const rad = lat * Math.PI / 180;
            return Math.floor((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2 * n);
        };
        for (let x = toX(FREE_WALK_AREA.west); x <= toX(FREE_WALK_AREA.east); x++) {
            for (let y = toY(FREE_WALK_AREA.north); y <= toY(FREE_WALK_AREA.south); y++) {
                for (const prefix of TILE_REL_PREFIXES) {
                    urls.push(new URL(`${prefix}${z}/${x}/${y}.png`, BASE_URL).pathname);
                }
            }
        }
    }
    return urls;
}

// Докачиваем только то, чего ещё нет; сбой одного файла не отменяет остальные
async function warmOffline(audioUrls) {
    const cache = await caches.open(CACHE_NAME);
    const audio = audioUrls
        .map((href) => new URL(href).pathname)
        .filter((path) => FREE_AUDIO_PATHS.has(path));

    for (const path of [...freeWalkTiles(), ...audio]) {
        try {
            if (!(await cache.match(path))) {
                await cache.add(path);
            }
        } catch (_) {
            // Нет сети или файла: попробуем при следующем открытии
        }
    }
}

self.addEventListener("message", (event) => {
    if (event.data?.type === "warm-offline" && Array.isArray(event.data.audio)) {
        event.waitUntil(warmOffline(event.data.audio));
    }
});

// Плеер запрашивает аудио частями (Range): режем нужный кусок из полного файла в кеше
async function serveAudio(request, path) {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(path);

    if (!cached) {
        return fetch(request);
    }

    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
    if (!range) {
        return cached;
    }

    const blob = await cached.blob();
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;

    if (start > end) {
        return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${blob.size}` }
        });
    }

    return new Response(blob.slice(start, end + 1), {
        status: 206,
        headers: {
            "Content-Type": "audio/mpeg",
            "Content-Length": String(end - start + 1),
            "Content-Range": `bytes ${start}-${end}/${blob.size}`,
            "Accept-Ranges": "bytes"
        }
    });
}


// =====================================
// 1. УСТАНОВКА SERVICE WORKER
// =====================================

self.addEventListener("install", (event) => {

    event.waitUntil(

        caches.open(CACHE_NAME)

            .then((cache) => {

                return cache.addAll(APP_URLS);

            })

            .then(() => {

                return self.skipWaiting();

            })

    );

});


// =====================================
// 2. АКТИВАЦИЯ И ОЧИСТКА СТАРЫХ КЕШЕЙ
// =====================================

self.addEventListener("activate", (event) => {

    event.waitUntil(

        caches.keys()

            .then((cacheNames) => {

                const oldCaches = cacheNames.filter((name) => {

                    return (
                        name.startsWith(CACHE_PREFIX) &&
                        name !== CACHE_NAME
                    );

                });

                return Promise.all(

                    oldCaches.map((name) => {

                        return caches.delete(name);

                    })

                );

            })

            .then(() => {

                return self.clients.claim();

            })

    );

});


// =====================================
// 3. ОБРАБОТКА ЗАПРОСОВ
// =====================================

self.addEventListener("fetch", (event) => {

    const request = event.request;

    // Не обрабатываем POST, PUT, DELETE и другие методы
    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);

    // Не обрабатываем внешние запросы:
    // OpenStreetMap, Valhalla и другие сервисы
    if (url.origin !== self.location.origin) {
        return;
    }

    if (FREE_AUDIO_PATHS.has(url.pathname)) {
        event.respondWith(serveAudio(request, url.pathname));
        return;
    }

    // Не обрабатываем потоковое видео
    if (
        request.headers.has("range") ||
        url.pathname.endsWith(".mp4")
    ) {
        return;
    }

    const isMapTile =
        url.pathname.endsWith(".png") &&
        TILE_REL_PREFIXES.some((prefix) =>
            url.pathname.startsWith(BASE_PATH + prefix)
        );

    // Проверяем точное совпадение пути с белым списком или тайлы карты
    if (!ALLOWED_PATHS.has(url.pathname) && !isMapTile) {
        // остальное берём из сети, а без неё — из сохранённого после покупки
        if (!url.pathname.includes("/api/")) {
            event.respondWith(
                fetch(request).catch(async () =>
                    (await (await caches.open("sp-offline-v1")).match(url.pathname)) || Response.error()
                )
            );
        }
        return;
    }

    // Для тайлов карты используем cache-first: быстро и надёжно в офлайне
    if (isMapTile) {
        event.respondWith(

            caches.open(CACHE_NAME).then(async (cache) => {

                const cached = await cache.match(url.pathname);

                if (cached) {
                    return cached;
                }

                try {

                    const response = await fetch(request);

                    if (
                        response.ok &&
                        response.status === 200 &&
                        response.type === "basic"
                    ) {

                        await cache.put(
                            url.pathname,
                            response.clone()
                        );

                    }

                    return response;

                } catch (_) {

                    return Response.error();

                }

            })

        );
        return;
    }

    event.respondWith(

        fetchWithTimeout(request, NETWORK_TIMEOUT_MS)

            .then(async (response) => {

                // Сохраняем только полные успешные ответы
                if (
                    response.ok &&
                    response.status === 200 &&
                    response.type === "basic"
                ) {

                    const cache = await caches.open(CACHE_NAME);

                    // Используем чистый путь без query-параметров
                    await cache.put(
                        url.pathname,
                        response.clone()
                    );

                }

                return response;

            })

            .catch(async () => {

                // При отсутствии сети ищем только разрешённый файл
                const cache = await caches.open(CACHE_NAME);

                const cached = await cache.match(url.pathname);

                if (cached) {
                    return cached;
                }

                // Для главной страницы используем запасной вариант
                if (
                    request.mode === "navigate" &&
                    (
                        url.pathname === BASE_PATH ||
                        url.pathname === BASE_PATH + "index.html"
                    )
                ) {

                    const fallback = await cache.match(BASE_PATH + "index.html");

                    if (fallback) {
                        return fallback;
                    }

                }

                return Response.error();

            })

    );

});