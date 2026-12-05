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
     Resolvemos en tx.oncomplete (todo se guardó) y rechazamos en tx.onerror. */
  transaccion: function (store, modo, operacion) {
    return DB.abrir().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(store, modo);
        var peticion = operacion(tx.objectStore(store));

        tx.oncomplete = function () { resolve(peticion.result); };
        tx.onerror = function () { reject(tx.error); };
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
  actualizar: function (store, objeto) {
    return DB.transaccion(store, 'readwrite', function (s) { return s.put(objeto); });
  },

  eliminar: function (store, clave) {
    return DB.transaccion(store, 'readwrite', function (s) { return s.delete(clave); });
  }
};
