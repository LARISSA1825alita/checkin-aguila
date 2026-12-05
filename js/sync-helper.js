/* =========================================================
   sync-helper.js – Sincronización en la página (Integrante 3)
   Programa el Background Sync al encolar un rondín o un ticket.
   Si el navegador no tiene SyncManager (Safari / iOS), el mismo
   envío se pide al volver la red con el evento "online".
   El Service Worker hace el envío y avisa con postMessage.
   ========================================================= */
var Sync = {
  TAG: 'sync-outbox',
  fallbackActivo: false,

  /* Pide al SW que envíe lo pendiente ahora (fallback de Safari). */
  pedir: function () {
    if (!('serviceWorker' in navigator)) {
      return Promise.resolve(false);
    }
    return navigator.serviceWorker.ready.then(function (registro) {
      if (!registro.active) { return false; }
      registro.active.postMessage({ tipo: 'sincronizar' });
      return true;
    });
  },

  /* Chrome/Android: registra la etiqueta sync. Safari: fallback online. */
  programar: function () {
    if (!('serviceWorker' in navigator)) {
      return Promise.resolve(false);
    }
    return navigator.serviceWorker.ready.then(function (registro) {
      var conSync = registro.sync && typeof registro.sync.register === 'function';
      var registrado = conSync
        ? registro.sync.register(Sync.TAG)
        : Promise.resolve();

      if (!conSync) { activarFallbackOnline(); }

      return registrado.then(function () {
        // Con la app abierta avisamos al SW para que no pierda un registro
        // guardado mientras el evento sync anterior seguía en curso.
        if (navigator.onLine) { return Sync.pedir(); }
        return true;
      });
    }).catch(function (error) {
      console.log('[sync] Background Sync no disponible:', error);
      activarFallbackOnline();
      if (navigator.onLine) { return Sync.pedir(); }
      return false;
    });
  }
};

function activarFallbackOnline() {
  if (Sync.fallbackActivo) { return; }
  Sync.fallbackActivo = true;
  window.addEventListener('online', function () {
    Sync.pedir();
  });
}

function avisosDeSync() {
  navigator.serviceWorker.addEventListener('message', function (evento) {
    var datos = evento.data || {};

    if (datos.tipo === 'sincronizado' && datos.total > 0) {
      if (typeof toast === 'function') {
        toast('Sincronizado: ' + datos.rondines + ' rondines y ' + datos.tickets + ' tickets');
      }
      window.dispatchEvent(new CustomEvent('checkin-sincronizado', { detail: datos }));
    }

    if (datos.tipo === 'sync-error') {
      if (typeof toast === 'function') { toast(datos.mensaje); }
      window.dispatchEvent(new CustomEvent('checkin-sync-error', { detail: datos }));
    }
  });
}

if ('serviceWorker' in navigator) {
  avisosDeSync();

  document.addEventListener('DOMContentLoaded', function () {
    if (!('SyncManager' in window)) {
      activarFallbackOnline();
    }
    navigator.serviceWorker.ready
      .then(function () { return Outbox.pendientes(); })
      .then(function (lote) {
        var hayPendientes = lote.rondines.length + lote.tickets.length > 0;
        if (hayPendientes) { return Sync.programar(); }
      })
      .catch(function (error) {
        console.log('[sync] No se pudo programar el envío:', error);
      });
  });
}
