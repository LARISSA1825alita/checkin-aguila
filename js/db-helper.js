/* =========================================================
   db-helper.js – IndexedDB (Integrante 2)
   Stores: rutas_control, checklists_zona, outbox_rondines, ordenes_mantenimiento
   Estados: 'pendiente' | 'sincronizado' | 'escalado'
   Todas las funciones devuelven una Promesa (new Promise, sin async/await).
   ========================================================= */

// Nombre de cada Object Store y el campo que usa como clave
var CLAVES = {
  rutas_control: 'idRuta',
  checklists_zona: 'idPunto',
  outbox_rondines: 'folioRondin',
  ordenes_mantenimiento: 'folioTicket'
};

var DB = {
  NOMBRE: 'checkin_aguila',
  VERSION: 1,
  conexion: null, // guardamos la base abierta para no abrirla cada vez

  /* ---------- Abrir la base y crear los stores ---------- */
  abrir: function () {
    if (DB.conexion) {
      return Promise.resolve(DB.conexion);
    }
    return new Promise(function (resolve, reject) {
      var peticion = indexedDB.open(DB.NOMBRE, DB.VERSION);

      // Solo corre la primera vez (o al subir VERSION): aquí se crean los stores
      peticion.onupgradeneeded = function () {
        var db = peticion.result;
        db.createObjectStore('rutas_control', { keyPath: CLAVES.rutas_control });
        db.createObjectStore('checklists_zona', { keyPath: CLAVES.checklists_zona });

        var outbox = db.createObjectStore('outbox_rondines', { keyPath: CLAVES.outbox_rondines });
        outbox.createIndex('estatusSync', 'estatusSync');

        var ordenes = db.createObjectStore('ordenes_mantenimiento', { keyPath: CLAVES.ordenes_mantenimiento });
        ordenes.createIndex('estatusSync', 'estatusSync');
      };

      peticion.onsuccess = function () {
        DB.conexion = peticion.result;
        resolve(DB.conexion);
      };

      peticion.onerror = function () {
        reject(peticion.error);
      };
    });
  },

  /* ---------- Ayudante: hacer una operación en un store ----------
     modo: 'readonly' para leer, 'readwrite' para escribir.
     operacion: función que recibe el store y regresa la petición (add, get, put...).
     Resolvemos en tx.oncomplete (todo se guardó) y rechazamos en tx.onerror
     con el error de la petición (por ejemplo, clave repetida en add). */
  transaccion: function (store, modo, operacion) {
    return DB.abrir().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(store, modo);
        var peticion = operacion(tx.objectStore(store));

        tx.oncomplete = function () { resolve(peticion.result); };
        tx.onerror = function () { reject(peticion.error); }; // el error viene de la petición
      });
    });
  },

  /* ---------- CRUD ---------- */
  // add: falla si ya existe un registro con la misma clave
  agregar: function (store, objeto) {
    return DB.transaccion(store, 'readwrite', function (s) { return s.add(objeto); });
  },

  obtener: function (store, clave) {
    return DB.transaccion(store, 'readonly', function (s) { return s.get(clave); });
  },

  // Sin índice: regresa todo. Con índice: solo los que tengan ese valor
  // Ejemplo: DB.listar('outbox_rondines', 'estatusSync', 'pendiente')
  listar: function (store, indice, valor) {
    return DB.transaccion(store, 'readonly', function (s) {
      if (indice) {
        return s.index(indice).getAll(valor);
      }
      return s.getAll();
    });
  },

  // put: crea el registro o lo reemplaza si ya existe
  // RN-07: si el registro guardado ya está 'sincronizado', no se puede modificar
  actualizar: function (store, objeto) {
    var clave = objeto[CLAVES[store]];

    return DB.obtener(store, clave).then(function (guardado) {
      if (guardado && guardado.estatusSync === 'sincronizado') {
        return Promise.reject(new Error('RN-07: el registro ' + clave + ' ya está sincronizado y no se puede modificar'));
      }
      return DB.transaccion(store, 'readwrite', function (s) { return s.put(objeto); });
    });
  },

  eliminar: function (store, clave) {
    return DB.transaccion(store, 'readwrite', function (s) { return s.delete(clave); });
  }
};

/* ---------- Carga inicial de catálogos ----------
   Descargamos rutas y puntos al mismo tiempo con Promise.all().
   El Service Worker los sirve desde caché (Cache First + TTL),
   así que también funciona sin red si ya se abrieron antes. */
function descargarJSON(archivo) {
  return fetch(API_BASE + archivo).then(function (respuesta) { return respuesta.json(); });
}

function cargarCatalogos() {
  return Promise.all([descargarJSON('rutas.json'), descargarJSON('puntos.json')])
    .then(function (datos) {
      var rutas = datos[0];
      var puntos = datos[1];
      var guardados = [];

      rutas.forEach(function (ruta) {
        guardados.push(DB.actualizar('rutas_control', ruta));
      });
      // Cada punto trae sus checklistItems: lo guardamos completo por idPunto
      puntos.forEach(function (punto) {
        guardados.push(DB.actualizar('checklists_zona', punto));
      });

      return Promise.all(guardados);
    })
    .then(function (resultado) {
      console.log('[db] Catálogos guardados en IndexedDB:', resultado.length);
    })
    .catch(function (error) {
      console.log('[db] No se pudieron guardar los catálogos:', error);
    });
}

// sw.js también puede cargar este archivo (importScripts) y ahí no existe document
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', cargarCatalogos);
}

/* ---------- Patrón Outbox ----------
   Todo lo que el inspector registra se guarda primero aquí con
   estatusSync 'pendiente'. El Background Sync (Integrante 3) después
   lee los pendientes, los envía y los marca como 'sincronizado'. */
var Outbox = {
  encolarRondin: function (registro) {
    registro.estatusSync = 'pendiente';
    return DB.agregar('outbox_rondines', registro);
  },

  // Un ticket de prioridad 'critica' queda 'escalado' para que el supervisor lo vea primero
  encolarTicket: function (ticket) {
    if (ticket.prioridad === 'critica') {
      ticket.estatusSync = 'escalado';
    } else {
      ticket.estatusSync = 'pendiente';
    }
    return DB.agregar('ordenes_mantenimiento', ticket);
  },

  // Para el Integrante 3: todo lo que falta enviar, leído de los dos stores en paralelo
  pendientes: function () {
    return Promise.all([
      DB.listar('outbox_rondines', 'estatusSync', 'pendiente'),
      DB.listar('ordenes_mantenimiento', 'estatusSync', 'pendiente'),
      DB.listar('ordenes_mantenimiento', 'estatusSync', 'escalado')
    ]).then(function (listas) {
      return {
        rondines: listas[0],
        tickets: listas[1].concat(listas[2])
      };
    });
  },

  marcarSincronizado: function (store, clave) {
    return DB.obtener(store, clave).then(function (registro) {
      registro.estatusSync = 'sincronizado';
      return DB.actualizar(store, registro);
    });
  }
};
