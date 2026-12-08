/* =========================================================
   panel.js – Panel de supervisión (Integrante 5)
   Cumplimiento por turno: % de puntos visitados, omitidos y tickets críticos.
   Se calcula con las últimas 24 h, para que el turno nocturno
   no se parta al cambiar de día.
   ========================================================= */
var Panel = {
  TURNOS: ['matutino', 'vespertino', 'nocturno'],
  VENTANA_MS: 24 * 60 * 60 * 1000,

  /* Un punto cuenta una sola vez por ruta: si el rondín se repite,
     vale el registro más reciente (visitado u omitido). */
  calcular: function (turno, rutas, registros, tickets, ahora) {
    var delTurno = rutas.filter(function (ruta) {
      return ruta.turno === turno && ruta.activa !== false;
    });
    var esperados = {};
    delTurno.forEach(function (ruta) {
      ruta.puntosOrdenados.forEach(function (idPunto) {
        esperados[ruta.idRuta + '|' + idPunto] = true;
      });
    });

    var ultimos = {};
    var folios = {};
    registros.forEach(function (registro) {
      var clave = registro.idRuta + '|' + registro.idPunto;
      if (!esperados[clave] || ahora - registro.timestampCierre > Panel.VENTANA_MS) { return; }
      folios[registro.folioRondin] = true;
      if (!ultimos[clave] || registro.timestampCierre > ultimos[clave].timestampCierre) {
        ultimos[clave] = registro;
      }
    });

    var atendidos = Object.keys(ultimos).map(function (clave) { return ultimos[clave]; });
    var omitidos = atendidos.filter(function (registro) { return registro.omitido; });
    var visitados = atendidos.length - omitidos.length;
    var total = Object.keys(esperados).length;

    return {
      turno: turno,
      total: total,
      visitados: visitados,
      porcentaje: total ? Math.round(visitados * 100 / total) : 0,
      omitidos: omitidos,
      criticos: tickets.filter(function (ticket) {
        return ticket.prioridad === 'critica' && folios[ticket.folioRondinOrigen];
      }).length
    };
  },

  mostrar: function () {
    var contenedor = document.getElementById('panel-cumplimiento');

    return Promise.all([
      leerCatalogo('rutas.json', 'rutas_control'),
      leerRondines(),
      Tickets.reunir(),
      leerCatalogo('puntos.json', 'checklists_zona'),
      descargarJSON('inspectores.json').catch(function () { return []; })
    ]).then(function (datos) {
      var ahora = Date.now();
      document.getElementById('panel-bitacora').innerHTML =
        bitacora(datos[1], datos[0], datos[4], ahora);
      contenedor.innerHTML = avisoCriticos(Tickets.criticosAbiertos(datos[2]), datos[3]) +
        Panel.TURNOS.map(function (turno) {
          return tarjetaTurno(Panel.calcular(turno, datos[0], datos[1], datos[2], ahora));
        }).join('') +
        '<p class="muted panel-nota">Últimas 24 horas, de este teléfono y de la nube.</p>';
    }).catch(function (error) {
      console.log('[panel] No se pudo calcular el cumplimiento:', error);
      contenedor.innerHTML = '<p class="vacio">No se pudo calcular el cumplimiento.</p>';
    });
  }
};

/* Rondines de todos: la copia de la nube y, encima, los de este teléfono. */
function leerRondines() {
  return Promise.all([Nube.copia('rondines'), DB.listar('outbox_rondines')]).then(function (listas) {
    var porFolio = {};
    listas[0].concat(listas[1]).forEach(function (r) { porFolio[r.folioRondin] = r; });
    return Object.keys(porFolio).map(function (folio) { return porFolio[folio]; });
  });
}

function tarjetaTurno(kpi) {
  var titulo = '<h3>' + kpi.turno.charAt(0).toUpperCase() + kpi.turno.slice(1) + '</h3>';

  if (!kpi.total) {
    return '<article class="card kpi">' + titulo + '<p class="muted">Sin rutas asignadas</p></article>';
  }

  var motivos = kpi.omitidos.map(function (registro) {
    return '<li>' + escaparHTML(registro.nombrePunto) + ': ' +
      escaparHTML(registro.justificacionOmitir) + '</li>';
  }).join('');

  return '<article class="card kpi">' + titulo +
    '<p class="kpi__valor">' + kpi.porcentaje + '%</p>' +
    '<p class="muted">' + kpi.visitados + ' de ' + kpi.total + ' puntos visitados</p>' +
    '<progress max="100" value="' + kpi.porcentaje + '">' + kpi.porcentaje + '%</progress>' +
    '<p>Omitidos con justificación: <strong>' + kpi.omitidos.length + '</strong></p>' +
    (motivos ? '<ul class="kpi__motivos muted">' + motivos + '</ul>' : '') +
    '<p>Tickets críticos: <strong>' + kpi.criticos + '</strong></p>' +
    '</article>';
}

