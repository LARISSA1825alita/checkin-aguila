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
  geocerca.js       Haversine y validación de geocerca            (I4)
  rondin.js         Flujo del rondín, secuencia y checklist       (I4)
  tickets.js        Tickets automáticos                           (I5)
  panel.js          Panel de supervisión                          (I5)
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
| `shell-v1` | HTML, CSS, JS, iconos, manifest | **Cache First** (precaché en `install`) |
| `datos-v1` | `api/rutas.json`, `api/puntos.json` (con checklists), `api/inspectores.json` | **Cache First con TTL de 24 h** |
| `dinamico-v1` | `api/tickets.json`, historial | **Network First** con límite de **30** entradas (FIFO) |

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

Base de datos `checkin_aguila`, versión 1. Los stores se crean en `onupgradeneeded`.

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

## Background Sync y Geocercas

_Secciones a documentar por los integrantes 3 y 4._
