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

  agregar: function (store, objeto) {},  // TODO Integrante 2
  obtener: function (store, clave) {},   // TODO Integrante 2
  listar: function (store) {},           // TODO Integrante 2
  actualizar: function (store, objeto) {} // TODO Integrante 2 (RN-07: no modificar si está 'sincronizado')
};
