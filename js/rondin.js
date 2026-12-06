/* =========================================================
   rondin.js – Flujo del rondín (Integrante 4)
   RN-03 secuencia, RN-04 checklist completo, RN-07 timestamps del sistema.
   Carga rutas, pinta puntos en orden y controla el punto activo.
   ========================================================= */

var estadoRondin = {
  idRuta: null,
  puntos: [],       // puntos de la ruta en orden (objetos de puntos.json)
  indiceActivo: -1, // índice del punto que se puede registrar
  // Por cada punto: 'pendiente' | 'activo' | 'registrado' | 'omitido'
  estados: [],
  timestampInicioPunto: null,
  metodoValidacion: null,
  posicion: null
};

var JUSTIFICACIONES_OMITIR = ['Acceso bloqueado', 'Área restringida'];

function cargarRutas() {
  fetch(API_BASE + 'rutas.json')
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (rutas) {
      var opciones = '<option value="">Selecciona una ruta</option>';
      rutas.forEach(function (ruta) {
        if (ruta.activa === false) { return; }
        opciones += '<option value="' + ruta.idRuta + '">' +
          ruta.nombreRuta + ' (' + ruta.turno + ')</option>';
      });
      document.getElementById('sel-ruta').innerHTML = opciones;
    })
    .catch(function () {
      toast('No se pudieron cargar las rutas');
    });
}

/* Lee la ruta elegida y sus puntos ordenados desde IndexedDB (o fetch). */
function cargarPuntosDeRuta(idRuta) {
  return DB.obtener('rutas_control', idRuta).then(function (ruta) {
    if (!ruta) {
      return Promise.reject(new Error('Ruta no encontrada'));
    }
    var ids = ruta.puntosOrdenados || [];
    var lecturas = ids.map(function (idPunto) {
      return DB.obtener('checklists_zona', idPunto);
    });
    return Promise.all(lecturas).then(function (puntos) {
      var faltantes = [];
      puntos.forEach(function (punto, i) {
        if (!punto) { faltantes.push(ids[i]); }
      });
      if (faltantes.length) {
        return Promise.reject(new Error('Faltan puntos: ' + faltantes.join(', ')));
      }
      return { ruta: ruta, puntos: puntos };
    });
  });
}

function iniciarRondin() {
  var idRuta = document.getElementById('sel-ruta').value;
  if (!idRuta) { return; }

  cargarPuntosDeRuta(idRuta).then(function (datos) {
    estadoRondin.idRuta = datos.ruta.idRuta;
    estadoRondin.puntos = datos.puntos;
    estadoRondin.estados = datos.puntos.map(function () { return 'pendiente'; });
    estadoRondin.indiceActivo = 0;
    estadoRondin.estados[0] = 'activo';
    estadoRondin.timestampInicioPunto = null;
    estadoRondin.metodoValidacion = null;
    estadoRondin.posicion = null;

    document.getElementById('sel-ruta').disabled = true;
    document.getElementById('btn-iniciar-rondin').disabled = true;

    pintarListaPuntos();
    mostrarPuntoActivo();
    toast('Rondín iniciado: ' + datos.ruta.nombreRuta);
  }).catch(function (error) {
    toast(error.message || 'No se pudo iniciar el rondín');
  });
}

/* RN-03: lista en orden; solo el activo se puede registrar. */
function pintarListaPuntos() {
  var lista = document.getElementById('lista-puntos');
  var html = '';

  estadoRondin.puntos.forEach(function (punto, indice) {
    var estado = estadoRondin.estados[indice];
    html += '<li class="punto-item punto-item--' + estado + '" data-indice="' + indice + '">' +
      '<span class="punto-item__orden">' + (indice + 1) + '</span>' +
      '<span class="punto-item__nombre">' + punto.nombrePunto + '</span>' +
      '<span class="punto-item__estado">' + etiquetaEstado(estado) + '</span>' +
      '</li>';
  });

  lista.innerHTML = html;
}

function etiquetaEstado(estado) {
  if (estado === 'activo') { return 'En curso'; }
  if (estado === 'registrado') { return 'Registrado'; }
  if (estado === 'omitido') { return 'Omitido'; }
  return 'Pendiente';
}

function puntoActivo() {
  if (estadoRondin.indiceActivo < 0) { return null; }
  return estadoRondin.puntos[estadoRondin.indiceActivo] || null;
}

/* Panel del punto activo: verificar ubicación u omitir (RN-03). */
function mostrarPuntoActivo() {
  var contenedor = document.getElementById('punto-activo');
  var punto = puntoActivo();

  if (!punto) {
    contenedor.hidden = true;
    contenedor.innerHTML = '';
    return;
  }

  estadoRondin.timestampInicioPunto = null;
  estadoRondin.metodoValidacion = null;
  estadoRondin.posicion = null;

  var html = '<h3>' + punto.nombrePunto + '</h3>' +
    '<p class="muted">Código de zona: <strong>' + punto.codigoZona + '</strong>' +
    (punto.esInteriorSinGPS ? ' · Interior (Plan B)' : '') + '</p>' +
    '<div id="bloque-verificacion">' +
    '<button type="button" id="btn-verificar-punto" class="btn btn--primary">Verificar ubicación</button>' +
    '</div>' +
    '<div id="bloque-omitir" class="bloque-omitir">' +
    '<p class="muted">Si no puedes acceder, omite con justificación:</p>' +
    '<label for="sel-omitir">Motivo</label>' +
    '<select id="sel-omitir">' +
    '<option value="">Selecciona un motivo</option>';

  JUSTIFICACIONES_OMITIR.forEach(function (motivo) {
    html += '<option value="' + motivo + '">' + motivo + '</option>';
  });

  html += '</select>' +
    '<button type="button" id="btn-omitir-punto" class="btn" disabled>Omitir punto</button>' +
    '</div>';

  contenedor.innerHTML = html;
  contenedor.hidden = false;

  document.getElementById('btn-verificar-punto').addEventListener('click', verificarPuntoActivo);
  document.getElementById('sel-omitir').addEventListener('change', function () {
    document.getElementById('btn-omitir-punto').disabled = !this.value;
  });
  document.getElementById('btn-omitir-punto').addEventListener('click', omitirPuntoActivo);
}

