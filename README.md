# CheckIn Águila

PWA offline-first para control de rondines, mantenimiento preventivo y auditoría de infraestructura.

- 100 % JavaScript Vanilla (sin frameworks ni librerías)
- Sin `async/await`: solo `new Promise`, `.then()`, `.catch()` y `Promise.all()`
- Desplegada en GitHub Pages con rutas relativas (`./`)

## Estructura

```
index.html          App Shell (cabecera, vistas, navegación inferior)
manifest.json       Instalabilidad
sw.js               Service Worker: estrategias de caché + Background Sync
css/styles.css      Estilos mobile-first
api/*.json          API REST simulada (catálogos y tickets)
icons/              Iconos 192, 512 y apple-touch-icon
js/
  app.js            Arranque, navegación y estado de red          (I1)
  install.js        Botón de instalación y guía iOS               (I1)
  db-helper.js      IndexedDB + Outbox                            (I2)
  geo-helper.js     Geolocalización con pre-permiso               (I3)
  camera-helper.js  Cámara con pre-permiso y compresión           (I3)
  sync-helper.js    Programa el Background Sync desde la página   (I3)
  geocerca.js       Haversine y validación de geocerca            (I4)
  rondin.js         Flujo del rondín, secuencia y checklist       (I4)
  tickets.js        Tickets automáticos                           (I5)
  panel.js          Panel de supervisión y bitácora               (I5)
  sesion.js         Inicio de sesión y roles                      (I5)
  ubicaciones.js    Puntos de control del supervisor              (I5)
  mapa.js           Selector de ubicación en el mapa              (I5)
```

## Equipo

| Integrante | Módulo | Issues |
| --- | --- | --- |
| 1 | Arquitectura base, Cache API e instalabilidad | etiqueta `integrante-1` |
| 2 | IndexedDB y patrón Outbox | etiqueta `integrante-2` |
| 3 | Background Sync, `geo-helper.js` y `camera-helper.js` | etiqueta `integrante-3` |
| 4 | Geocercas (Haversine), secuencia de ruta y checklist | etiqueta `integrante-4` |
| 5 | Tickets automáticos y panel de supervisión | etiqueta `integrante-5` |

## Flujo de trabajo con ramas

```
feature/integrante-N  →  dev  →  main (producción / GitHub Pages)
```

- **`main` está protegida:** nadie puede hacer push directo; solo entra por Pull Request desde `dev`.
- **`dev`** es la rama por defecto: aquí se juntan los cambios de todos.
- Cada integrante trabaja en su propia rama:

```bash
git checkout dev
git pull
git checkout -b feature/integrante-2
# ... commits por funcionalidad ...
git push -u origin feature/integrante-2
```

Después abrir un Pull Request de `feature/integrante-N` hacia `dev`.

## Estrategias de caché (`sw.js`)

| Caché | Qué guarda | Estrategia |
| --- | --- | --- |
| `shell-v15` | HTML, CSS, JS, iconos, manifest | **Cache First** (precaché en `install`) |
| `datos-v15` | `api/rutas.json`, `api/puntos.json` (con checklists), `api/inspectores.json` | **Cache First con TTL de 24 h** |
| `dinamico-v15` | `api/tickets.json`, historial | **Network First** con límite de **30** entradas (FIFO) |

### Cache First (App Shell)
Se busca en la caché; si no está, se va a la red. Así la app abre sin conexión.

### Cache First con TTL
Al guardar una respuesta se le agrega la cabecera `x-sw-timestamp` con la hora actual.
Al leerla:

1. Si existe y tiene menos de 24 h → se usa la caché.
2. Si venció → se pide a la red y se guarda de nuevo con nueva fecha.
3. Si venció y **no hay red** → se usa la copia vieja, para que el guardia pueda terminar el turno offline.

### Network First con FIFO
Se intenta la red para ver los tickets más recientes; si falla, se usa la caché.
Después de guardar, si hay más de 30 entradas se borra la primera de `cache.keys()`
(es la más antigua, porque las devuelve en orden de inserción).

### Versionado
Al cambiar `VERSION` en `sw.js`, el evento `activate` borra todas las cachés que no
correspondan a la versión actual.

## Instalación

- **Android / Chrome:** botón *Instalar* en *Ajustes* (evento `beforeinstallprompt`).
- **iPhone / Safari:** *Ajustes → Ver cómo instalar en iPhone*: Compartir → Agregar a inicio.

## Probar en local

