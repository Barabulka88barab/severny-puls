const CACHE_NAME = "severny-puls-v21";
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

    // Изображения карточек маршрутов
    "images/murmansk-center-optimized.jpg",
    "images/murmansk-view-optimized.jpg",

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

// Папка, где лежит sw.js, считается корнем приложения.
// Так сайт работает и в корне домена, и в подпапке (например, /pulse/).
const BASE_URL = new URL("./", self.location.href);
const BASE_PATH = BASE_URL.pathname;

// Полные адреса файлов для кеширования
const APP_URLS = APP_FILES.map((file) => new URL(file, BASE_URL).href);

// Быстрый список разрешённых путей
const ALLOWED_PATHS = new Set(APP_URLS.map((href) => new URL(href).pathname));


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

        fetch(request)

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