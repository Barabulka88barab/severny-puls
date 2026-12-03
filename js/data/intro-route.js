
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
                "Центральная площадь города и одно из главных мест встречи в Мурманске.",

            coordinates: {
                lat: 68.9707,
                lng: 33.0749
            },

            triggerRadius: 30,

            audio: {
                ru: null,
                zh: null,
                en: null
            }
        },

        {
            id: "marine-station",
            order: 2,
            title: "Морской вокзал",

            description:
                "Знакомство с морской историей и портовой жизнью Мурманска.",

            coordinates: {
                lat: 68.9700,
                lng: 33.0515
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
                "Необычный городской символ, связанный с историей рыболовства.",

            coordinates: {
                lat: 68.9700,
                lng: 33.0740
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
