
const introRoute = {
    id: "murmansk-intro",
    slug: "intro",
    type: "walking",

    title: "Знакомство с Мурманском",

    description:
        "Короткая ознакомительная прогулка по центральной части Мурманска.",

    language: "ru",

    settings: {
        gpsEnabled: true,
        audioAutoplay: false,
        defaultTriggerRadius: 30,
        showAllPoints: true
    },

    points: [
        {
            id: "five-corners",
            order: 1,
            title: "Площадь Пять Углов",

            description:
                "Центральная площадь Мурманска и одно из главных общественных пространств города.",

            coordinates: {
                lat: 68.97067,
                lng: 33.07494
            },

            triggerRadius: 30,

            audio: {
                ru: null,
                zh: null,
                en: null
            }
        },

        {
            id: "intervention-victims",
            order: 2,
            title: "Памятник жертвам интервенции",

            description:
                "Памятник, посвящённый историческим событиям периода иностранной интервенции на Севере России.",

            coordinates: {
                lat: 68.97205,
                lng: 33.07520
            },

            triggerRadius: 30,

            audio: {
                ru: null,
                zh: null,
                en: null
            }
        },

        {
            id: "cod-monument",
            order: 3,
            title: "Памятник треске",

            description:
                "Необычный городской символ, напоминающий о значении рыболовства в истории Мурманска.",

            coordinates: {
                lat: 68.96961,
                lng: 33.07810
            },

            triggerRadius: 30,

            audio: {
                ru: null,
                zh: null,
                en: null
            }
        }
    ]
};

export default introRoute;