/* Aviso arriba del panel. No tiene límite de 24 h: se queda hasta resolverse. */
function avisoCriticos(criticos, puntos) {
  if (!criticos.length) { return ''; }

  var nombres = {};
  puntos.forEach(function (punto) { nombres[punto.idPunto] = punto.nombrePunto; });

  var lista = criticos.map(function (ticket) {
    return '<li><strong>' + escaparHTML(nombres[ticket.idPunto] || ticket.idPunto) + ':</strong> ' +
      escaparHTML(ticket.descripcionFalla) + '</li>';
  }).join('');

  return '<div class="alerta-criticos" role="alert">' +
    '<h3>⚠ Incidencias críticas escaladas: ' + criticos.length + '</h3>' +
    '<ul>' + lista + '</ul>' +
    '<a href="#tickets">Ver en el tablero de tickets</a>' +
    '</div>';
}

/* Quién pasó por cada punto, cuándo y con qué resultado (últimas 24 h). */
function bitacora(registros, rutas, inspectores, ahora) {
  var porRuta = {};
  var porInspector = {};
  rutas.forEach(function (ruta) { porRuta[ruta.idRuta] = ruta; });
  inspectores.forEach(function (i) { porInspector[i.idInspector] = i; });

  var recientes = registros
    .filter(function (r) { return ahora - r.timestampCierre <= Panel.VENTANA_MS; })
    .sort(function (a, b) { return b.timestampCierre - a.timestampCierre; });

  if (!recientes.length) { return '<p class="vacio">Sin recorridos registrados.</p>'; }

  return recientes.map(function (registro) {
    var ruta = porRuta[registro.idRuta] || { nombreRuta: registro.idRuta, turno: 'sin turno' };
    var inspector = porInspector[registro.idInspector];
    var fallas = (registro.respuestasChecklist || [])
      .filter(function (r) { return r.resultado === 'Falla'; }).length;
    var resultado = registro.omitido
      ? 'Omitido: ' + registro.justificacionOmitir
      : (registro.metodoValidacion === 'gps_geocerca' ? 'Validado por GPS' : 'Validado por código') +
        ' · ' + (fallas ? fallas + ' falla(s)' : 'sin fallas');
    var hora = new Date(registro.timestampCierre).toLocaleString('es-MX', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
    });

    return '<article class="card bitacora">' +
      '<p><strong>' + escaparHTML(registro.nombrePunto) + '</strong> · ' + escaparHTML(hora) + '</p>' +
      '<p>' + escaparHTML(inspector
        ? inspector.nombreCompleto + ' (' + inspector.numeroEmpleado + ')'
        : 'Inspector sin identificar') + '</p>' +
      '<p class="muted">' + escaparHTML(ruta.nombreRuta) + ' · turno ' + escaparHTML(ruta.turno) + '</p>' +
      (registro.minutosDesdeAnterior > registro.toleranciaMinutos
        ? '<p class="bitacora__tarde">⚠ ' + Number(registro.minutosDesdeAnterior) +
          ' min desde el punto anterior (tolerancia ' + Number(registro.toleranciaMinutos) + ')</p>'
        : '') +
      '<p class="muted">' + escaparHTML(resultado) + ' · ' +
      (registro.estatusSync === 'sincronizado' ? 'sincronizado' : 'pendiente de sincronizar') + '</p>' +
      '</article>';
  }).join('');
}

// El panel se recalcula al abrir la vista y cuando el SW termina de sincronizar
document.addEventListener('DOMContentLoaded', function () { Panel.mostrar(); });
window.addEventListener('hashchange', function () {
  if (location.hash === '#panel') { Panel.mostrar(); }
});
window.addEventListener('checkin-sincronizado', function () { Panel.mostrar(); });
window.addEventListener('checkin-nube', function () { Panel.mostrar(); });
