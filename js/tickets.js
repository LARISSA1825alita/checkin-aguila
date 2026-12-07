/* =========================================================
   tickets.js – Tickets de mantenimiento (Integrante 5)
   RN-05: si hay una 'Falla' en el checklist, crear ticket + foto obligatoria.
   El tablero lee ./api/tickets.json (el SW usa Network First).
   ========================================================= */
var Tickets = {
  PRIORIDADES: ['baja', 'media', 'critica'],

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

  mostrarTablero: function () {} // TODO Integrante 5
};

/* El toast queda detrás del diálogo, así que el error se escribe dentro. */
function mensajeCamara(error) {
  if (error && error.name === 'NotAllowedError') {
    return 'Permiso de cámara denegado. Actívalo en los ajustes del navegador: la foto es obligatoria.';
  }
  return ((error && error.message) || 'No se pudo usar la cámara') + '. La foto es obligatoria.';
}
