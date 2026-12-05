/* =========================================================
   install.js – Instalabilidad (Integrante 1)
   - Android/Chrome: guardamos el evento beforeinstallprompt y
     mostramos nuestro propio botón "Instalar".
   - iOS/Safari: no existe ese evento, mostramos la guía manual
     (Compartir → Agregar a inicio).
   ========================================================= */

var eventoInstalacion = null;

// El iPad con iPadOS se presenta como Mac, por eso revisamos también la pantalla táctil
function esIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function yaInstalada() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

// Chrome/Android avisa que la app se puede instalar
window.addEventListener('beforeinstallprompt', function (evento) {
  evento.preventDefault();          // evitamos el mini-banner automático
  eventoInstalacion = evento;
  document.getElementById('btn-instalar').hidden = false;
});

window.addEventListener('appinstalled', function () {
  document.getElementById('btn-instalar').hidden = true;
  document.getElementById('ya-instalada').hidden = false;
  toast('¡Aplicación instalada!');
});

document.addEventListener('DOMContentLoaded', function () {
  var botonInstalar = document.getElementById('btn-instalar');
  var botonGuiaIOS = document.getElementById('btn-guia-ios');
  var dialogoIOS = document.getElementById('dlg-ios');

  if (yaInstalada()) {
    document.getElementById('ya-instalada').hidden = false;
    return;
  }

  if (esIOS()) {
    botonGuiaIOS.hidden = false;
  }

  botonInstalar.addEventListener('click', function () {
    eventoInstalacion.prompt();
    eventoInstalacion.userChoice.then(function (eleccion) {
      console.log('[install] El usuario eligió:', eleccion.outcome);
      eventoInstalacion = null;
      botonInstalar.hidden = true;
    });
  });

  botonGuiaIOS.addEventListener('click', function () {
    dialogoIOS.showModal();
  });
});
