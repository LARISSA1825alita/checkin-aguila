/* =========================================================
   geo-helper.js – Geolocalización (Integrante 3)
   El GPS no se enciende al abrir la app.
   mostrarPrePermiso() solo enseña la tarjeta y resuelve true/false.
   obtenerPosicion() enseña la tarjeta y, si la aceptan, llama a
   getCurrentPosition(). Resuelve:
     { lat, lng, precisionMetros, calidad }
   calidad: 'valida' (<= 40 m) | 'aceptable' | 'baja' (> 100 m)
   Errores (error.code): CANCELADO | TIMEOUT | PERMISSION_DENIED |
     POSITION_UNAVAILABLE | NO_GPS
   La distancia (Haversine) la calcula geocerca.js (Integrante 4).
   ========================================================= */
var Geo = {
  mostrarPrePermiso: function () {
    return confirmarDialogo('dlg-geo', 'btn-geo-aceptar', 'btn-geo-cancelar');
  },

  obtenerPosicion: function () {
    return Geo.mostrarPrePermiso().then(function (acepta) {
      if (!acepta) {
        return Promise.reject(errorGeo('Permiso de ubicación cancelado', 'CANCELADO'));
      }
      return leerGPS();
    }).then(function (posicion) {
      var precision = posicion.coords.accuracy;
      var calidad = 'aceptable';
      if (precision <= 40) {
        calidad = 'valida';
      } else if (precision > 100) {
        calidad = 'baja';
      }
      return {
        lat: posicion.coords.latitude,
        lng: posicion.coords.longitude,
        precisionMetros: precision,
        calidad: calidad
      };
    });
  }
};

function errorGeo(mensaje, codigo) {
  var error = new Error(mensaje);
  error.code = codigo;
  return error;
}

function leerGPS() {
  return new Promise(function (resolve, reject) {
    if (!navigator.geolocation) {
      reject(errorGeo('Este dispositivo no tiene GPS', 'NO_GPS'));
      return;
    }
    navigator.geolocation.getCurrentPosition(function (posicion) {
      resolve(posicion);
    }, function (err) {
      var codigo = 'POSITION_UNAVAILABLE';
      if (err.code === 1) { codigo = 'PERMISSION_DENIED'; }
      if (err.code === 3) { codigo = 'TIMEOUT'; }
      reject(errorGeo(err.message || codigo, codigo));
    }, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 0
    });
  });
}

/* La tarjeta se resuelve true solo si la persona pulsa continuar.
   Escape o "Ahora no" resuelven false y no llaman al GPS. */
function confirmarDialogo(idDialogo, idAceptar, idCancelar) {
  return new Promise(function (resolve) {
    var dialogo = document.getElementById(idDialogo);
    var aceptar = document.getElementById(idAceptar);
    var cancelar = document.getElementById(idCancelar);
    var cerrado = false;

    function terminar(resultado) {
      if (cerrado) { return; }
      cerrado = true;
      aceptar.removeEventListener('click', alAceptar);
      cancelar.removeEventListener('click', alCancelar);
      dialogo.removeEventListener('cancel', alEscape);
      if (dialogo.open) { dialogo.close(); }
      resolve(resultado);
    }

    function alAceptar() { terminar(true); }
    function alCancelar() { terminar(false); }
    function alEscape(evento) {
      evento.preventDefault();
      terminar(false);
    }

    aceptar.addEventListener('click', alAceptar);
    cancelar.addEventListener('click', alCancelar);
    dialogo.addEventListener('cancel', alEscape);
    dialogo.showModal();
  });
}
