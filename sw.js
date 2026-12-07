/* =========================================================
   sw.js – Service Worker de CheckIn Águila
   Integrante 1: estrategias de caché
   Integrante 3: Background Sync (sección al final)
   Sin async/await: solo Promesas.
   db-helper se importa primero: el sync usa el mismo Outbox que la página.
   ========================================================= */

importScripts('./js/db-helper.js');

var VERSION = 'v12';
var CACHE_SHELL = 'shell-' + VERSION;
var CACHE_DATOS = 'datos-' + VERSION;   // rutas, puntos, checklists, inspectores

var CACHE_DINAMICO = 'dinamico-' + VERSION; // tablero e historial de tickets

var TTL_DATOS = 24 * 60 * 60 * 1000;    // 24 horas en milisegundos
var MAX_DINAMICO = 30;                  // máximo de respuestas en la caché dinámica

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
  './js/sync-helper.js',
  './js/geocerca.js',
  './js/rondin.js',
  './js/tickets.js',
  './js/panel.js',
  './js/mapa.js',
  './js/ubicaciones.js',
  './js/sesion.js',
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
      .then(precargarCatalogos)
      .then(function () { return self.skipWaiting(); })
  );
});

/* Los catálogos quedan disponibles sin red desde la primera visita
   (incluye los usuarios, para poder iniciar sesión offline). */
function precargarCatalogos() {
  return Promise.all(URLS_CATALOGOS.map(function (archivo) {
    var url = './api/' + archivo;
    return fetch(url, { cache: 'reload' }).then(function (respuesta) {
      return guardarConFecha(url, respuesta);
    });
  }));
}

