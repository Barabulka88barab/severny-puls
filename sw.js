
const CACHE_NAME = "severny-puls-v2";

const APP_FILES = [
    "/",
    "/index.html",
    "/manifest.json",
    "/css/style.css",
    "/js/app.js",
    "/images/murmansk-center-optimized.jpg",
    "/images/murmansk-view-optimized.jpg",
    "/images/icons/severny_puls_icon_192x192.png",
    "/images/icons/severny_puls_icon_512x512.png"
];

// Установка Service Worker
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_FILES))
            .then(() => self.skipWaiting())
    );
});

// Активация и очистка старого кеша
self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            )
        ).then(() => self.clients.claim())
    );
});

// Сеть в приоритете, кеш при отсутствии интернета
self.addEventListener("fetch", (event) => {
    const request = event.request;

    if (request.method !== "GET") return;

    const url = new URL(request.url);

    // Не перехватываем внешние запросы
    if (url.origin !== self.location.origin) return;

    // Не вмешиваемся в потоковую загрузку видео
    if (
        request.headers.has("range") ||
        url.pathname.endsWith(".mp4")
    ) {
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

                    await cache.put(
                        request,
                        response.clone()
                    );
                }

                return response;
            })
            .catch(async () => {
                const cached = await caches.match(request);

                if (cached) return cached;

                if (request.mode === "navigate") {
                    return (
                        await caches.match("/index.html")
                    ) || Response.error();
                }

                return Response.error();
            })
    );
});
