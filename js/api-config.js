// Единое место для адреса API.
// Локально: http://127.0.0.1:8000. На боевом домене — тот же origin (API проксируется туда же).
// Для другого адреса задайте до загрузки скриптов: <script>window.SP_API_BASE = "https://api.example.com"</script>
export const API_BASE = String(
    window.SP_API_BASE ??
        (["localhost", "127.0.0.1"].includes(window.location.hostname) ? "http://127.0.0.1:8000" : "")
).replace(/\/$/, "");
