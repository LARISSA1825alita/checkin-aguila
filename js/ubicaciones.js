/* =========================================================
   ubicaciones.js – Puntos de control (solo supervisor)
   El catálogo es api/puntos.json. Aquí se puede fijar (en el mapa o con el GPS)
   la posición y el radio de un punto exterior; el ajuste se guarda en este dispositivo.
   Va aparte de IndexedDB porque la carga de catálogos lo sobrescribiría.
   ========================================================= */
var Ubicaciones = {
  CLAVE: 'checkin_ubicaciones',

  ajustes: function () {
    return JSON.parse(localStorage.getItem(Ubicaciones.CLAVE) || '{}');
  },

  guardar: function (idPunto, ajuste) {
    var todos = Ubicaciones.ajustes();
    if (ajuste) {
      todos[idPunto] = ajuste;
    } else {
      delete todos[idPunto];
    }
    localStorage.setItem(Ubicaciones.CLAVE, JSON.stringify(todos));
  },

  // Devuelve el punto con el ajuste del dispositivo encima
  aplicar: function (punto) {
    return Object.assign({}, punto, Ubicaciones.ajustes()[punto.idPunto]);
  },

  mostrar: function () {
    var contenedor = document.getElementById('lista-ubicaciones');

    return leerCatalogo('puntos.json', 'checklists_zona').then(function (puntos) {
      var ajustes = Ubicaciones.ajustes();

      contenedor.innerHTML = puntos.map(function (original) {
        var punto = Ubicaciones.aplicar(original);
        var html = '<article class="card" data-punto="' + punto.idPunto + '">' +
          '<h3>' + escaparHTML(punto.nombrePunto) + '</h3>' +
          '<p class="muted">Código de zona: <strong>' + escaparHTML(punto.codigoZona) + '</strong></p>';

        if (punto.esInteriorSinGPS) {
          return html + '<p class="muted">Interior sin GPS: se valida con el código.</p></article>';
        }
        return html +
          '<p class="muted">' + punto.latitudRef.toFixed(5) + ', ' + punto.longitudRef.toFixed(5) +
          (ajustes[punto.idPunto] ? ' · ajustado en este dispositivo' : '') + '</p>' +
          '<label for="radio-' + punto.idPunto + '">Radio de la geocerca (metros)</label>' +
          '<input type="number" id="radio-' + punto.idPunto + '" min="10" max="500" value="' +
          punto.radioGeocercaMetros + '">' +
          '<button type="button" class="btn btn--primary" data-accion="mapa">Elegir en el mapa</button>' +
          '<button type="button" class="btn" data-accion="aqui">Usar mi ubicación actual</button>' +
          (ajustes[punto.idPunto]
            ? '<button type="button" class="btn" data-accion="restaurar">Restaurar original</button>'
            : '') +
          '</article>';
      }).join('');
    });
  },

  leerRadio: function (idPunto) {
    var radio = Number(document.getElementById('radio-' + idPunto).value);
    if (!(radio >= 10 && radio <= 500)) {
      toast('El radio debe estar entre 10 y 500 metros');
      return null;
    }
    return radio;
  },

  fijar: function (idPunto, lat, lng, radio) {
    Ubicaciones.guardar(idPunto, { latitudRef: lat, longitudRef: lng, radioGeocercaMetros: radio });
    toast('Ubicación guardada');
    return Ubicaciones.mostrar();
  },

  elegirEnMapa: function (idPunto) {
    var radio = Ubicaciones.leerRadio(idPunto);
    if (radio === null) { return; }
    if (!navigator.onLine) {
      toast('El mapa necesita conexión');
      return;
    }
    leerCatalogo('puntos.json', 'checklists_zona').then(function (puntos) {
      var punto = Ubicaciones.aplicar(puntos.filter(function (p) { return p.idPunto === idPunto; })[0]);
      return Mapa.elegir(punto.latitudRef, punto.longitudRef, radio);
    }).then(function (elegido) {
      if (elegido) { return Ubicaciones.fijar(idPunto, elegido.lat, elegido.lng, radio); }
    });
  },

  fijarAqui: function (idPunto) {
    var radio = Ubicaciones.leerRadio(idPunto);
    if (radio === null) { return; }
    Geo.obtenerPosicion().then(function (posicion) {
      if (posicion.precisionMetros > 40) {
        toast('GPS poco preciso (' + Math.round(posicion.precisionMetros) + ' m). Intenta al aire libre');
        return;
      }
      return Ubicaciones.fijar(idPunto, posicion.lat, posicion.lng, radio);
    }).catch(function (error) {
      toast(error.message || 'No se pudo obtener la ubicación');
    });
  }
};

document.addEventListener('DOMContentLoaded', function () {
  document.getElementById('lista-ubicaciones').addEventListener('click', function (evento) {
    var boton = evento.target.closest('button[data-accion]');
    if (!boton) { return; }
    var idPunto = boton.closest('[data-punto]').dataset.punto;

    if (boton.dataset.accion === 'mapa') {
      Ubicaciones.elegirEnMapa(idPunto);
    } else if (boton.dataset.accion === 'aqui') {
      Ubicaciones.fijarAqui(idPunto);
    } else {
      Ubicaciones.guardar(idPunto, null);
      Ubicaciones.mostrar();
    }
  });
  Ubicaciones.mostrar();
});

window.addEventListener('hashchange', function () {
  if (location.hash === '#puntos') { Ubicaciones.mostrar(); }
});