```bash
python3 -m http.server 8765
```

Abrir `http://localhost:8765` (el Service Worker funciona en `localhost` sin HTTPS).

## IndexedDB y patrón Outbox (`js/db-helper.js`)

Base de datos `checkin_aguila`, versión 2 (agrega el store `nube` para la credencial y la copia de lo que viene de otros teléfonos). Los stores se crean en `onupgradeneeded`.

| Object Store | Clave (`keyPath`) | Índice | Qué guarda |
| --- | --- | --- | --- |
| `rutas_control` | `idRuta` | — | Rutas descargadas de `api/rutas.json` |
| `checklists_zona` | `idPunto` | — | Puntos con sus `checklistItems` (`api/puntos.json`) |
| `outbox_rondines` | `folioRondin` | `estatusSync` | Registros de rondín por enviar |
| `ordenes_mantenimiento` | `folioTicket` | `estatusSync` | Tickets de mantenimiento por enviar |

**Funciones (todas regresan una Promesa):**

- `DB.abrir()`, `DB.agregar(store, objeto)`, `DB.obtener(store, clave)`,
  `DB.listar(store, indice, valor)`, `DB.actualizar(store, objeto)`, `DB.eliminar(store, clave)`
- `Outbox.encolarRondin(registro)`, `Outbox.encolarTicket(ticket)`,
  `Outbox.pendientes()`, `Outbox.marcarSincronizado(store, clave)`

**Estados de `estatusSync`:**

| Estado | Significado |
| --- | --- |
| `pendiente` | Guardado en el teléfono, falta enviarlo |
| `escalado` | Ticket de prioridad `critica` pendiente de enviar (se atiende primero) |
| `sincronizado` | Ya se envió; queda **bloqueado** (RN-07: `DB.actualizar` rechaza cambios) |

Al abrir la app, `cargarCatalogos()` descarga rutas y puntos con `Promise.all()` y los guarda en IndexedDB.

`Outbox.encolarRondin` y `Outbox.encolarTicket` programan el envío llamando a `Sync.programar()` cuando la página ya cargó `sync-helper.js`. `Outbox.pendientes()` devuelve los tickets `escalado` antes que los `pendiente`. `Outbox.marcarSincronizado` es la única vía para pasar a `sincronizado`; si el registro ya lo está, resuelve sin volver a escribir. `DB.actualizar` y `DB.eliminar` rechazan cualquier otro cambio (RN-07).

## Background Sync (`sw.js` + `js/sync-helper.js`)

Al guardar un rondín o un ticket, `Outbox.encolarRondin` / `Outbox.encolarTicket` escriben en IndexedDB y programan el envío.

| Navegador | Cómo se envía |
| --- | --- |
| Chrome / Android (`SyncManager`) | `registration.sync.register('sync-outbox')`. El service worker lo procesa con `sync` aunque la PWA se haya cerrado. |
| Safari / iOS (sin `SyncManager`) | `window.addEventListener('online')` pide el mismo envío al service worker. Solo corre con la app abierta. |

El service worker (`importScripts` de `db-helper.js`, `config.js` y `nube.js`):

1. Lee `Outbox.pendientes()` (rondines `pendiente` y tickets `pendiente` o `escalado`; los críticos van primero).
2. Sube cada registro a Firebase Realtime Database. Si no hay sesión en la nube se quedan `pendiente`; si falla la red, el Background Sync reintenta.
3. Marca cada registro con `Outbox.marcarSincronizado`. Si ya estaba sincronizado, la llamada resuelve y el lote sigue.
4. Avisa a las ventanas abiertas con `postMessage`.

La página muestra un toast y dispara `checkin-sincronizado` (o `checkin-sync-error`) para que el panel se actualice.

## Hardware ético (`geo-helper.js` y `camera-helper.js`)

Ningún sensor se activa al abrir la aplicación. Primero aparece una tarjeta que explica para qué se usa; el permiso del navegador llega solo si la persona pulsa continuar.

**Ubicación** — `Geo.obtenerPosicion()` resuelve `{ lat, lng, precisionMetros, calidad }`.

| `calidad` | Precisión |
| --- | --- |
| `valida` | `<= 40 m` (la que RN-01 puede usar para bloquear por distancia) |
| `aceptable` | entre 40 m y 100 m |
| `baja` | `> 100 m` (RN-02: Plan B) |

