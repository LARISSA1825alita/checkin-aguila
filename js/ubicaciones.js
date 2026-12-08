/* =========================================================
   ubicaciones.js – Puntos de control (solo supervisor)
   Agregar, editar y eliminar puntos, fijar su posición (mapa o GPS)
   y elegir en qué rutas aparecen.
   api/puntos.json y api/rutas.json son la base y no se tocan: los
   cambios se guardan aparte, se ponen encima y se comparten (nube.js).
   (En IndexedDB se perderían al recargar los catálogos.)
   ========================================================= */
var ICONO_EDITAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
var ICONO_ELIMINAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';

var Ubicaciones = {
  CLAVE: 'checkin_ubicaciones',   // cambios por punto
  CLAVE_RUTAS: 'checkin_rutas',   // lista de puntos por ruta
  editando: null,                 // idPunto del formulario abierto

  ajustes: function () {
    return JSON.parse(localStorage.getItem(Ubicaciones.CLAVE) || '{}');
  },

  rutasCambiadas: function () {
    return JSON.parse(localStorage.getItem(Ubicaciones.CLAVE_RUTAS) || '{}');
  },

  // Suma los datos nuevos a los cambios que ya tenía el punto
  guardar: function (idPunto, cambios) {
    var todos = Ubicaciones.ajustes();
    todos[idPunto] = Object.assign({}, todos[idPunto], cambios);
    localStorage.setItem(Ubicaciones.CLAVE, JSON.stringify(todos));
    Nube.puntosCambiados();
  },

  /* Catálogo de puntos: base + cambios + nuevos - eliminados */
  puntos: function (base) {
    var cambios = Ubicaciones.ajustes();
    var enBase = {};
    var lista = base.map(function (punto) {
      enBase[punto.idPunto] = true;
      return Object.assign({}, punto, cambios[punto.idPunto]);
    });
    Object.keys(cambios).forEach(function (id) {
      if (!enBase[id] && cambios[id].nombrePunto) { lista.push(cambios[id]); }
    });
    return lista.filter(function (punto) { return !punto.eliminado; });
  },

  /* Rutas con su lista de puntos actualizada */
  rutas: function (base) {
    var cambiadas = Ubicaciones.rutasCambiadas();
    var cambios = Ubicaciones.ajustes();
    return base.map(function (ruta) {
      var ids = cambiadas[ruta.idRuta] || ruta.puntosOrdenados;
      return Object.assign({}, ruta, {
        puntosOrdenados: ids.filter(function (id) { return !(cambios[id] && cambios[id].eliminado); })
      });
    });
  },

  mostrar: function () {
    var contenedor = document.getElementById('lista-ubicaciones');

    return Promise.all([
      leerCatalogo('puntos.json', 'checklists_zona'),
      leerCatalogo('rutas.json', 'rutas_control')
    ]).then(function (datos) {
      contenedor.innerHTML = datos[0].map(function (punto) {
        var enRutas = datos[1]
          .filter(function (ruta) { return ruta.puntosOrdenados.indexOf(punto.idPunto) !== -1; })
          .map(function (ruta) { return ruta.nombreRuta; });
        var html = '<article class="card" data-punto="' + escaparHTML(punto.idPunto) + '">' +
          '<div class="punto-card__cabecera">' +
          '<h3>' + escaparHTML(punto.nombrePunto) + '</h3>' +
          '<button type="button" class="btn-icono" data-accion="editar" title="Editar" aria-label="Editar ' +
          escaparHTML(punto.nombrePunto) + '">' + ICONO_EDITAR + '</button>' +
          '<button type="button" class="btn-icono btn-icono--peligro" data-accion="eliminar" title="Eliminar" aria-label="Eliminar ' +
          escaparHTML(punto.nombrePunto) + '">' + ICONO_ELIMINAR + '</button>' +
          '</div>' +
          '<p class="muted">Código de zona: <strong>' + escaparHTML(punto.codigoZona) + '</strong></p>' +
          '<p class="muted">Rutas: ' + escaparHTML(enRutas.join(', ') || 'ninguna') + '</p>';

        if (punto.esInteriorSinGPS) {
          html += '<p class="muted">Interior sin GPS: se valida con el código.</p>';
        } else {
          html += '<p class="muted">' + punto.latitudRef.toFixed(5) + ', ' + punto.longitudRef.toFixed(5) +
            ' · radio ' + punto.radioGeocercaMetros + ' m</p>' +
            '<button type="button" class="btn btn--primary" data-accion="mapa">Elegir en el mapa</button>' +
            '<button type="button" class="btn" data-accion="aqui">Usar mi ubicación actual</button>';
        }
        return html + '</article>';
      }).join('');
    });
  },

  // El punto tal como está hoy
  buscar: function (idPunto) {
    return leerCatalogo('puntos.json', 'checklists_zona').then(function (puntos) {
      return puntos.filter(function (p) { return p.idPunto === idPunto; })[0];
    });
  },

  fijar: function (idPunto, lat, lng) {
    Ubicaciones.guardar(idPunto, { latitudRef: lat, longitudRef: lng });
    toast('Ubicación guardada');
    return Ubicaciones.mostrar();
  },

  elegirEnMapa: function (idPunto) {
    if (!navigator.onLine) {
      toast('El mapa necesita conexión');
      return;
    }
    Ubicaciones.buscar(idPunto).then(function (punto) {
      return Mapa.elegir(punto.latitudRef, punto.longitudRef, punto.radioGeocercaMetros);
    }).then(function (elegido) {
      if (elegido) { return Ubicaciones.fijar(idPunto, elegido.lat, elegido.lng); }
    });
  },

  fijarAqui: function (idPunto) {
    Geo.obtenerPosicion().then(function (posicion) {
      if (posicion.precisionMetros > 40) {
        toast('GPS poco preciso (' + Math.round(posicion.precisionMetros) + ' m). Intenta al aire libre');
        return;
      }
      return Ubicaciones.fijar(idPunto, posicion.lat, posicion.lng);
    }).catch(function (error) {
      toast(error.message || 'No se pudo obtener la ubicación');
    });
  },

  /* ---------- Formulario: punto nuevo (sin id) o edición ---------- */
  abrirFormulario: function (idPunto) {
    return Promise.all([
      leerCatalogo('puntos.json', 'checklists_zona'),
      leerCatalogo('rutas.json', 'rutas_control')
    ]).then(function (datos) {
      var punto = datos[0].filter(function (p) { return p.idPunto === idPunto; })[0];
      Ubicaciones.editando = idPunto || null;

      document.getElementById('form-punto').reset();
      document.getElementById('punto-error').textContent = '';
      document.getElementById('punto-titulo').textContent = punto ? 'Editar punto' : 'Nuevo punto';
      if (punto) {
        document.getElementById('punto-nombre').value = punto.nombrePunto;
        document.getElementById('punto-codigo').value = punto.codigoZona;
        document.getElementById('punto-interior').checked = punto.esInteriorSinGPS;
        document.getElementById('punto-radio').value = punto.radioGeocercaMetros;
        document.getElementById('punto-checklist').value = punto.checklistItems.join('\n');
      }
      document.getElementById('punto-rutas').innerHTML = datos[1].map(function (ruta) {
        var marcada = ruta.puntosOrdenados.indexOf(idPunto) !== -1 ? ' checked' : '';
        return '<label class="opcion"><input type="checkbox" value="' + escaparHTML(ruta.idRuta) + '"' +
          marcada + '> ' + escaparHTML(ruta.nombreRuta) + '</label>';
      }).join('');
      document.getElementById('dlg-punto').showModal();
    });
  },

  guardarFormulario: function () {
    var aviso = document.getElementById('punto-error');
    var nombre = document.getElementById('punto-nombre').value.trim();
    var codigo = document.getElementById('punto-codigo').value.trim().toUpperCase();
    var radio = Number(document.getElementById('punto-radio').value);
    var items = document.getElementById('punto-checklist').value.split('\n')
      .map(function (t) { return t.trim(); })
      .filter(function (t) { return t; });

    return Promise.all([
      leerCatalogo('puntos.json', 'checklists_zona'),
      leerCatalogo('rutas.json', 'rutas_control')
    ]).then(function (datos) {
      var id = Ubicaciones.editando || 'P-' + Date.now();
      var repetido = datos[0].some(function (p) { return p.idPunto !== id && p.codigoZona === codigo; });

      if (!nombre || !codigo || !items.length) {
        aviso.textContent = 'Escribe nombre, código y al menos una revisión';
        return;
      }
      if (repetido) {
        aviso.textContent = 'Ese código de zona ya lo usa otro punto';
        return;
      }
      if (!(radio >= 10 && radio <= 500)) {
        aviso.textContent = 'El radio debe estar entre 10 y 500 metros';
        return;
      }

      var cambios = {
        idPunto: id,
        nombrePunto: nombre,
        codigoZona: codigo,
        esInteriorSinGPS: document.getElementById('punto-interior').checked,
        radioGeocercaMetros: radio,
        checklistItems: items
      };
      // Un punto nuevo arranca donde está el primero; después se ajusta en el mapa
      if (!Ubicaciones.editando) {
        cambios.latitudRef = datos[0].length ? datos[0][0].latitudRef : 18.8506;
        cambios.longitudRef = datos[0].length ? datos[0][0].longitudRef : -99.2003;
      }
      Ubicaciones.guardar(id, cambios);

      // En las rutas marcadas se agrega al final; en las demás se quita
      var rutas = Ubicaciones.rutasCambiadas();
      var marcadas = Array.prototype.map.call(
        document.querySelectorAll('#punto-rutas input:checked'), function (c) { return c.value; });
      datos[1].forEach(function (ruta) {
        var ids = ruta.puntosOrdenados.slice();
        var posicion = ids.indexOf(id);
        var debeEstar = marcadas.indexOf(ruta.idRuta) !== -1;
        if (debeEstar && posicion === -1) { ids.push(id); }
        if (!debeEstar && posicion !== -1) { ids.splice(posicion, 1); }
        rutas[ruta.idRuta] = ids;
      });
      localStorage.setItem(Ubicaciones.CLAVE_RUTAS, JSON.stringify(rutas));

      document.getElementById('dlg-punto').close();
      toast(Ubicaciones.editando || cambios.esInteriorSinGPS
        ? 'Punto guardado'
        : 'Punto creado. Ahora fija su ubicación');
      return Ubicaciones.mostrar();
    });
  },

  eliminar: function (idPunto) {
    if (!confirm('¿Eliminar este punto de todas las rutas?')) { return; }
    Ubicaciones.guardar(idPunto, { eliminado: true });
    Ubicaciones.mostrar();
  },

  restaurarTodo: function () {
    if (!confirm('¿Volver al catálogo original? Se pierden los cambios de este dispositivo.')) { return; }
    localStorage.removeItem(Ubicaciones.CLAVE);
    localStorage.removeItem(Ubicaciones.CLAVE_RUTAS);
    Nube.puntosCambiados();
    Ubicaciones.mostrar();
  }
};

