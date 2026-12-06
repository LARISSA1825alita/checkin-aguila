/* =========================================================
   camera-helper.js – Evidencia fotográfica (Integrante 3)
   La cámara no se enciende al abrir la app.
   tomarEvidencia() muestra el pre-permiso, abre la cámara y
   resuelve el JPEG (data URL) cuando pulsan Capturar.
   RN-06: ancho máximo 800 px, JPEG calidad 0.7.
   track.stop() al capturar o al cancelar.
   error.code: CANCELADO | SIN_CAMARA | SIN_VIDEO
   ========================================================= */
var Camara = {
  ANCHO_MAX: 800,
  CALIDAD: 0.7,
  stream: null,
  _espera: null,

  mostrarPrePermiso: function () {
    return confirmarDialogoCamara('dlg-camara-permiso', 'btn-cam-aceptar', 'btn-cam-cancelar');
  },

  abrir: function () {
    return Camara.mostrarPrePermiso().then(function (acepta) {
      if (!acepta) {
        return Promise.reject(errorCamara('Permiso de cámara cancelado', 'CANCELADO'));
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return Promise.reject(errorCamara('Este dispositivo no tiene cámara', 'SIN_CAMARA'));
      }
      return navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      }).catch(function (error) {
        if (error && (error.name === 'OverconstrainedError' || error.name === 'NotFoundError')) {
          return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        throw error;
      });
    }).then(function (stream) {
      Camara.stream = stream;
      var video = document.getElementById('camara-video');
      video.srcObject = stream;
      var dialogo = document.getElementById('dlg-camara');
      if (!dialogo.open) { dialogo.showModal(); }
      return esperarVideo(video).then(function () { return stream; }, function (error) {
        return Camara.cerrar().then(function () { throw error; });
      });
    });
  },

  /* Flujo completo para RN-05: una foto comprimida, o rechazo CANCELADO. */
  tomarEvidencia: function () {
    return Camara.abrir().then(function () {
      return new Promise(function (resolve, reject) {
        Camara._espera = { resolve: resolve, reject: reject };
      });
    });
  },

  capturar: function () {
    var video = document.getElementById('camara-video');
    if (!video || !video.videoWidth) {
      return Camara.cerrar().then(function () {
        return Promise.reject(errorCamara('La cámara no entregó imagen', 'SIN_VIDEO'));
      });
    }
    var foto = comprimirFrame(video);
    return Camara.cerrar().then(function () { return foto; });
  },

  cerrar: function () {
    if (Camara.stream) {
      Camara.stream.getTracks().forEach(function (pista) { pista.stop(); });
      Camara.stream = null;
    }
    var video = document.getElementById('camara-video');
    if (video) { video.srcObject = null; }
    var dialogo = document.getElementById('dlg-camara');
    if (dialogo && dialogo.open) { dialogo.close(); }
    return Promise.resolve();
  }
};

function errorCamara(mensaje, codigo) {
  var error = new Error(mensaje);
  error.code = codigo;
  return error;
}

function esperarVideo(video) {
  return new Promise(function (resolve, reject) {
    if (video.readyState >= 2) {
      resolve();
      return;
    }
    var timer = setTimeout(function () {
      video.onloadedmetadata = null;
      reject(errorCamara('La cámara no entregó imagen', 'SIN_VIDEO'));
    }, 8000);
    video.onloadedmetadata = function () {
      clearTimeout(timer);
      resolve();
    };
  });
}

/* RN-06: redimensiona en el canvas oculto y devuelve JPEG en base64. */
function comprimirFrame(video) {
  var ancho = video.videoWidth;
  var alto = video.videoHeight;
  var destinoAncho = ancho;
  var destinoAlto = alto;

  if (ancho > Camara.ANCHO_MAX) {
    destinoAncho = Camara.ANCHO_MAX;
    destinoAlto = Math.round(alto * (Camara.ANCHO_MAX / ancho));
  }

  var canvas = document.getElementById('canvas-compresion');
  canvas.width = destinoAncho;
  canvas.height = destinoAlto;
  canvas.getContext('2d').drawImage(video, 0, 0, destinoAncho, destinoAlto);
  return canvas.toDataURL('image/jpeg', Camara.CALIDAD);
}

function confirmarDialogoCamara(idDialogo, idAceptar, idCancelar) {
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

function resolverEspera(foto) {
  if (!Camara._espera) { return; }
  var espera = Camara._espera;
  Camara._espera = null;
  espera.resolve(foto);
}

function rechazarEspera(error) {
  if (!Camara._espera) { return; }
  var espera = Camara._espera;
  Camara._espera = null;
  espera.reject(error);
}

document.addEventListener('DOMContentLoaded', function () {
  document.getElementById('btn-capturar').addEventListener('click', function () {
    Camara.capturar().then(resolverEspera).catch(rechazarEspera);
  });

  document.getElementById('btn-cerrar-camara').addEventListener('click', function () {
    Camara.cerrar().then(function () {
      rechazarEspera(errorCamara('Captura cancelada', 'CANCELADO'));
    });
  });

  document.getElementById('dlg-camara').addEventListener('cancel', function (evento) {
    evento.preventDefault();
    Camara.cerrar().then(function () {
      rechazarEspera(errorCamara('Captura cancelada', 'CANCELADO'));
    });
  });
});