/* RN-01 / RN-02: GPS o Plan B según el punto y la precisión. */
function verificarPuntoActivo() {
  var punto = puntoActivo();
  if (!punto) { return; }

  estadoRondin.timestampInicioPunto = Date.now();
  var btn = document.getElementById('btn-verificar-punto');
  if (btn) { btn.disabled = true; }

  if (Geocerca.requierePlanB(punto, null, null)) {
    mostrarPlanB('Zona interior: ingresa el código rotulado');
    return;
  }

  Geo.obtenerPosicion().then(function (posicion) {
    estadoRondin.posicion = posicion;

    if (Geocerca.requierePlanB(punto, posicion, null)) {
      mostrarPlanB('Precisión GPS baja (' + Math.round(posicion.precisionMetros) +
        ' m). Ingresa el código de zona');
      return;
    }

    var resultado = Geocerca.validar(punto, posicion);
    if (!resultado.permitido) {
      toast(resultado.mensaje);
      if (btn) { btn.disabled = false; }
      return;
    }

    estadoRondin.metodoValidacion = resultado.metodoValidacion;
    toast('Geocerca OK · ' + resultado.distanciaMetros + ' m del punto');
    marcarPuntoRegistrado();
  }).catch(function (error) {
    if (Geocerca.requierePlanB(punto, null, error)) {
      mostrarPlanB('GPS no disponible (' + (error.code || 'error') +
        '). Ingresa el código de zona');
      return;
    }
    toast(error.message || 'No se pudo obtener la ubicación');
    if (btn) { btn.disabled = false; }
  });
}

function mostrarPlanB(mensaje) {
  var bloque = document.getElementById('bloque-verificacion');
  if (!bloque) { return; }

  bloque.innerHTML =
    '<p class="aviso-planb">' + mensaje + '</p>' +
    '<label for="input-codigo-zona">Código de zona</label>' +
    '<input type="text" id="input-codigo-zona" autocomplete="off" ' +
    'placeholder="Ej. ' + (puntoActivo().codigoZona || '') + '" maxlength="24">' +
    '<button type="button" id="btn-validar-codigo" class="btn btn--primary">Validar código</button>';

  document.getElementById('btn-validar-codigo').addEventListener('click', validarCodigoPlanB);
  document.getElementById('input-codigo-zona').focus();
}

function validarCodigoPlanB() {
  var punto = puntoActivo();
  var input = document.getElementById('input-codigo-zona');
  var resultado = Geocerca.validarCodigo(punto, input ? input.value : '');

  if (!resultado.permitido) {
    toast(resultado.mensaje);
    return;
  }

  if (!estadoRondin.timestampInicioPunto) {
    estadoRondin.timestampInicioPunto = Date.now();
  }
  estadoRondin.metodoValidacion = resultado.metodoValidacion;
  toast('Plan B OK · código de zona correcto');
  marcarPuntoRegistrado();
}

/* RN-03: omitir solo con justificación permitida. */
function omitirPuntoActivo() {
  var select = document.getElementById('sel-omitir');
  var motivo = select ? select.value : '';
  if (JUSTIFICACIONES_OMITIR.indexOf(motivo) === -1) {
    toast('Elige un motivo válido para omitir');
    return;
  }

  var indice = estadoRondin.indiceActivo;
  estadoRondin.estados[indice] = 'omitido';
  avanzarAlSiguiente();
  toast('Punto omitido: ' + motivo);
}

function marcarPuntoRegistrado() {
  var indice = estadoRondin.indiceActivo;
  estadoRondin.estados[indice] = 'registrado';
  avanzarAlSiguiente();
}

/* RN-03: no se habilita N si N-1 no está registrado u omitido. */
function avanzarAlSiguiente() {
  var siguiente = estadoRondin.indiceActivo + 1;

  if (siguiente >= estadoRondin.puntos.length) {
    estadoRondin.indiceActivo = -1;
    pintarListaPuntos();
    document.getElementById('punto-activo').hidden = true;
    document.getElementById('punto-activo').innerHTML =
      '<p class="ok">Rondín terminado. Todos los puntos fueron atendidos.</p>';
    document.getElementById('punto-activo').hidden = false;
    document.getElementById('sel-ruta').disabled = false;
    document.getElementById('btn-iniciar-rondin').disabled =
      document.getElementById('sel-ruta').value === '';
    toast('Rondín completado');
    return;
  }

  estadoRondin.indiceActivo = siguiente;
  estadoRondin.estados[siguiente] = 'activo';
  pintarListaPuntos();
  mostrarPuntoActivo();
}

document.addEventListener('DOMContentLoaded', function () {
  var select = document.getElementById('sel-ruta');
  var boton = document.getElementById('btn-iniciar-rondin');
  select.addEventListener('change', function () {
    boton.disabled = select.value === '' || select.disabled;
  });
  boton.addEventListener('click', iniciarRondin);
  cargarRutas();
});
