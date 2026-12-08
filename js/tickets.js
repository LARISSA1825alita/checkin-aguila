/* =========================================================
   tickets.js – Tickets de mantenimiento (Integrante 5)
   RN-05: si hay una 'Falla' en el checklist, crear ticket + foto obligatoria.
   El tablero lee ./api/tickets.json (el SW usa Network First).
   ========================================================= */
var Tickets = {
  CLAVE_ATENCION: 'checkin_atencion',

  /* El ticket enviado no se modifica (RN-07): el avance de la atención
     se guarda aparte y se pone encima al mostrarlo. */
  atencion: function () {
    return JSON.parse(localStorage.getItem(Tickets.CLAVE_ATENCION) || '{}');
  },

  cambiarAtencion: function (folio, estatus) {
    var todos = Tickets.atencion();
    todos[folio] = estatus;
    localStorage.setItem(Tickets.CLAVE_ATENCION, JSON.stringify(todos));
    Nube.atencionCambiada(folio, estatus);
    return Tickets.mostrarTablero();
  },

  /* RN-05: abre el formulario y resuelve solo cuando el ticket ya se guardó.
     rondin.js espera esta promesa antes de avanzar al siguiente punto. */
  crearDesdeHallazgo: function (registro, itemsConFalla) {
    return new Promise(function (resolve) {
      var dialogo = document.getElementById('dlg-ticket');
      var formulario = document.getElementById('form-ticket');
      var prioridad = document.getElementById('ticket-prioridad');
      var descripcion = document.getElementById('ticket-descripcion');
      var botonFoto = document.getElementById('btn-ticket-foto');
      var vistaPrevia = document.getElementById('ticket-foto');
      var botonGuardar = document.getElementById('btn-ticket-guardar');
      var aviso = document.getElementById('ticket-error');
      var foto = null;
      var guardado = false;

      formulario.reset();
      document.getElementById('ticket-hallazgo').textContent =
        registro.nombrePunto + ' · Falla en: ' + itemsConFalla.join(', ');
      vistaPrevia.hidden = true;
      vistaPrevia.removeAttribute('src');
      botonFoto.textContent = 'Tomar foto de evidencia';
      botonFoto.disabled = false;
      aviso.textContent = '';

      function datosCompletos() {
        return Boolean(prioridad.value && descripcion.value.trim() && foto);
      }

      function revisar() {
        botonGuardar.disabled = !datosCompletos();
      }

      function tomarFoto() {
        aviso.textContent = '';
        botonFoto.disabled = true;
        Camara.tomarEvidencia().then(function (imagen) {
          foto = imagen;
          vistaPrevia.src = imagen;
          vistaPrevia.hidden = false;
          botonFoto.textContent = 'Repetir foto';
        }).catch(function (error) {
          aviso.textContent = mensajeCamara(error);
        }).then(function () {
          botonFoto.disabled = false;
          revisar();
        });
      }

      function guardar(evento) {
        evento.preventDefault();
        if (!datosCompletos()) { return; }
        botonGuardar.disabled = true;

        var ticket = {
          folioTicket: 'TK-' + Date.now() + '-' + registro.idPunto,
          folioRondinOrigen: registro.folioRondin,
          idPunto: registro.idPunto,
          prioridad: prioridad.value,
          descripcionFalla: descripcion.value.trim(),
          evidenciaFotoBase64: foto,
          estatusAtencion: 'abierto',
          timestampCreacion: Date.now()
        };

        // Outbox pone estatusSync: 'pendiente' y programa el envío
        Outbox.encolarTicket(ticket).then(function () {
          guardado = true;
          terminar();
          toast('Ticket ' + ticket.folioTicket + ' guardado');
          Tickets.mostrarTablero();
          resolve(ticket);
        }).catch(function (error) {
          // No rechazamos: el formulario sigue abierto para reintentar
          aviso.textContent = 'No se pudo guardar el ticket: ' + error.message;
          revisar();
        });
      }

      // El formulario es obligatorio: Escape o "atrás" no lo descartan
      function alCancelar(evento) { evento.preventDefault(); }
      function alCerrarse() {
        if (!guardado) { dialogo.showModal(); }
      }

      function terminar() {
        formulario.removeEventListener('input', revisar);
        formulario.removeEventListener('submit', guardar);
        botonFoto.removeEventListener('click', tomarFoto);
        dialogo.removeEventListener('cancel', alCancelar);
        dialogo.removeEventListener('close', alCerrarse);
        dialogo.close();
      }

      formulario.addEventListener('input', revisar);
      formulario.addEventListener('submit', guardar);
      botonFoto.addEventListener('click', tomarFoto);
      dialogo.addEventListener('cancel', alCancelar);
      dialogo.addEventListener('close', alCerrarse);

      revisar();
      dialogo.showModal();
    });
  },

  /* Críticos sin resolver. Se mira la prioridad y no estatusSync, porque
     'escalado' pasa a 'sincronizado' al enviarse y la incidencia sigue abierta. */
  criticosAbiertos: function (tickets) {
    return tickets.filter(esCritico);
  },

  /* Une los tickets de la API (Network First), los de la nube y los del teléfono.
     Si el folio se repite, gana la copia local.
     Los críticos sin resolver van arriba y, después, los más nuevos. */
  reunir: function () {
    var deLaApi = descargarJSON('tickets.json').catch(function () { return []; });

    return Promise.all([deLaApi, Nube.copia('tickets'), DB.listar('ordenes_mantenimiento')]).then(function (listas) {
      var porFolio = {};
      listas[0].concat(listas[1], listas[2]).forEach(function (ticket) {
        porFolio[ticket.folioTicket] = ticket;
      });

      var atencion = Tickets.atencion();

      return Object.keys(porFolio)
        .map(function (folio) {
          return atencion[folio]
            ? Object.assign({}, porFolio[folio], { estatusAtencion: atencion[folio] })
            : porFolio[folio];
        })
        .sort(function (a, b) {
          return (esCritico(b) - esCritico(a)) ||
            (b.timestampCreacion || 0) - (a.timestampCreacion || 0);
        });
    });
  },

  mostrarTablero: function () {
    var contenedor = document.getElementById('lista-tickets');

    return Promise.all([Tickets.reunir(), leerCatalogo('puntos.json', 'checklists_zona')])
      .then(function (datos) {
        var tickets = datos[0];
        var nombres = {};
        datos[1].forEach(function (punto) { nombres[punto.idPunto] = punto.nombrePunto; });

        if (!tickets.length) {
          contenedor.innerHTML = '<p class="vacio">Sin tickets registrados.</p>';
          return;
        }
        contenedor.innerHTML = tickets.map(function (ticket) {
          return tarjetaTicket(ticket, nombres[ticket.idPunto] || ticket.idPunto);
        }).join('');
      })
      .catch(function (error) {
        console.log('[tickets] No se pudo pintar el tablero:', error);
        contenedor.innerHTML = '<p class="vacio">No se pudieron leer los tickets.</p>';
      });
  }
};

