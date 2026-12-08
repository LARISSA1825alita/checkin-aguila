/* =========================================================
   rondin.js – Flujo del rondín (Integrante 4)
   RN-03 secuencia, RN-04 checklist completo, RN-07 timestamps del sistema.
   Carga rutas, pinta puntos en orden, valida geocerca/Plan B,
   cierra el checklist y encola el RegistroRondin en el outbox.
   ========================================================= */

var estadoRondin = {
  idRuta: null,
  puntos: [],       // puntos de la ruta en orden (objetos de puntos.json)
  indiceActivo: -1, // índice del punto que se puede registrar
  // Por cada punto: 'pendiente' | 'activo' | 'registrado' | 'omitido'
  estados: [],
  timestampInicioPunto: null,
  metodoValidacion: null,
  posicion: null,
  // Respuestas del checklist del punto activo: 'OK' | 'Falla' | 'No Aplica' | null
  checklistRespuestas: [],
  toleranciaMinutos: null, // de la ruta: tiempo máximo entre un punto y el siguiente
  ultimoCierre: null,
  cierrePendiente: null    // registro cerrado que aún espera su ticket
};

var JUSTIFICACIONES_OMITIR = ['Acceso bloqueado', 'Área restringida'];
var OPCIONES_CHECKLIST = ['OK', 'Falla', 'No Aplica'];

/* ---------- Avance guardado ----------
   Se guarda por inspector para seguir donde iba si la app se cierra. */
function claveRondin() {
  var usuario = Sesion.actual();
  return usuario ? 'checkin_rondin_' + usuario.idInspector : null;
}

function guardarProgreso() {
  var enCurso = estadoRondin.indiceActivo >= 0;
  document.getElementById('btn-abandonar-rondin').hidden = !enCurso;
  if (!enCurso) {
    localStorage.removeItem(claveRondin());
    return;
  }
  estadoRondin.guardadoEn = Date.now();
  localStorage.setItem(claveRondin(), JSON.stringify(estadoRondin));
}

function restaurarRondin() {
  var guardado = claveRondin() && JSON.parse(localStorage.getItem(claveRondin()) || 'null');
  // Un avance de hace más de un día ya no es del turno
  if (!guardado || Date.now() - guardado.guardadoEn > 24 * 60 * 60 * 1000) { return; }

  Object.assign(estadoRondin, guardado);
  var respuestas = estadoRondin.checklistRespuestas.slice();

  document.getElementById('sel-ruta').value = estadoRondin.idRuta;
  document.getElementById('sel-ruta').disabled = true;
  document.getElementById('btn-iniciar-rondin').disabled = true;
  document.getElementById('btn-abandonar-rondin').hidden = false;
  pintarListaPuntos();

  if (estadoRondin.cierrePendiente) {
    retomarCierre(estadoRondin.cierrePendiente);
  } else if (estadoRondin.metodoValidacion) {
    mostrarChecklist();
    respuestas.forEach(function (valor, i) {
      if (valor) { elegirRespuestaChecklist(i, valor); }
    });
  } else {
    mostrarPuntoActivo();
  }
  toast('Se recuperó tu rondín en curso');
}

/* La app se cerró entre cerrar el punto y guardar su ticket. */
function retomarCierre(registro) {
  document.getElementById('punto-activo').hidden = true;

  DB.obtener('outbox_rondines', registro.folioRondin)
    .then(function (existe) {
      if (!existe) { return Outbox.encolarRondin(registro); }
    })
    .then(function () { return completarCierre(registro); })
    .catch(function (error) { toast(error.message || 'No se pudo recuperar el punto'); });
}

/* Pide el ticket si hay fallas y todavía no existe, y avanza. */
function completarCierre(registro) {
  var fallas = itemsConFalla(registro);

  return DB.listar('ordenes_mantenimiento').then(function (tickets) {
    var yaTiene = tickets.some(function (t) { return t.folioRondinOrigen === registro.folioRondin; });
    if (fallas.length && !yaTiene) {
      return Tickets.crearDesdeHallazgo(registro, fallas);
    }
  }).then(function () {
    estadoRondin.cierrePendiente = null;
    estadoRondin.ultimoCierre = registro.timestampCierre;
    estadoRondin.estados[estadoRondin.indiceActivo] = 'registrado';
    toast(fallas.length
      ? 'Punto cerrado · ' + fallas.length + ' falla(s) → ticket'
      : 'Punto cerrado y encolado');
    avanzarAlSiguiente();
  });
}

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
      if (estadoRondin.indiceActivo >= 0) {
        document.getElementById('sel-ruta').value = estadoRondin.idRuta;
      }
    })
    .catch(function () {
      toast('No se pudieron cargar las rutas');
    });
}