Si cancelan, el GPS hace timeout o niegan el permiso, la promesa se rechaza con `error.code`: `CANCELADO`, `TIMEOUT`, `PERMISSION_DENIED`, `POSITION_UNAVAILABLE` o `NO_GPS`. La fórmula de Haversine sigue en `geocerca.js`.

**Cámara** — `Camara.tomarEvidencia()` resuelve un JPEG en data URL. RN-06: el frame se dibuja en `#canvas-compresion` a un ancho máximo de 800 px y calidad 0.7. Al capturar o cancelar se llama `track.stop()`. `error.code`: `CANCELADO`, `SIN_CAMARA` o `SIN_VIDEO`.

El `<video id="camara-video" autoplay playsinline muted>` evita que iOS abra el video a pantalla completa.

## Geocercas (`js/geocerca.js`)

Motor de distancia y validación de punto (Integrante 4). Vanilla JS, sin librerías.

**Haversine** — `Geocerca.distanciaMetros(lat1, lng1, lat2, lng2)` usa el radio medio de la Tierra `R = 6 371 000 m`:

1. Convierte las diferencias de latitud y longitud a radianes.
2. `a = sin²(Δφ/2) + cos(φ₁)·cos(φ₂)·sin²(Δλ/2)`
3. `c = 2·atan2(√a, √(1−a))`
4. Distancia = `R·c` (metros).

Los puntos de `api/puntos.json` traen `latitudRef`, `longitudRef` y `radioGeocercaMetros`.

**RN-01** — `Geocerca.validar(punto, posicion)`:

| Condición | Resultado |
| --- | --- |
| `precisionMetros <= 40` y distancia > radio | `permitido: false` e indica `metrosFuera` |
| Fuera del radio y precisión > 40 m | `permitido: false` y se pide `codigoZona` (Plan B) |
| Dentro del radio | `permitido: true` y `metodoValidacion: 'gps_geocerca'` |

La precisión la clasifica antes `Geo.obtenerPosicion()` (Integrante 3). Si la calidad es `baja` (> 100 m) o el punto es interior, entra el Plan B (RN-02).

**RN-02 — Plan B** — verificación física con el código rotulado en la zona:

| Condición | Acción |
| --- | --- |
| `esInteriorSinGPS: true` | No se exige GPS; se pide `codigoZona` |
| Error GPS `TIMEOUT`, `POSITION_UNAVAILABLE` o `NO_GPS` | Se pide `codigoZona` |
| `precisionMetros > 100` | Se pide `codigoZona` |

- `Geocerca.requierePlanB(punto, posicion, errorGps)` decide si aplica.
- `Geocerca.validarCodigo(punto, codigoIngresado)` compara con `punto.codigoZona`.
- Si coincide → `metodoValidacion: 'codigo_interior'`; si la geocerca GPS pasó → `'gps_geocerca'`.

## Flujo de rondín (`js/rondin.js`)

**RN-03 — secuencia:** al iniciar una ruta se pinta `#lista-puntos` con los `puntosOrdenados`. Solo el punto activo se puede registrar; el N no se habilita si el N-1 no está `registrado` u `omitido`. Omitir exige justificación `Acceso bloqueado` o `Área restringida`.

**RN-04 — checklist:** tras validar ubicación (GPS o Plan B) cada ítem de `checklistItems` pide `OK` / `Falla` / `No Aplica`. No se cierra el punto si falta alguno.

**RN-07 — timestamps:** `timestampInicio` y `timestampCierre` se toman con `Date.now()` (sin campos editables). El `RegistroRondin` se guarda con `Outbox.encolarRondin()`. Si hay alguna `Falla`, se llama a `Tickets.crearDesdeHallazgo()` (Integrante 5).

## Tickets de mantenimiento (`js/tickets.js`)

**RN-05 — ticket y foto obligatorios:** si el checklist tiene al menos una `Falla`, `rondin.js` llama a `Tickets.crearDesdeHallazgo(registro, itemsConFalla)`. Se abre un formulario que no se puede cerrar y pide:

- prioridad `baja` / `media` / `critica`
- descripción de la falla
- 1 fotografía con `Camara.tomarEvidencia()` (pre-permiso y compresión del Integrante 3)

La promesa se resuelve cuando el ticket ya está en `ordenes_mantenimiento`, y solo entonces el rondín avanza al siguiente punto. El ticket nace con `estatusAtencion: 'abierto'` y `estatusSync: 'pendiente'` (`'escalado'` si es crítico).

