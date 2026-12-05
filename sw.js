/* =========================================================
   sw.js – Service Worker de CheckIn Águila
   Integrante 1: estrategias de caché
   Integrante 3: Background Sync (sección al final)
   Sin async/await: solo Promesas.
   ========================================================= */

var VERSION = 'v1';
var CACHE_SHELL = 'shell-' + VERSION;

// App Shell: todo lo necesario para abrir la app sin red
var ARCHIVOS_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/app.js',
  './js/install.js',
  './js/db-helper.js',
  './js/geo-helper.js',
  './js/camera-helper.js',
  './js/geocerca.js',
  './js/rondin.js',
  './js/tickets.js',
  './js/panel.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

/* ---------- INSTALL: precaché del App Shell ---------- */
self.addEventListener('install', function (evento) {
  evento.waitUntil(
    caches.open(CACHE_SHELL)
      .then(function (cache) { return cache.addAll(ARCHIVOS_SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

/* ---------- ACTIVATE: borrar cachés de versiones anteriores ---------- */
self.addEventListener('activate', function (evento) {
  evento.waitUntil(
    caches.keys()
      .then(function (nombres) {
        var viejos = nombres.filter(function (nombre) { return nombre.indexOf(VERSION) === -1; });
        return Promise.all(viejos.map(function (nombre) { return caches.delete(nombre); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

/* ---------- Estrategia: Cache First (App Shell) ---------- */
function cacheFirst(peticion) {
  return caches.match(peticion).then(function (respuestaCache) {
    return respuestaCache || fetch(peticion);
  });
}

/* ---------- FETCH: responder desde la caché ---------- */
self.addEventListener('fetch', function (evento) {
  if (evento.request.method !== 'GET') { return; } // los POST van directo a la red

  evento.respondWith(cacheFirst(evento.request));
});

