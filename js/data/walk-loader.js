import { PAYWALL_DISABLED, fetchPaidJson, fetchPaidAudioUrl } from "../access-control.js";

const ROOT_FROM_MODULE = "../../";

const SUPPORTED_LANGUAGES = ["ru", "en", "zh-CN", "hi"];
const VALID_CONTENT_STATUSES = new Set(["none", "planned", "ready"]);

function projectUrl(path) {
    return new URL(ROOT_FROM_MODULE + path, import.meta.url);
}

async function readJson(path) {
    const response = await fetch(projectUrl(path));

    if (!response.ok) {
        throw new Error(`Не удалось загрузить ${path}: HTTP ${response.status}`);
    }

    return response.json();
}

function resolveLocalizedText(field, lang) {
    if (!field || typeof field !== "object") {
        return "";
    }

    if (typeof field[lang] === "string" && field[lang].trim() !== "") {
        return field[lang];
    }

    return field.ru || "";
}

function resolveLocalizedContentBlock(block, lang) {
    if (!block || typeof block !== "object") {
        return { status: "none", content: null, src: null, version: 1 };
    }

    const entry = block[lang];
    if (entry && typeof entry === "object") {
        const status = VALID_CONTENT_STATUSES.has(entry.status) ? entry.status : "none";
        return {
            status,
            content: entry.content ?? null,
            src: entry.src ?? null,
            version: entry.version ?? 1
        };
    }

    return { status: "none", content: null, src: null, version: 1 };
}

function normalizePhotos(photos = []) {
    if (!Array.isArray(photos)) {
        return [];
    }

    return [...photos]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((photo) => {
            if (typeof photo === "string") {
                return photo;
            }
            return photo.src;
        })
        .filter(Boolean);
}

/**
 * Загружает прогулку по slug из каталога, Place-файлов и геометрии сегментов.
 * Stop может переопределять только fullText и audio; Place нельзя повторять в одном Walk.
 */
export async function loadWalk(slug, lang = "ru") {
    const activeLang = SUPPORTED_LANGUAGES.includes(lang) ? lang : "ru";
    const catalog = await readJson("data/catalog/walks.json");

    const walkEntry = catalog.walks?.find((item) => item.slug === slug);

    if (!walkEntry) {
        throw new Error(`Прогулка "${slug}" отсутствует в каталоге.`);
    }

    if (!walkEntry.dataPath) {
        throw new Error(`Для прогулки "${slug}" ещё не подготовлены данные маршрута.`);
    }

    if (walkEntry.status !== "published") {
        throw new Error(`Прогулка "${slug}" ещё не опубликована.`);
    }

    // Платные прогулки читаются через API по коду доступа (файлы лежат на сервере в paid/<slug>/,
    // повторяя пути проекта). Бесплатные — обычными статическими файлами.
    const isPaid = walkEntry.accessType === "paid" && !PAYWALL_DISABLED;
    const read = (path) => (isPaid ? fetchPaidJson(slug, path) : readJson(path));

    const walk = await read(walkEntry.dataPath);

    if (!Array.isArray(walk.stops) || walk.stops.length === 0) {
        throw new Error(`В прогулке "${slug}" нет остановок.`);
    }

    const sortedStops = [...walk.stops].sort((a, b) => a.order - b.order);
    const placeIds = [...new Set(sortedStops.map((stop) => stop.placeId).filter(Boolean))];

    const places = new Map();
    await Promise.all(
        placeIds.map(async (placeId) => {
            const placeFileName = placeId.replace(/^place-/, "");
            const placeData = await read(`data/places/${placeFileName}.json`);
            places.set(placeData.placeId || placeId, placeData);
        })
    );

    const usedPlaceIds = new Set();
    const defaultRadius =
        walk.settings?.defaultTriggerRadius ??
        walk.settings?.defaultGpsRadius ??
        100;

    const points = sortedStops.map((stop) => {
        if (!stop.stopId || !stop.placeId) {
            throw new Error(`У остановки в прогулке "${slug}" отсутствуют stopId или placeId.`);
        }

        if (usedPlaceIds.has(stop.placeId)) {
            throw new Error(
                `Place "${stop.placeId}" повторяется в прогулке "${slug}".`
            );
        }

        usedPlaceIds.add(stop.placeId);

        const place = places.get(stop.placeId);
        if (!place) {
            throw new Error(
                `Для Stop "${stop.stopId}" не найден Place "${stop.placeId}".`
            );
        }

        const resolvedTextBlock =
            stop.overrideText && typeof stop.overrideText === "object"
                ? resolveLocalizedContentBlock(stop.overrideText, activeLang)
                : resolveLocalizedContentBlock(place.fullText, activeLang);

        const resolvedAudioBlock =
            stop.overrideAudio && typeof stop.overrideAudio === "object"
                ? resolveLocalizedContentBlock(stop.overrideAudio, activeLang)
                : resolveLocalizedContentBlock(place.audio, activeLang);

        return {
            id: place.placeId,
            stopId: stop.stopId,
            placeId: place.placeId,
            order: stop.order,
            title: resolveLocalizedText(place.title, activeLang),
            description: resolveLocalizedText(place.shortDescription, activeLang),
            coordinates: place.coordinates,
            triggerRadius: stop.triggerRadius ?? stop.gpsRadius ?? defaultRadius,
            hasInnerPoints: Boolean(stop.hasInnerPoints),
            innerPoints: Array.isArray(place.innerPoints) ? place.innerPoints : [],
            photos: normalizePhotos(place.photos),
            photoItems: Array.isArray(place.photos) ? place.photos : [],
            fullTextBlock: resolvedTextBlock,
            fullText: resolvedTextBlock.status === "ready" ? resolvedTextBlock.content : null,
            audioBlock: resolvedAudioBlock,
            audio: resolvedAudioBlock.status === "ready" ? resolvedAudioBlock.src : null,
            // платная дорожка скачивается с кодом доступа и сохраняется в телефоне
            audioLoader: isPaid && resolvedAudioBlock.status === "ready" && resolvedAudioBlock.src
                ? () => fetchPaidAudioUrl(slug, resolvedAudioBlock.src)
                : null
        };
    });

    const segments = Array.isArray(walk.segments) ? walk.segments : [];
    const firstSegment = segments[0] || null;
    let routeGeometry = null;

    if (firstSegment?.geometryRef) {
        routeGeometry = await read(firstSegment.geometryRef);
    }

    return {
        ...walk,
        walkVersion: walk.walkVersion ?? walkEntry.walkVersion ?? 1,
        title: resolveLocalizedText(walk.title, activeLang),
        description: resolveLocalizedText(walk.shortDescription || walkEntry.shortDescription, activeLang),
        points,
        routeGeometry,
        segments
    };
}