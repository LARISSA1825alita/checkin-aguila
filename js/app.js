/* =========================================================
   app.js – Arranque del App Shell (Integrante 1)
   1. Registra el Service Worker
   2. Cambia de vista según el hash (#rondin, #tickets, ...)
   3. Muestra si hay conexión o no
   Sin async/await: solo Promesas con .then() / .catch()
   ========================================================= */

// API_BASE lo define db-helper.js (también lo usa el Service Worker).

// Mensaje corto en pantalla
function toast(mensaje) {
  var el = document.getElementById('toast');
  el.textContent = mensaje;
  el.hidden = false;
  setTimeout(function () { el.hidden = true; }, 3000);
}

// Muestra solo la sección cuyo data-vista coincide
function mostrarVista(nombre) {
  nombre = Sesion.vistaPermitida(nombre);
  document.querySelectorAll('.vista').forEach(function (vista) {
    vista.hidden = vista.dataset.vista !== nombre;
  });
  document.querySelectorAll('.app-nav a').forEach(function (enlace) {
    enlace.classList.toggle('activo', enlace.dataset.ir === nombre);
  });
  window.scrollTo(0, 0); // cada vista empieza desde arriba
}

function vistaActual() {
  return location.hash.replace('#', '') || 'rondin';
}

// Chip verde/ámbar de la cabecera
function pintarEstadoRed() {
  var chip = document.getElementById('estado-red');
  if (navigator.onLine) {
    chip.textContent = 'En línea';
    chip.className = 'chip chip--online';
  } else {
    chip.textContent = 'Sin conexión';
    chip.className = 'chip chip--offline';
  }
}

// Registro del SW con ruta relativa (funciona en GitHub Pages /<repo>/)
function registrarSW() {
  navigator.serviceWorker.register('./sw.js', { scope: './' })
    .then(function (reg) {
      console.log('[app] SW registrado en', reg.scope);
    })
    .catch(function (err) {
      console.error('[app] Error al registrar SW', err);
    });
}

window.addEventListener('hashchange', function () { mostrarVista(vistaActual()); });
window.addEventListener('online', pintarEstadoRed);
window.addEventListener('offline', pintarEstadoRed);

document.addEventListener('DOMContentLoaded', function () {
  mostrarVista(vistaActual());
  pintarEstadoRed();
  registrarSW();
});
