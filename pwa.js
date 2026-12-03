/* Registro del service worker de Aletheia Codex. */
if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
        navigator.serviceWorker.register('/aletheia-codex/sw.js').catch(function (error) {
            console.error('service worker:', error);
        });
    });
}
