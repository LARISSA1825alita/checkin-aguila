/* =========================================================
   sesion.js – Inicio de sesión y roles
   Se entra con usuario (el número de empleado, solo letras y números) y código. Funciona sin red porque
   api/inspectores.json queda en caché.
   El teléfono solo ordena las vistas por rol; quién puede leer o
   escribir los datos compartidos lo decide Firebase con sus reglas.
   ========================================================= */
var Sesion = {
  CLAVE: 'checkin_sesion',
  // La primera vista de cada rol es la que se abre al entrar
  VISTAS: {
    seguridad: ['rondin', 'tickets', 'ajustes'],
    mantenimiento: ['tickets', 'rondin', 'ajustes'],
    supervisor: ['panel', 'tickets', 'puntos', 'rondin', 'ajustes']
  },

  actual: function () {
    return JSON.parse(localStorage.getItem(Sesion.CLAVE) || 'null');
  },

  vistaPermitida: function (nombre) {
    var usuario = Sesion.actual();
    if (!usuario) { return nombre; }
    var vistas = Sesion.VISTAS[usuario.rol];
    return vistas.indexOf(nombre) === -1 ? vistas[0] : nombre;
  },

  // Solo mantenimiento y supervisor cambian el estado de un ticket
  puedeAtender: function () {
    var usuario = Sesion.actual();
    return Boolean(usuario) && usuario.rol !== 'seguridad';
  },

  // SHA-256 en hexadecimal (crypto.subtle ya trabaja con Promesas)
  huella: function (texto) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)).then(function (buffer) {
      return Array.prototype.map.call(new Uint8Array(buffer), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    });
  },

  /* Con internet verifica Firebase. Sin red (o si la nube no responde) se
     compara con la huella local: se puede trabajar, pero no compartir datos. */
  entrar: function (numeroEmpleado, codigo) {
    var numero = numeroEmpleado.trim().toUpperCase();
    var clave = codigo.trim();

    var enLaNube = navigator.onLine
      ? Nube.entrar(numero, clave).then(function () { return true; }, function () { return false; })
      : Promise.resolve(false);

    return Promise.all([descargarJSON('inspectores.json'), Sesion.huella(numero + ':' + clave), enLaNube])
      .then(function (datos) {
        var usuario = datos[0].filter(function (u) { return u.numeroEmpleado === numero; })[0];
        if (!usuario || (!datos[2] && usuario.codigoHash !== datos[1])) {
          return Promise.reject(new Error('Usuario o código incorrecto'));
        }
        localStorage.setItem(Sesion.CLAVE, JSON.stringify({
          idInspector: usuario.idInspector,
          nombreCompleto: usuario.nombreCompleto,
          numeroEmpleado: usuario.numeroEmpleado,
          rol: usuario.rol
        }));
        return Sesion.actual();
      });
  },

  // Recargar deja la pantalla sin datos del usuario anterior
  salir: function () {
    localStorage.removeItem(Sesion.CLAVE);
    Nube.salir().then(function () {
      location.hash = '';
      location.reload();
    });
  },

  aplicar: function () {
    var usuario = Sesion.actual();
    document.body.classList.toggle('sin-sesion', !usuario);
    document.getElementById('pantalla-login').hidden = Boolean(usuario);
    if (!usuario) { return; }

    document.querySelectorAll('.app-nav a').forEach(function (enlace) {
      enlace.hidden = Sesion.VISTAS[usuario.rol].indexOf(enlace.dataset.ir) === -1;
    });
    document.getElementById('sesion-nombre').textContent = usuario.nombreCompleto;
    document.getElementById('sesion-datos').textContent = usuario.numeroEmpleado + ' · ' + usuario.rol;
  }
};

/* ---------- Ajustes: registros por enviar ---------- */
function pintarPendientes() {
  return Outbox.pendientes().then(function (lote) {
    var total = lote.rondines.length + lote.tickets.length;
    document.getElementById('sync-estado').textContent = total
      ? 'Por enviar: ' + lote.rondines.length + ' rondines y ' + lote.tickets.length + ' tickets'
      : 'Todo está sincronizado.';
    return Nube.token().then(function (token) {
      document.getElementById('nube-estado').textContent = token
        ? 'Datos compartidos: activos.'
        : 'Sesión local: cierra sesión y entra con internet para compartir datos.';
    });
  });
}

document.addEventListener('DOMContentLoaded', function () {
  var formulario = document.getElementById('form-login');
  var aviso = document.getElementById('login-error');

  // El usuario solo admite letras y números: lo demás se borra al escribir
  document.getElementById('login-numero').addEventListener('input', function () {
    this.value = this.value.replace(/[^a-z0-9]/gi, '').toUpperCase();
  });

  formulario.addEventListener('submit', function (evento) {
    evento.preventDefault();
    aviso.textContent = '';
    Sesion.entrar(document.getElementById('login-numero').value, document.getElementById('login-codigo').value)
      .then(function (usuario) {
        formulario.reset();
        Sesion.aplicar();
        location.hash = Sesion.VISTAS[usuario.rol][0];
        mostrarVista(vistaActual());
        restaurarRondin();
        pintarPendientes();
        Sync.programar();
        Nube.actualizar();
      })
      .catch(function (error) { aviso.textContent = error.message; });
  });

  document.getElementById('btn-salir').addEventListener('click', Sesion.salir);
  document.getElementById('btn-sincronizar').addEventListener('click', function () {
    if (!navigator.onLine) {
      toast('Sin conexión: se enviará al volver la red');
    }
    Sync.programar();
    Nube.actualizar();
  });

  Sesion.aplicar();
  pintarPendientes();
});

window.addEventListener('hashchange', function () {
  if (location.hash === '#ajustes') { pintarPendientes(); }
});
window.addEventListener('checkin-sincronizado', function () { pintarPendientes(); });
