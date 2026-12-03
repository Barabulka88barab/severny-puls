
// =========================================
// СЕВЕРНЫЙ ПУЛЬС
// ОСНОВНОЙ JAVASCRIPT
// =========================================


// Бесплатный ознакомительный маршрут
const freeButton = document.getElementById("free-route");

if (freeButton) {
    freeButton.addEventListener("click", function() {
        window.location.href = "routes/intro.html";
    });
}


// Платный маршрут — пока заглушка
const paidButton = document.getElementById("paid-route");

if (paidButton) {
    paidButton.addEventListener("click", function() {
        alert("Маршрут «Мурманск за 2 часа» скоро появится!");
    });
}


// =========================================
// РЕГИСТРАЦИЯ SERVICE WORKER
// =========================================

if ("serviceWorker" in navigator) {

    window.addEventListener("load", function() {

        navigator.serviceWorker.register("/sw.js")
            .then(function(registration) {
                console.log(
                    "Service Worker зарегистрирован:",
                    registration.scope
                );
            })
            .catch(function(error) {
                console.error(
                    "Ошибка регистрации Service Worker:",
                    error
                );
            });

    });

}


console.log("Северный пульс запущен");
