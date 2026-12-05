/* =========================================================
   db-helper.js – IndexedDB (Integrante 2)
   Stores: rutas_control, checklists_zona, outbox_rondines, ordenes_mantenimiento
   Estados: 'pendiente' | 'sincronizado' | 'escalado'
   Todas las funciones devuelven una Promesa (new Promise, sin async/await).
   ========================================================= */
var DB = {
  NOMBRE: 'checkin_aguila',
  VERSION: 1,
  abrir: function () {},                 // TODO Integrante 2
  agregar: function (store, objeto) {},  // TODO Integrante 2
  obtener: function (store, clave) {},   // TODO Integrante 2
  listar: function (store) {},           // TODO Integrante 2
  actualizar: function (store, objeto) {} // TODO Integrante 2 (RN-07: no modificar si está 'sincronizado')
};
