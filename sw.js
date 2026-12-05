/* =========================================================
   sw.js – Service Worker de CheckIn Águila
   Integrante 1: estrategias de caché
   Integrante 3: Background Sync (sección al final)
   Sin async/await: solo Promesas.
   ========================================================= */

var VERSION = 'v1';
var CACHE_SHELL = 'shell-' + VERSION;
var CACHE_DATOS = 'datos-' + VERSION;   // rutas, puntos, checklists, inspectores

var TTL_DATOS = 24 * 60 * 60 * 1000;    // 24 horas en milisegundos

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

/* ---------- Estrategia: Cache First con TTL (catálogos) ----------
   Guardamos la respuesta con una cabecera extra "x-sw-timestamp"
   que indica cuándo se guardó. Si ya pasaron 24 h, pedimos a la red;
   si no hay red, usamos la copia vieja para no detener el rondín.
   Las cabeceras de una respuesta de red no se pueden modificar,
   por eso creamos una respuesta nueva con el mismo cuerpo. */
function guardarConFecha(peticion, respuesta) {
  var cabeceras = new Headers(respuesta.headers);
  cabeceras.set('x-sw-timestamp', Date.now());
  var respuestaConFecha = new Response(respuesta.body, { status: respuesta.status, headers: cabeceras });

  return caches.open(CACHE_DATOS)
    .then(function (cache) { return cache.put(peticion, respuestaConFecha.clone()); })
    .then(function () { return respuestaConFecha; });
}

function estaVencida(respuesta) {
  var guardadaEn = Number(respuesta.headers.get('x-sw-timestamp'));
  return Date.now() - guardadaEn > TTL_DATOS;
}

function cacheFirstConTTL(peticion) {
  return caches.match(peticion).then(function (respuestaCache) {
    if (respuestaCache && !estaVencida(respuestaCache)) {
      return respuestaCache;                          // fresca: la usamos
    }
    return fetch(peticion)
      .then(function (respuestaRed) { return guardarConFecha(peticion, respuestaRed); })
      .catch(function () { return respuestaCache; }); // sin red: usamos la vieja
  });
}

/* ---------- FETCH: elegir estrategia según la URL ---------- */
var URLS_CATALOGOS = ['rutas.json', 'puntos.json', 'inspectores.json'];

function esCatalogo(url) {
  return URLS_CATALOGOS.some(function (archivo) { return url.indexOf('/api/' + archivo) !== -1; });
}

self.addEventListener('fetch', function (evento) {
  if (evento.request.method !== 'GET') { return; } // los POST van directo a la red

  var url = evento.request.url;

  if (esCatalogo(url)) {
    evento.respondWith(cacheFirstConTTL(evento.request));
  } else {
    evento.respondWith(cacheFirst(evento.request));
  }
});

