/* =========================================================
   nube.js – Datos compartidos (Firebase por REST, sin librerías)
   - Inicio de sesión y renovación del token
   - Subir rondines y tickets (también lo usa el Service Worker)
   - Compartir puntos, rutas y atención de tickets entre teléfonos
   La credencial se guarda en IndexedDB porque el Service Worker
   no puede leer localStorage.
   ========================================================= */
var Nube = {
  /* ---------- Sesión ---------- */
  guardarCredencial: function (idToken, refreshToken, segundos) {
    return DB.actualizar('nube', {
      clave: 'credencial',
      idToken: idToken,
      refreshToken: refreshToken,
      expira: Date.now() + (Number(segundos) - 60) * 1000
    });
  },

  entrar: function (numeroEmpleado, codigo) {
    return fetch(NUBE.auth + '?key=' + NUBE.apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: numeroEmpleado.toLowerCase() + '@' + NUBE.dominio,
        password: codigo,
        returnSecureToken: true
      })
    }).then(function (respuesta) {
      if (!respuesta.ok) { return Promise.reject(new Error('La nube rechazó el acceso')); }
      return respuesta.json();
    }).then(function (datos) {
      return Nube.guardarCredencial(datos.idToken, datos.refreshToken, datos.expiresIn);
    });
  },

  salir: function () {
    return DB.eliminar('nube', 'credencial');
  },

  /* Resuelve un token vigente, o null si no hay sesión en la nube. */
  token: function () {
    return DB.obtener('nube', 'credencial').then(function (credencial) {
      if (!credencial) { return null; }
      if (credencial.expira > Date.now()) { return credencial.idToken; }

      return fetch(NUBE.renovar + '?key=' + NUBE.apiKey, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(credencial.refreshToken)
      }).then(function (respuesta) {
        // 400: la sesión fue revocada; hay que volver a entrar
        if (respuesta.status === 400) { return Nube.salir().then(function () { return null; }); }
        if (!respuesta.ok) { return Promise.reject(new Error('No se pudo renovar la sesión')); }
        return respuesta.json().then(function (datos) {
          return Nube.guardarCredencial(datos.id_token, datos.refresh_token, datos.expires_in)
            .then(function () { return datos.id_token; });
        });
      });
    });
  },

  /* ---------- Base de datos ---------- */
  pedir: function (ruta, opciones, parametros) {
    return Nube.token().then(function (token) {
      if (!token) { return Promise.reject(new Error('Sin sesión en la nube')); }
      return fetch(NUBE.url + ruta + '.json?auth=' + encodeURIComponent(token) + (parametros || ''), opciones);
    });
  },

  leer: function (ruta, parametros) {
    return Nube.pedir(ruta, { cache: 'no-store' }, parametros).then(function (respuesta) {
      if (!respuesta.ok) { return Promise.reject(new Error('Error de la nube ' + respuesta.status)); }
      return respuesta.json();
    });
  },

  escribir: function (ruta, dato) {
    return Nube.pedir(ruta, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dato)
    }).then(function (respuesta) {
      if (!respuesta.ok) {
        var error = new Error('Error de la nube ' + respuesta.status);
        error.status = respuesta.status;
        return Promise.reject(error);
      }
    });
  },

  /* Las reglas solo dejan crear (RN-07). Si un envío se repite y la nube
     lo rechaza porque el registro ya está, se da por enviado. */
  crear: function (ruta, dato) {
    var enviado = Object.assign({}, dato, { estatusSync: 'sincronizado' });
    return Nube.escribir(ruta, enviado).catch(function (error) {
      if (error.status !== 401 && error.status !== 403) { return Promise.reject(error); }
      return Nube.leer(ruta).then(function (existe) {
        if (!existe) { return Promise.reject(error); }
      });
    });
  },

  subirLote: function (lote) {
    var envios = lote.rondines.map(function (r) { return Nube.crear('rondines/' + r.folioRondin, r); })
      .concat(lote.tickets.map(function (t) { return Nube.crear('tickets/' + t.folioTicket, t); }));
    return Promise.all(envios);
  },

  // Copia local de lo que otros subieron (para verlo también sin red)
  copia: function (clave) {
    return DB.obtener('nube', clave).then(function (guardado) { return guardado ? guardado.datos : []; });
  },

  descargar: function (coleccion, maximo) {
    // Los folios llevan la hora, así que ordenar por clave es ordenar por fecha
    return Nube.leer(coleccion, '&orderBy=%22%24key%22&limitToLast=' + maximo).then(function (objeto) {
      var datos = Object.keys(objeto || {}).map(function (clave) { return objeto[clave]; });
      return DB.actualizar('nube', { clave: coleccion, datos: datos });
    });
  },

  /* ---------- Cambios hechos en este teléfono ---------- */
  PUNTOS_PENDIENTES: 'checkin_puntos_pendientes',
  ATENCION_PENDIENTE: 'checkin_atencion_pendiente',
  enCurso: null,

  puntosCambiados: function () {
    localStorage.setItem(Nube.PUNTOS_PENDIENTES, String(Date.now()));
    Nube.actualizar();
  },

  atencionCambiada: function (folio, estatus) {
    var pendientes = JSON.parse(localStorage.getItem(Nube.ATENCION_PENDIENTE) || '{}');
    pendientes[folio] = estatus;
    localStorage.setItem(Nube.ATENCION_PENDIENTE, JSON.stringify(pendientes));
    Nube.actualizar();
  },

  // Puntos y rutas: el supervisor los publica; los demás los reciben
  compartirPuntos: function () {
    var marca = localStorage.getItem(Nube.PUNTOS_PENDIENTES);

    if (marca && Sesion.actual().rol === 'supervisor') {
      return Nube.escribir('catalogo', {
        // Como texto: Firebase borra las listas vacías
        datos: JSON.stringify({ puntos: Ubicaciones.ajustes(), rutas: Ubicaciones.rutasCambiadas() })
      }).then(function () {
        if (localStorage.getItem(Nube.PUNTOS_PENDIENTES) === marca) {
          localStorage.removeItem(Nube.PUNTOS_PENDIENTES);
        }
      });
    }

    return Nube.leer('catalogo').then(function (catalogo) {
      if (!catalogo || localStorage.getItem(Nube.PUNTOS_PENDIENTES)) { return; }
      var datos = JSON.parse(catalogo.datos);
      localStorage.setItem(Ubicaciones.CLAVE, JSON.stringify(datos.puntos));
      localStorage.setItem(Ubicaciones.CLAVE_RUTAS, JSON.stringify(datos.rutas));
    });
  },

  compartirAtencion: function () {
    var pendientes = JSON.parse(localStorage.getItem(Nube.ATENCION_PENDIENTE) || '{}');
    var envios = Object.keys(pendientes).map(function (folio) {
      return Nube.escribir('atencion/' + folio, pendientes[folio]);
    });

    return Promise.all(envios).then(function () {
      localStorage.removeItem(Nube.ATENCION_PENDIENTE);
      return Nube.leer('atencion');
    }).then(function (remota) {
      localStorage.setItem(Tickets.CLAVE_ATENCION,
        JSON.stringify(Object.assign({}, Tickets.atencion(), remota)));
    });
  },

  /* Envía y recibe. Cada parte falla por separado. */
  actualizar: function () {
    if (Nube.enCurso) { return Nube.enCurso; }
    if (!Sesion.actual() || !navigator.onLine) { return Promise.resolve(); }

    function avisar(error) { console.log('[nube]', error.message); }

    Nube.enCurso = Nube.token().then(function (token) {
      if (!token) { return; }
      var tareas = [
        Nube.compartirPuntos().catch(avisar),
        Nube.compartirAtencion().catch(avisar),
        Nube.descargar('tickets', 30).catch(avisar)
      ];
      if (Sesion.actual().rol === 'supervisor') {
        tareas.push(Nube.descargar('rondines', 200).catch(avisar));
      }
      return Promise.all(tareas).then(function () {
        window.dispatchEvent(new CustomEvent('checkin-nube'));
      });
    }).catch(avisar).then(function () { Nube.enCurso = null; });

    return Nube.enCurso;
  }
};

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () { Nube.actualizar(); });
  window.addEventListener('online', function () { Nube.actualizar(); });
  window.addEventListener('hashchange', function () { Nube.actualizar(); });
  window.addEventListener('checkin-sincronizado', function () { Nube.actualizar(); });
  setInterval(function () {
    if (!document.hidden) { Nube.actualizar(); }
  }, 30000);
}
