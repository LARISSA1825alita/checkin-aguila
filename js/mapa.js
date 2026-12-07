/* =========================================================
   mapa.js – Elegir una ubicación en el mapa (sin librerías)
   Pinta las imágenes (tiles) de OpenStreetMap. Se arrastra el mapa
   hasta dejar el punto bajo la mira del centro. Necesita conexión.
   ========================================================= */
var Mapa = {
  TILE: 256,
  ZOOM_MIN: 3,
  ZOOM_MAX: 19,
  vista: null, // { lat, lng, zoom, radio }

  // Coordenadas -> píxeles del mundo (proyección Web Mercator)
  aPixel: function (lat, lng, zoom) {
    var escala = Mapa.TILE * Math.pow(2, zoom);
    var seno = Math.sin(lat * Math.PI / 180);
    return {
      x: (lng + 180) / 360 * escala,
      y: (0.5 - Math.log((1 + seno) / (1 - seno)) / (4 * Math.PI)) * escala
    };
  },

  aCoordenadas: function (x, y, zoom) {
    var escala = Mapa.TILE * Math.pow(2, zoom);
    var n = Math.PI * (1 - 2 * y / escala);
    return {
      lat: Math.atan(Math.sinh(n)) * 180 / Math.PI,
      lng: x / escala * 360 - 180
    };
  },

  pintar: function () {
    var lienzo = document.getElementById('mapa');
    var capa = document.getElementById('mapa-tiles');
    var v = Mapa.vista;
    var centro = Mapa.aPixel(v.lat, v.lng, v.zoom);
    var izquierda = centro.x - lienzo.clientWidth / 2;
    var arriba = centro.y - lienzo.clientHeight / 2;
    var total = Math.pow(2, v.zoom);

    capa.innerHTML = '';
    for (var x = Math.floor(izquierda / Mapa.TILE); x * Mapa.TILE < izquierda + lienzo.clientWidth; x++) {
      for (var y = Math.floor(arriba / Mapa.TILE); y * Mapa.TILE < arriba + lienzo.clientHeight; y++) {
        if (x < 0 || y < 0 || x >= total || y >= total) { continue; }
        var imagen = document.createElement('img');
        imagen.alt = '';
        imagen.draggable = false;
        imagen.src = 'https://tile.openstreetmap.org/' + v.zoom + '/' + x + '/' + y + '.png';
        imagen.style.left = Math.round(x * Mapa.TILE - izquierda) + 'px';
        imagen.style.top = Math.round(y * Mapa.TILE - arriba) + 'px';
        capa.appendChild(imagen);
      }
    }

    // Círculo de la geocerca a escala
    var metrosPorPixel = 156543.03392 * Math.cos(v.lat * Math.PI / 180) / total;
    var diametro = 2 * v.radio / metrosPorPixel;
    var circulo = document.getElementById('mapa-radio');
    circulo.style.width = circulo.style.height = diametro + 'px';

    document.getElementById('mapa-coords').textContent = v.lat.toFixed(5) + ', ' + v.lng.toFixed(5);
  },

  mover: function (dx, dy) {
    var v = Mapa.vista;
    var centro = Mapa.aPixel(v.lat, v.lng, v.zoom);
    var nuevo = Mapa.aCoordenadas(centro.x - dx, centro.y - dy, v.zoom);
    v.lat = nuevo.lat;
    v.lng = nuevo.lng;
    Mapa.pintar();
  },

  acercar: function (pasos) {
    Mapa.vista.zoom = Math.min(Mapa.ZOOM_MAX, Math.max(Mapa.ZOOM_MIN, Mapa.vista.zoom + pasos));
    Mapa.pintar();
  },

  /* Resuelve { lat, lng } o null si se cancela. */
  elegir: function (lat, lng, radio) {
    var dialogo = document.getElementById('dlg-mapa');
    Mapa.vista = { lat: lat, lng: lng, zoom: 18, radio: radio };
    dialogo.returnValue = '';
    dialogo.showModal();
    Mapa.pintar();

    return new Promise(function (resolve) {
      dialogo.addEventListener('close', function () {
        resolve(dialogo.returnValue === 'guardar' ? { lat: Mapa.vista.lat, lng: Mapa.vista.lng } : null);
      }, { once: true });
    });
  }
};

document.addEventListener('DOMContentLoaded', function () {
  var lienzo = document.getElementById('mapa');
  var anterior = null;

  lienzo.addEventListener('pointerdown', function (evento) {
    anterior = { x: evento.clientX, y: evento.clientY };
    lienzo.setPointerCapture(evento.pointerId);
  });
  lienzo.addEventListener('pointermove', function (evento) {
    if (!anterior) { return; }
    Mapa.mover(evento.clientX - anterior.x, evento.clientY - anterior.y);
    anterior = { x: evento.clientX, y: evento.clientY };
  });
  function soltar() { anterior = null; }
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);

  document.getElementById('btn-mapa-mas').addEventListener('click', function () { Mapa.acercar(1); });
  document.getElementById('btn-mapa-menos').addEventListener('click', function () { Mapa.acercar(-1); });
});