var ETIQUETAS_PRIORIDAD = { baja: 'Baja', media: 'Media', critica: 'Crítica' };
var ETIQUETAS_ATENCION = { abierto: 'Abierto', en_proceso: 'En proceso', resuelto: 'Resuelto' };

function esCritico(ticket) {
  return ticket.prioridad === 'critica' && ticket.estatusAtencion !== 'resuelto';
}

/* Catálogo desde la caché del SW; si falla, la copia de IndexedDB. */
function leerCatalogo(archivo, store) {
  return descargarJSON(archivo)
    .catch(function () { return DB.listar(store); })
    .then(function (lista) {
      return store === 'rutas_control' ? Ubicaciones.rutas(lista) : Ubicaciones.puntos(lista);
    });
}

/* La descripción la escribe una persona: nunca se mete como HTML. */
function escaparHTML(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tarjetaTicket(ticket, nombrePunto) {
  var foto = ticket.evidenciaFotoBase64
    ? '<img class="foto-evidencia" src="' + escaparHTML(ticket.evidenciaFotoBase64) +
      '" alt="Evidencia de ' + escaparHTML(nombrePunto) + '">'
    : '<p class="muted">Sin foto</p>';
  var sincronizado = ticket.estatusSync === 'sincronizado'
    ? '<span class="ticket__sync ok">Sincronizado</span>'
    : '<span class="ticket__sync ticket__sync--pendiente">Pendiente de sincronizar</span>';

  var critico = esCritico(ticket);

  return '<article class="card ticket' + (critico ? ' ticket--critico' : '') + '">' +
    (critico ? '<p class="ticket__alerta">⚠ Incidencia crítica escalada</p>' : '') +
    '<div class="ticket__cabecera">' +
    '<span class="etiqueta etiqueta--' + escaparHTML(ticket.prioridad) + '">Prioridad ' +
    escaparHTML(ETIQUETAS_PRIORIDAD[ticket.prioridad] || ticket.prioridad) + '</span>' +
    '<span class="etiqueta">' +
    escaparHTML(ETIQUETAS_ATENCION[ticket.estatusAtencion] || ticket.estatusAtencion) + '</span>' +
    '</div>' +
    '<h3>' + escaparHTML(nombrePunto) + '</h3>' +
    '<p>' + escaparHTML(ticket.descripcionFalla) + '</p>' +
    foto +
    '<p class="muted">' + escaparHTML(ticket.folioTicket) + ' · ' + sincronizado + '</p>' +
    botonesAtencion(ticket) +
    '</article>';
}

function botonesAtencion(ticket) {
  if (!Sesion.puedeAtender() || ticket.estatusAtencion === 'resuelto') { return ''; }
  var folio = escaparHTML(ticket.folioTicket);

  return (ticket.estatusAtencion === 'abierto'
    ? '<button type="button" class="btn" data-folio="' + folio + '" data-estatus="en_proceso">Marcar en proceso</button>'
    : '') +
    '<button type="button" class="btn btn--primary" data-folio="' + folio + '" data-estatus="resuelto">Marcar resuelto</button>';
}

/* El toast queda detrás del diálogo, así que el error se escribe dentro. */
function mensajeCamara(error) {
  if (error && error.name === 'NotAllowedError') {
    return 'Permiso de cámara denegado. Actívalo en los ajustes del navegador: la foto es obligatoria.';
  }
  return ((error && error.message) || 'No se pudo usar la cámara') + '. La foto es obligatoria.';
}

// El tablero se repinta al abrir la vista y cuando el SW termina de sincronizar
document.addEventListener('DOMContentLoaded', function () {
  document.getElementById('lista-tickets').addEventListener('click', function (evento) {
    var boton = evento.target.closest('button[data-estatus]');
    if (boton) { Tickets.cambiarAtencion(boton.dataset.folio, boton.dataset.estatus); }
  });
  Tickets.mostrarTablero();
});
window.addEventListener('hashchange', function () {
  if (location.hash === '#tickets') { Tickets.mostrarTablero(); }
});
window.addEventListener('checkin-sincronizado', function () { Tickets.mostrarTablero(); });
window.addEventListener('checkin-nube', function () { Tickets.mostrarTablero(); });
