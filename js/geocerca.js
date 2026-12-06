/* =========================================================
   geocerca.js – Motor de geocercas (Integrante 4)
   RN-01: precisión válida <= 40 m; bloquear si distancia > radioGeocercaMetros.
   RN-02: Plan B (codigoZona) si es interior, TIMEOUT o precisión > 100 m.
   ========================================================= */
var Geocerca = {
  /* Radio medio de la Tierra en metros (esfera WGS84 aproximada). */
  RADIO_TIERRA_M: 6371000,

  /* Haversine: distancia en metros entre dos coordenadas en grados. */
  distanciaMetros: function (lat1, lng1, lat2, lng2) {
    var aRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * aRad;
    var dLng = (lng2 - lng1) * aRad;
    var senLat = Math.sin(dLat / 2);
    var senLng = Math.sin(dLng / 2);
    var a = senLat * senLat +
      Math.cos(lat1 * aRad) * Math.cos(lat2 * aRad) * senLng * senLng;
    var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Geocerca.RADIO_TIERRA_M * c;
  },

  /* RN-01: con precisión válida (<= 40 m) solo se permite si está dentro del radio.
     Si la precisión es peor, no bloquea por distancia (Plan B lo decide RN-02).
     punto usa latitudRef / longitudRef / radioGeocercaMetros. */
  validar: function (punto, posicion) {
    var distancia = Geocerca.distanciaMetros(
      posicion.lat,
      posicion.lng,
      punto.latitudRef,
      punto.longitudRef
    );
    var distanciaRedondeada = Math.round(distancia);
    var metrosFuera = Math.max(0, distanciaRedondeada - punto.radioGeocercaMetros);
    var dentro = distancia <= punto.radioGeocercaMetros;

    if (posicion.precisionMetros <= 40 && !dentro) {
      return {
        permitido: false,
        distanciaMetros: distanciaRedondeada,
        metrosFuera: metrosFuera,
        metodoValidacion: null,
        mensaje: 'Estás a ' + metrosFuera + ' m fuera de la geocerca (radio ' +
          punto.radioGeocercaMetros + ' m)'
      };
    }

    return {
      permitido: true,
      distanciaMetros: distanciaRedondeada,
      metrosFuera: 0,
      metodoValidacion: 'gps_geocerca'
    };
  }
};