/* Lee la ruta y sus puntos desde IndexedDB, con los cambios del supervisor. */
function cargarPuntosDeRuta(idRuta) {
  return Promise.all([DB.listar('rutas_control'), DB.listar('checklists_zona')]).then(function (datos) {
    var ruta = Ubicaciones.rutas(datos[0]).filter(function (r) { return r.idRuta === idRuta; })[0];
    if (!ruta) {
      return Promise.reject(new Error('Ruta no encontrada'));
    }
    if (!ruta.puntosOrdenados.length) {
      return Promise.reject(new Error('Esta ruta no tiene puntos'));
    }
    var porId = {};
    Ubicaciones.puntos(datos[1]).forEach(function (punto) { porId[punto.idPunto] = punto; });

    var faltantes = ruta.puntosOrdenados.filter(function (id) { return !porId[id]; });
    if (faltantes.length) {
      return Promise.reject(new Error('Faltan puntos: ' + faltantes.join(', ')));
    }
    return { ruta: ruta, puntos: ruta.puntosOrdenados.map(function (id) { return porId[id]; }) };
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
    estadoRondin.checklistRespuestas = [];
    estadoRondin.toleranciaMinutos = datos.ruta.toleranciaMinutos;
    estadoRondin.ultimoCierre = null;
    estadoRondin.cierrePendiente = null;

    document.getElementById('sel-ruta').disabled = true;
    document.getElementById('btn-iniciar-rondin').disabled = true;

    pintarListaPuntos();
    mostrarPuntoActivo();
    guardarProgreso();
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
      '<span class="punto-item__nombre">' + escaparHTML(punto.nombrePunto) + '</span>' +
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
  estadoRondin.checklistRespuestas = [];

  // El código de zona no se muestra: hay que leerlo en el muro (RN-02)
  var html = '<h3>' + escaparHTML(punto.nombrePunto) + '</h3>' +
    (punto.esInteriorSinGPS ? '<p class="muted">Interior sin GPS (Plan B)</p>' : '') +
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
    if (resultado.usarPlanB) {
      mostrarPlanB(resultado.mensaje);
      return;
    }
    if (!resultado.permitido) {
      toast(resultado.mensaje);
      if (btn) { btn.disabled = false; }
      return;
    }

    estadoRondin.metodoValidacion = resultado.metodoValidacion;
    toast('Geocerca OK · ' + resultado.distanciaMetros + ' m del punto');
    mostrarChecklist();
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
    'placeholder="Rotulado en el muro del punto" maxlength="24">' +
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
  mostrarChecklist();
}

/* RN-04: cada ítem con OK / Falla / No Aplica; no se cierra si falta alguno. */
function mostrarChecklist() {
  var punto = puntoActivo();
  var contenedor = document.getElementById('punto-activo');
  var items = punto.checklistItems || [];

  estadoRondin.checklistRespuestas = items.map(function () { return null; });

  var html = '<h3>' + escaparHTML(punto.nombrePunto) + '</h3>' +
    '<p class="muted">Checklist obligatorio · método: ' +
    estadoRondin.metodoValidacion + '</p>' +
    '<ul class="lista-checklist" id="lista-checklist">';

  items.forEach(function (texto, indice) {
    html += '<li class="checklist-item" data-indice="' + indice + '">' +
      '<p class="checklist-item__texto">' + escaparHTML(texto) + '</p>' +
      '<div class="checklist-item__ops" role="group" aria-label="' + escaparHTML(texto) + '">';
    OPCIONES_CHECKLIST.forEach(function (opcion) {
      html += '<button type="button" class="btn-check" data-indice="' + indice +
        '" data-valor="' + opcion + '">' + opcion + '</button>';
    });
    html += '</div></li>';
  });

  html += '</ul>' +
    '<button type="button" id="btn-cerrar-punto" class="btn btn--primary" disabled>' +
    'Cerrar punto</button>';

  contenedor.innerHTML = html;
  contenedor.hidden = false;

  contenedor.querySelectorAll('.btn-check').forEach(function (boton) {
    boton.addEventListener('click', function () {
      elegirRespuestaChecklist(
        parseInt(boton.getAttribute('data-indice'), 10),
        boton.getAttribute('data-valor')
      );
    });
  });

  document.getElementById('btn-cerrar-punto').addEventListener('click', cerrarPuntoActivo);
  guardarProgreso();
}

function elegirRespuestaChecklist(indice, valor) {
  estadoRondin.checklistRespuestas[indice] = valor;

  var item = document.querySelector('.checklist-item[data-indice="' + indice + '"]');
  if (item) {
    item.querySelectorAll('.btn-check').forEach(function (boton) {
      boton.classList.toggle('activo', boton.getAttribute('data-valor') === valor);
      boton.classList.toggle('btn-check--falla', valor === 'Falla' &&
        boton.getAttribute('data-valor') === 'Falla');
      boton.classList.toggle('btn-check--ok', valor === 'OK' &&
        boton.getAttribute('data-valor') === 'OK');
    });
  }

  var completo = estadoRondin.checklistRespuestas.every(function (r) { return r !== null; });
  document.getElementById('btn-cerrar-punto').disabled = !completo;
  guardarProgreso();
}

/* Arma el RegistroRondin. RN-07: timestamps solo con Date.now(), no editables. */
function armarRegistroRondin(extras) {
  var punto = puntoActivo();
  var items = punto.checklistItems || [];
  var checklist = [];

  if (!extras.omitido) {
    items.forEach(function (texto, i) {
      checklist.push({
        item: texto,
        resultado: estadoRondin.checklistRespuestas[i]
      });
    });
  }

  var minutos = estadoRondin.ultimoCierre
    ? Math.round((Date.now() - estadoRondin.ultimoCierre) / 60000)
    : null;

  var registro = {
    minutosDesdeAnterior: minutos,
    toleranciaMinutos: estadoRondin.toleranciaMinutos,
    folioRondin: 'RD-' + Date.now() + '-' + punto.idPunto,
    idRuta: estadoRondin.idRuta,
    idPunto: punto.idPunto,
    idInspector: Sesion.actual().idInspector,
    nombrePunto: punto.nombrePunto,
    timestampInicio: estadoRondin.timestampInicioPunto || Date.now(),
    timestampCierre: Date.now(),
    metodoValidacion: extras.omitido ? null : estadoRondin.metodoValidacion,
    coordenadas: estadoRondin.posicion ? {
      lat: estadoRondin.posicion.lat,
      lng: estadoRondin.posicion.lng,
      precisionMetros: estadoRondin.posicion.precisionMetros
    } : null,
    respuestasChecklist: checklist,
    omitido: !!extras.omitido,
    justificacionOmitir: extras.justificacionOmitir || null
  };

  return registro;
}

function itemsConFalla(registro) {
  var fallas = [];
  (registro.respuestasChecklist || []).forEach(function (entrada) {
    if (entrada.resultado === 'Falla') {
      fallas.push(entrada.item);
    }
  });
  return fallas;
}

/* RN-04 + RN-07: cierra solo si el checklist está completo; encola y avisa a I5. */
function cerrarPuntoActivo() {
  var incompleto = estadoRondin.checklistRespuestas.some(function (r) { return r === null; });
  if (incompleto) {
    toast('Completa todos los ítems del checklist');
    return;
  }

  var registro = armarRegistroRondin({ omitido: false });
  var btn = document.getElementById('btn-cerrar-punto');
  if (btn) { btn.disabled = true; }

  estadoRondin.cierrePendiente = registro;
  guardarProgreso();

  Outbox.encolarRondin(registro).then(function () {
    return completarCierre(registro);
  }).catch(function (error) {
    estadoRondin.cierrePendiente = null;
    guardarProgreso();
    toast(error.message || 'No se pudo guardar el rondín');
    if (btn) { btn.disabled = false; }
  });
}

/* RN-03: omitir solo con justificación permitida; también se encola. */
function omitirPuntoActivo() {
  var select = document.getElementById('sel-omitir');
  var motivo = select ? select.value : '';
  if (JUSTIFICACIONES_OMITIR.indexOf(motivo) === -1) {
    toast('Elige un motivo válido para omitir');
    return;
  }

  estadoRondin.timestampInicioPunto = estadoRondin.timestampInicioPunto || Date.now();
  var registro = armarRegistroRondin({
    omitido: true,
    justificacionOmitir: motivo
  });

  Outbox.encolarRondin(registro).then(function () {
    var indice = estadoRondin.indiceActivo;
    estadoRondin.estados[indice] = 'omitido';
    estadoRondin.ultimoCierre = registro.timestampCierre;
    toast('Punto omitido: ' + motivo);
    avanzarAlSiguiente();
  }).catch(function (error) {
    toast(error.message || 'No se pudo guardar la omisión');
  });
}

/* RN-03: no se habilita N si N-1 no está registrado u omitido. */
function avanzarAlSiguiente() {
  var siguiente = estadoRondin.indiceActivo + 1;

  if (siguiente >= estadoRondin.puntos.length) {
    estadoRondin.indiceActivo = -1;
    pintarListaPuntos();
    document.getElementById('punto-activo').innerHTML =
      '<p class="ok">Rondín terminado. Todos los puntos fueron atendidos.</p>';
    document.getElementById('punto-activo').hidden = false;
    document.getElementById('sel-ruta').disabled = false;
    document.getElementById('btn-iniciar-rondin').disabled =
      document.getElementById('sel-ruta').value === '';
    guardarProgreso();
    toast('Rondín completado');
    return;
  }

  estadoRondin.indiceActivo = siguiente;
  estadoRondin.estados[siguiente] = 'activo';
  pintarListaPuntos();
  mostrarPuntoActivo();
  guardarProgreso();
}

document.addEventListener('DOMContentLoaded', function () {
  var select = document.getElementById('sel-ruta');
  var boton = document.getElementById('btn-iniciar-rondin');
  select.addEventListener('change', function () {
    boton.disabled = select.value === '' || select.disabled;
  });
  boton.addEventListener('click', iniciarRondin);
  document.getElementById('btn-abandonar-rondin').addEventListener('click', function () {
    if (!confirm('¿Salir del rondín? Los puntos ya cerrados se conservan.')) { return; }
    localStorage.removeItem(claveRondin());
    location.reload();
  });
  cargarRutas();
  restaurarRondin();
});
