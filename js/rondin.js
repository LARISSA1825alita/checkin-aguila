/* =========================================================
   rondin.js – Flujo del rondín (Integrante 4)
   RN-03 secuencia, RN-04 checklist completo, RN-07 timestamps del sistema.
   Por ahora solo llena el <select> de rutas (lo sirve el SW desde caché).
   ========================================================= */
function cargarRutas() {
  fetch(API_BASE + 'rutas.json')
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (rutas) {
      var opciones = '<option value="">Selecciona una ruta</option>';
      rutas.forEach(function (ruta) {
        opciones += '<option value="' + ruta.idRuta + '">' + ruta.nombreRuta + ' (' + ruta.turno + ')</option>';
      });
      document.getElementById('sel-ruta').innerHTML = opciones;
    })
    .catch(function () {
      toast('No se pudieron cargar las rutas');
    });
}

document.addEventListener('DOMContentLoaded', function () {
  var select = document.getElementById('sel-ruta');
  var boton = document.getElementById('btn-iniciar-rondin');
  select.addEventListener('change', function () { boton.disabled = select.value === ''; });
  boton.addEventListener('click', function () { toast('Flujo de rondín: pendiente (Integrante 4)'); });
  cargarRutas();
});