/* ---------- ACTIVATE: borrar cachés de versiones anteriores ---------- */
self.addEventListener('activate', function (evento) {
  evento.waitUntil(
    caches.keys()
      .then(function (nombres) {
        // Solo las nuestras: en GitHub Pages el origen lo comparten varios proyectos
        var viejos = nombres.filter(function (nombre) {
          return /^(shell|datos|dinamico)-v/.test(nombre) &&
            [CACHE_SHELL, CACHE_DATOS, CACHE_DINAMICO].indexOf(nombre) === -1;
        });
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
  // Un error del servidor no se guarda: quedaría 24 h en lugar del catálogo
  if (!respuesta.ok) { return Promise.reject(new Error('HTTP ' + respuesta.status)); }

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

/* ---------- Estrategia: Network First (tablero de tickets) ----------
   Primero la red para ver lo más reciente; si falla, la caché. */
function limitarCache(nombreCache, maximo) {
  return caches.open(nombreCache).then(function (cache) {
    return cache.keys().then(function (peticiones) {
      if (peticiones.length > maximo) {
        // cache.keys() regresa en orden de inserción: la [0] es la más vieja (FIFO)
        return cache.delete(peticiones[0]).then(function () {
          return limitarCache(nombreCache, maximo);
        });
      }
    });
  });
}

function networkFirst(peticion) {
  return fetch(peticion)
    .then(function (respuestaRed) {
      if (respuestaRed.ok) {
        var copia = respuestaRed.clone();
        caches.open(CACHE_DINAMICO)
          .then(function (cache) { return cache.put(peticion, copia); })
          .then(function () { return limitarCache(CACHE_DINAMICO, MAX_DINAMICO); });
      }
      return respuestaRed;
    })
    .catch(function () {
      return caches.match(peticion);
    });
}

/* ---------- FETCH: elegir estrategia según la URL ---------- */
var URLS_CATALOGOS = ['rutas.json', 'puntos.json', 'inspectores.json'];

function esCatalogo(url) {
  return URLS_CATALOGOS.some(function (archivo) { return url.indexOf('/api/' + archivo) !== -1; });
}

function esTablero(url) {
  return url.indexOf('/api/tickets') !== -1 || url.indexOf('/api/historial') !== -1;
}

self.addEventListener('fetch', function (evento) {
  if (evento.request.method !== 'GET') { return; } // los POST van directo a la red

  var url = evento.request.url;
  // Lo de otros sitios (el mapa) va directo a la red
  if (url.indexOf(self.location.origin) !== 0) { return; }

  if (esCatalogo(url)) {
    evento.respondWith(cacheFirstConTTL(evento.request));
  } else if (esTablero(url)) {
    evento.respondWith(networkFirst(evento.request));
  } else {
    evento.respondWith(cacheFirst(evento.request));
  }
});

/* =========================================================
   BACKGROUND SYNC (Integrante 3)
   Lee el outbox de IndexedDB (db-helper.js) y, si hay red,
   marca rondines y tickets como 'sincronizado'.
   Chrome/Android dispara el evento 'sync' aunque la PWA esté cerrada.
   Safari no tiene SyncManager: la página manda { tipo: 'sincronizar' }.
   La API es estática: GitHub Pages responde 404 o 405 y el servidor
   local responde 501. Esa respuesta HTTP confirma que hay red; sin
   red, fetch rechaza y el navegador reintenta el sync.
   ========================================================= */

var envioEnCurso = null;
var repetirEnvio = false;

function avisarClientes(mensaje) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (clientes) {
      clientes.forEach(function (cliente) { cliente.postMessage(mensaje); });
    });
}

function publicar(lote) {
  return fetch('./api/sincronizar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rondines: lote.rondines, tickets: lote.tickets })
  }).then(function (respuesta) {
    // Sin backend: GitHub Pages contesta 404 o 405 y el servidor local 501,
    // y eso confirma que hay red. Un error real del servidor se reintenta.
    if (respuesta.status >= 500 && respuesta.status !== 501) {
      return Promise.reject(new Error('Error del servidor ' + respuesta.status));
    }
    return true;
  });
}

function marcarLote(lote) {
  var marcas = [];
  lote.rondines.forEach(function (registro) {
    marcas.push(Outbox.marcarSincronizado('outbox_rondines', registro.folioRondin));
  });
  lote.tickets.forEach(function (ticket) {
    marcas.push(Outbox.marcarSincronizado('ordenes_mantenimiento', ticket.folioTicket));
  });
  return Promise.all(marcas);
}

function enviarPendientes(opciones) {
  // Si ya hay un envío, al terminar se lee otra vez la cola: un rondín
  // guardado a mitad del sync no puede quedarse pendiente.
  if (envioEnCurso) {
    repetirEnvio = true;
    return envioEnCurso;
  }
  opciones = opciones || {};
  repetirEnvio = false;

  var trabajo = Outbox.pendientes().then(function (lote) {
    lote.rondines = lote.rondines || [];
    lote.tickets = lote.tickets || [];

    if (lote.rondines.length === 0 && lote.tickets.length === 0) {
      return { rondines: 0, tickets: 0, total: 0 };
    }

    return publicar(lote).then(function () {
      return marcarLote(lote);
    }).then(function () {
      return {
        rondines: lote.rondines.length,
        tickets: lote.tickets.length,
        total: lote.rondines.length + lote.tickets.length
      };
    });
  }).then(function (resumen) {
    if (resumen.total > 0) {
      return avisarClientes({
        tipo: 'sincronizado',
        rondines: resumen.rondines,
        tickets: resumen.tickets,
        total: resumen.total
      }).then(function () { return resumen; });
    }
    return resumen;
  });

  envioEnCurso = trabajo.then(function (resumen) {
    var hayQueRepetir = repetirEnvio;
    envioEnCurso = null;
    repetirEnvio = false;
    if (!hayQueRepetir) { return resumen; }
    return enviarPendientes(opciones).then(function (extra) {
      return {
        rondines: resumen.rondines + extra.rondines,
        tickets: resumen.tickets + extra.tickets,
        total: resumen.total + extra.total
      };
    });
  }, function (error) {
    envioEnCurso = null;
    repetirEnvio = false;
    if (!opciones.avisarError) { throw error; }
    return avisarClientes({
      tipo: 'sync-error',
      mensaje: 'Sin conexión. Los registros se enviarán al volver la red.'
    }).then(function () { throw error; });
  });

  return envioEnCurso;
}

self.addEventListener('sync', function (evento) {
  if (evento.tag !== 'sync-outbox') { return; }
  evento.waitUntil(enviarPendientes());
});

self.addEventListener('message', function (evento) {
  var datos = evento.data || {};
  if (datos.tipo !== 'sincronizar') { return; }
  evento.waitUntil(enviarPendientes({ avisarError: true }));
});
