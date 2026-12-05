const STORAGE_PREFIX = "severny_puls_progress_v1";

function buildStorageKey(walkId, walkVersion) {
    return `${STORAGE_PREFIX}:${walkId}:v${walkVersion ?? 1}`;
}

function createEmptyStopState() {
    return {
        visitStatus: "not_visited", // "not_visited" | "visited" | "skipped"
        audioListened: false,
        textRead: false,
        arrivalNotified: false,
        innerPoints: {}
    };
}

function createInitialState(walkId, walkVersion, stops = []) {
    const stopsMap = {};
    stops.forEach((stop) => {
        if (stop?.stopId) {
            stopsMap[stop.stopId] = createEmptyStopState();
        }
    });

    return {
        walkId,
        walkVersion: walkVersion ?? 1,
        status: "in_progress",
        startedAt: new Date().toISOString(),
        completedAt: null,
        stops: stopsMap
    };
}

function normalizeState(raw, walkId, walkVersion, stops = []) {
    const base = createInitialState(walkId, walkVersion, stops);
    if (!raw || typeof raw !== "object") {
        return base;
    }

    base.status = raw.status === "completed" ? "completed" : "in_progress";
    base.startedAt = typeof raw.startedAt === "string" ? raw.startedAt : base.startedAt;
    base.completedAt = typeof raw.completedAt === "string" ? raw.completedAt : null;

    const rawStops = raw.stops && typeof raw.stops === "object" ? raw.stops : {};

    stops.forEach((stop) => {
        const stopId = stop?.stopId;
        if (!stopId) {
            return;
        }
        const saved = rawStops[stopId];
        if (!saved || typeof saved !== "object") {
            return;
        }

        const validStatuses = new Set(["not_visited", "visited", "skipped"]);
        base.stops[stopId] = {
            visitStatus: validStatuses.has(saved.visitStatus) ? saved.visitStatus : "not_visited",
            audioListened: Boolean(saved.audioListened),
            textRead: Boolean(saved.textRead),
            arrivalNotified: Boolean(saved.arrivalNotified),
            innerPoints: saved.innerPoints && typeof saved.innerPoints === "object" ? saved.innerPoints : {}
        };
    });

    return base;
}

export class WalkProgressStore {
    constructor({ walkId, walkVersion = 1, stops = [] }) {
        this.walkId = walkId;
        this.walkVersion = walkVersion;
        this.stops = stops;
        this.storageKey = buildStorageKey(walkId, walkVersion);
        this.state = this._load();
    }

    _load() {
        try {
            const rawText = window.localStorage.getItem(this.storageKey);
            if (!rawText) {
                return createInitialState(this.walkId, this.walkVersion, this.stops);
            }
            const parsed = JSON.parse(rawText);
            return normalizeState(parsed, this.walkId, this.walkVersion, this.stops);
        } catch {
            return createInitialState(this.walkId, this.walkVersion, this.stops);
        }
    }

    _save() {
        const allHandled =
            this.stops.length > 0 &&
            this.stops.every((stop) => {
                const st = this.getStopState(stop.stopId);
                return st.visitStatus === "visited" || st.visitStatus === "skipped";
            });

        if (allHandled) {
            this.state.status = "completed";
            if (!this.state.completedAt) {
                this.state.completedAt = new Date().toISOString();
            }
        } else {
            this.state.status = "in_progress";
            this.state.completedAt = null;
        }

        try {
            window.localStorage.setItem(this.storageKey, JSON.stringify(this.state));
        } catch {
            // Игнорируем ограничения хранилища
        }
    }

    getStopState(stopId) {
        if (!this.state.stops[stopId]) {
            this.state.stops[stopId] = createEmptyStopState();
        }
        return this.state.stops[stopId];
    }

    setVisitStatus(stopId, visitStatus) {
        const st = this.getStopState(stopId);
        st.visitStatus = visitStatus;
        this._save();
        return st;
    }

    toggleVisited(stopId) {
        const st = this.getStopState(stopId);
        st.visitStatus = st.visitStatus === "visited" ? "not_visited" : "visited";
        this._save();
        return st;
    }

    markSkipped(stopId) {
        const st = this.getStopState(stopId);
        st.visitStatus = st.visitStatus === "skipped" ? "not_visited" : "skipped";
        this._save();
        return st;
    }

    markTextRead(stopId) {
        const st = this.getStopState(stopId);
        if (!st.textRead) {
            st.textRead = true;
            this._save();
        }
        return st;
    }

    markAudioListened(stopId) {
        const st = this.getStopState(stopId);
        if (!st.audioListened) {
            st.audioListened = true;
            this._save();
        }
        return st;
    }

    markArrivalNotified(stopId) {
        const st = this.getStopState(stopId);
        if (st.arrivalNotified) {
            return false;
        }
        st.arrivalNotified = true;
        this._save();
        return true;
    }

    reset() {
        this.state = createInitialState(this.walkId, this.walkVersion, this.stops);
        this._save();
    }

    getSummary() {
        let visitedCount = 0;
        let skippedCount = 0;

        this.stops.forEach((stop) => {
            const st = this.getStopState(stop.stopId);
            if (st.visitStatus === "visited") {
                visitedCount += 1;
            } else if (st.visitStatus === "skipped") {
                skippedCount += 1;
            }
        });

        return {
            total: this.stops.length,
            visited: visitedCount,
            skipped: skippedCount,
            remaining: Math.max(0, this.stops.length - visitedCount - skippedCount)
        };
    }
}

/**
 * Расстояние между двумя координатами (в метрах) по формуле гаверсинусов.
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
            Math.cos(toRad(lat2)) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

/**
 * Обрезает пройденную часть маршрута позади туриста, возвращая массив точек [lat, lng] впереди.
 * Если турист ушёл дальше 60 м от линии маршрута, возвращает исходную линию целиком.
 */
export function sliceRemainingRoute(routeLatLngs, userLat, userLng) {
    if (!Array.isArray(routeLatLngs) || routeLatLngs.length < 2) {
        return routeLatLngs || [];
    }

    let bestSegIndex = 0;
    let bestProjPoint = routeLatLngs[0];
    let minDistance = Infinity;

    const cosLat = Math.cos((userLat * Math.PI) / 180);

    for (let i = 0; i < routeLatLngs.length - 1; i++) {
        const [aLat, aLng] = routeLatLngs[i];
        const [bLat, bLng] = routeLatLngs[i + 1];

        const ax = aLng * cosLat;
        const ay = aLat;
        const bx = bLng * cosLat;
        const by = bLat;
        const px = userLng * cosLat;
        const py = userLat;

        const dx = bx - ax;
        const dy = by - ay;
        const lenSq = dx * dx + dy * dy;

        let t = 0;
        if (lenSq > 0) {
            t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
            t = Math.max(0, Math.min(1, t));
        }

        const projLat = aLat + t * (bLat - aLat);
        const projLng = aLng + t * (bLng - aLng);
        const dist = calculateDistanceMeters(userLat, userLng, projLat, projLng);

        if (dist < minDistance) {
            minDistance = dist;
            bestSegIndex = i;
            bestProjPoint = [projLat, projLng];
        }
    }

    if (minDistance > 60) {
        return routeLatLngs;
    }

    return [bestProjPoint, ...routeLatLngs.slice(bestSegIndex + 1)];
}