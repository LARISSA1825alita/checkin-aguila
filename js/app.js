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

// Indicador flotante de conexión
function pintarEstadoRed(hayRed) {
  var indicador = document.getElementById('estado-red');
  indicador.className = 'red ' + (hayRed ? 'red--online' : 'red--offline');
  indicador.querySelector('.red__texto').textContent = hayRed ? 'En línea' : 'Sin conexión';
}

/* navigator.onLine solo dice si hay una red conectada (puede no tener internet),
   así que además se pide algo al servidor. HEAD no pasa por la caché del SW. */
function comprobarRed() {
  if (!navigator.onLine) {
    pintarEstadoRed(false);
    return Promise.resolve();
  }
  var limite = new Promise(function (resolve, reject) { setTimeout(reject, 5000); });
  return Promise.race([fetch('./manifest.json', { method: 'HEAD', cache: 'no-store' }), limite])
    .then(function () { pintarEstadoRed(true); })
    .catch(function () { pintarEstadoRed(false); });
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
window.addEventListener('online', comprobarRed);
window.addEventListener('offline', comprobarRed);
document.addEventListener('visibilitychange', function () {
  if (!document.hidden) { comprobarRed(); }
});
setInterval(function () {
  if (!document.hidden) { comprobarRed(); }
}, 15000);

document.addEventListener('DOMContentLoaded', function () {
  mostrarVista(vistaActual());
  comprobarRed();
  registrarSW();
});