document.addEventListener('DOMContentLoaded', function () {
  document.getElementById('lista-ubicaciones').addEventListener('click', function (evento) {
    var boton = evento.target.closest('button[data-accion]');
    if (!boton) { return; }
    var idPunto = boton.closest('[data-punto]').dataset.punto;
    var acciones = {
      mapa: Ubicaciones.elegirEnMapa,
      aqui: Ubicaciones.fijarAqui,
      editar: Ubicaciones.abrirFormulario,
      eliminar: Ubicaciones.eliminar
    };
    acciones[boton.dataset.accion](idPunto);
  });

  document.getElementById('btn-punto-nuevo').addEventListener('click', function () {
    Ubicaciones.abrirFormulario(null);
  });
  document.getElementById('btn-puntos-restaurar').addEventListener('click', Ubicaciones.restaurarTodo);
  document.getElementById('form-punto').addEventListener('submit', function (evento) {
    evento.preventDefault();
    Ubicaciones.guardarFormulario();
  });
  document.getElementById('btn-punto-cancelar').addEventListener('click', function () {
    document.getElementById('dlg-punto').close();
  });
  Ubicaciones.mostrar();
});

window.addEventListener('hashchange', function () {
  if (location.hash === '#puntos') { Ubicaciones.mostrar(); }
});
window.addEventListener('checkin-nube', function () { Ubicaciones.mostrar(); });