**Tablero** — `Tickets.mostrarTablero()` pinta `#lista-tickets` uniendo `api/tickets.json` (Network First) con `ordenes_mantenimiento`. Si un folio está en los dos lados, se muestra la copia local. Cada tarjeta enseña prioridad, punto, foto, `estatusAtencion` y si está pendiente de sincronizar. Se repinta al abrir la vista y al recibir `checkin-sincronizado`.

## Panel de supervisión (`js/panel.js`)

`Panel.mostrar()` pinta en `#panel-cumplimiento` una tarjeta por turno (`matutino`, `vespertino`, `nocturno`). El turno sale de la ruta de cada registro.

| Indicador | Cálculo |
| --- | --- |
| % de puntos visitados | puntos visitados / puntos de las rutas activas del turno |
| Omitidos con justificación | puntos cuyo último registro es una omisión, con su motivo |
| Tickets críticos | tickets `critica` originados en rondines del turno |

Se cuentan las últimas 24 horas (así el turno nocturno no se parte a medianoche) y cada punto una sola vez por ruta. Sin backend, los datos son los registrados en el mismo dispositivo.

## Escalamiento de incidencias críticas

Un ticket `critica` se guarda con `estatusSync: 'escalado'` (`Outbox.encolarTicket`) y se envía antes que los demás. Mientras `estatusAtencion` no sea `resuelto`:

- el panel muestra un aviso arriba con el punto y la descripción
- el tablero lo coloca primero, con borde rojo

El aviso depende de la prioridad y no de `estatusSync`, porque `escalado` pasa a `sincronizado` al enviarse y la falla sigue abierta.

## Sesión y roles (`js/sesion.js`)

Se entra con usuario (el `numeroEmpleado`, solo letras y números) y un código de 6 dígitos. `api/inspectores.json` guarda la huella SHA-256 (`crypto.subtle`) y no el código; los códigos se comparten fuera del repositorio. Cada rondín guarda el `idInspector`.

| Rol | Vistas |
| --- | --- |
| `seguridad` | Rondín, Tickets, Ajustes |
| `mantenimiento` | Tickets (puede atenderlos), Rondín, Ajustes |
| `supervisor` | Panel, Tickets (puede atenderlos), Puntos, Rondín, Ajustes |

El teléfono solo ordena las vistas; el acceso a los datos compartidos lo verifica Firebase con sus reglas.

## Puntos de control y atención de tickets

- **Puntos** (`js/ubicaciones.js`): el supervisor agrega, edita y elimina puntos, elige en qué rutas aparecen y fija su posición en el mapa (`js/mapa.js`, tiles de OpenStreetMap sin librerías, requiere conexión) o con el GPS (precisión de 40 m o mejor). Los cambios se comparten con los demás teléfonos; `api/puntos.json` y `api/rutas.json` son la base.
- **Atención:** `en_proceso` y `resuelto` se guardan aparte del ticket, que no se modifica (RN-07).
- **Bitácora:** el Panel lista los recorridos de las últimas 24 h con inspector, hora, ruta y turno, forma de validación, fallas y estado de sincronización.

## Estado de la conexión, avance del rondín y tolerancia

- **Indicador flotante:** reacciona a `online` / `offline` y cada 15 s pide el manifest con `HEAD`, para distinguir una red sin internet.
- **Avance del rondín:** se guarda por inspector (`localStorage`). Al volver a abrir la app sigue en el mismo punto, con sus respuestas; si faltaba el ticket de una falla, lo vuelve a pedir.
- **`toleranciaMinutos`:** se interpreta como el tiempo máximo entre cerrar un punto y el siguiente. Si se supera, la bitácora lo marca; no bloquea.

## Datos compartidos (`js/nube.js`)

Firebase por REST con `fetch`, sin librerías. Configuración en `js/config.js`.

| Dato | Quién escribe | Cuándo viaja |
| --- | --- | --- |
| Rondines y tickets | Todos (solo crear, RN-07) | Background Sync |
| Puntos y rutas | Supervisor | Al guardar o al volver la red |
| Atención de tickets | Mantenimiento y supervisor | Al marcar o al volver la red |

Lo recibido se actualiza al abrir o cambiar de vista y cada 30 s.

**Preparación en la consola de Firebase**

1. *Authentication*: activar correo y contraseña, y crear `emp001@checkin.app`, `emp002@checkin.app` y `emp003@checkin.app` (la contraseña es el código de acceso).
2. *Realtime Database → Reglas*: pegar `database.rules.json` y publicar.

Nunca subir la llave `adminsdk`.
