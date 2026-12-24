# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Fechas en ISO 8601. Aún no hay
versiones publicadas: todo va en «Sin publicar», agrupado por fase.

## [Sin publicar]

### Banco sobre las réplicas 3D originales, prototipo local (2026-12-23)
- `apps/web/prototipos/banco-3d`: la réplica 3D propia es la base y sobre ella se cambian o añaden piezas en sus anclajes, con el almacén y el motor del Banco. Genera un HTML suelto fuera del repo; los modelos no se versionan ni se publican, y no forma parte de la web.
- Arreglos (2026-12-24): tapas del punto rojo con bisagra, bocas de pistola pegadas a la corredera, sin anillo de adaptador a la vista, y cañón de la M4 horneado al aire para los guardamanos cortos.
- Ampliación: guardamanos, pistoletes, palancas, cuerpos, cargadores, bípodes, láseres, magnificadores y todo lo de la boca; la AK pasa a ser la modular. Un archivo por modelo, leído bajo demanda. Rótulos con el nombre completo, linterna y empuñadura separadas, solo linternas de pistola en las pistolas y sin las tapas sueltas del punto rojo.
- Los nombres de las partes se reparten por zonas en los rifles, en vez de quince a la vez.

### MVP del Banco de punta a punta (2026-12-23)
- `/embed/banco` y `/demo/socio` usan el motor real con la semilla real: en la SOPMOD M4 salen compatible, con adaptador, incompatible y «no sé», con motivo, fuente, confianza y fecha. Un montaje vacío (`sin_piezas`) no tiene veredicto.
- Réplica real sin lámina: esquema genérico de la familia AR impreso en el tapete, avisado como tal, que se entinta al montar. Las láminas de la carabina de ejemplo no se usan con productos reales.
- «Cambiar de réplica», con las que se pueden montar primero. Las que no tienen datos de ranuras lo dicen.
- El aviso de datos ficticios ya no sale con el catálogo real, y cada veredicto real enseña su fuente.
- Las marcas de ranura tienen nombre accesible (fallo de axe de #121).

### B8 · El entorno del Banco (2026-12-22)
- `/demo/banco` (solo local y preview) y `/embed/banco`: un banco de taller en penumbra donde la réplica, las piezas y los textos son un mismo sitio, sin paneles. Escena propia modelada y horneada con Cycles en dos luces; el haz del flexo sigue a lo que se mira. Las piezas candidatas son objetos a la misma escala: la que encaja vuela a su ranura y la que no se queda apartada con su motivo al lado.
- Motor de compatibilidad conectado al configurador, con adaptadores y un solo paso de deshacer (`store.transact`). Con 0 piezas no hay veredicto.
- Vista 3D perezosa del mismo banco, con ratón y teclado; «Ver como lista» completa; tema de la tienda ajustado para que siempre se lea.
- El catálogo del Banco ya no ofrece réplicas retiradas de las fichas.
- Vista 2D (`banco-2d`): materiales oscuros, textos de 14 px como mínimo, globos sin solape, resolutor solo para vistas `render` y saneado SVG más estricto.
- Contratos en `zod/mini`: el Banco sin 3D baja de 55 a 38 KB gz y su tope vuelve a 45.
- Con una sola réplica, el Banco arranca con ella sobre el tapete; las ranuras vacías se señalan en el raíl, la rosca o el brocal.
- Tras las revisiones de diseño, fidelidad y seguridad: cada veredicto nombra su fuente, los adaptadores montados se nombran, una réplica sin ilustrar no hereda la imagen de otra, y la ranura se cierra con un botón o pulsando el tapete. Procedencia de las láminas en `assets-src/banco-entorno/manifiesto.json`.
- Guía en `docs/banco/entorno.md`.

### B7 · Vista 2D con profundidad del Banco (2026-12-22)
- Paquete `@taller6mm/banco-2d`: `renderVista2D(snapshot, build, resolverActivo)` → SVG + piezas con nivel + avisos. Capas por plano, sombras de contacto y proyectadas (luz arriba-izquierda), luz de borde y neblina atmosférica con tokens de `packages/ui`; marcador honesto «sin ilustración todavía» (T0) cuando no hay ilustración; sin cotas; saneado de fragmentos SVG con lista blanca y re-serializado; accesible (`role="img"`, título y descripción por pieza). Diseño y límites en `docs/banco/vista-2d.md`; demo en `scripts/vista2d-demo.mjs`.

### Recorrido como tienda: demo, guion y catálogo (2026-12-22)
- `/demo/socio` empieza por lo que recibe la tienda, separa «qué funciona hoy», «qué no, todavía» y «qué te pediríamos», y pliega el código. El guion solo enseña lo que funciona e incluye una lista previa.
- Las 8 réplicas con ficha de fabricante y sin modelo se ven fuera de producción (antes, 404). Producción no cambia.
- Los filtros de marca y plataforma sirven para accesorios; si ninguna ficha tiene todas las palabras, salen las que tienen alguna, con aviso.
- Fichas más cortas: cotas sin dato en una línea, «Relación sin fuente» por grupo y títulos sin texto japonés (el nombre completo sigue en los datos).
- Informe con fricciones, argumento comercial y preguntas abiertas en `docs/informes/recorrido-tienda.md`.

### Fase 2 · Glock 17 Gen4 montable en el Banco (2026-12-23)
- Tokyo Marui Glock 17 Gen4 de gas (óptica, linterna y cargador), con fuente oficial, fecha y confianza en cada regla. El Micro Pro Sight sale «con adaptador», con su montura para Glock. Sin migración ni piezas nuevas. Detalle y límites en `docs/catalogo/banco-glock.md`.

### Fase 2 · AK y Hi-Capa montables en el Banco (2026-12-23)
- Tokyo Marui AK Storm (seis ranuras) e Hi-Capa 4.3 D.O.R de gas (tres), con fuente oficial, fecha y confianza en cada regla. Sin migración nueva: la semilla admite ahora un archivo `catalogo/banco-*.json` por réplica.
- Las tablas de compatibilidad de Tokyo Marui no se usan: prohíben reutilizar su contenido. Detalle y límites en `docs/catalogo/banco-ak-hicapa.md`.

### Fase 2 · Primera réplica montable del Banco (2026-12-22)
- Tokyo Marui SOPMOD M4 (Next Generation): siete ranuras, 17 piezas probadas y un adaptador, con fuente oficial, fecha y confianza en cada regla (`catalogo/banco-m4-sopmod.json`). El motor real da compatible, con adaptador, incompatible y «no sé»; hay un test por cada caso.
- Migración `core` 0010 (aditiva): `replica_slots` (ranuras de una sola réplica) e `interface_exclusions`. `construirSnapshot` emite las dos.
- Detalle y límites en `docs/catalogo/banco-m4-sopmod.md`.

### Fase 2 · Segunda revisión del embebido y del motor (2026-12-22)
- Motor 1.1.0: fuentes contradictorias, adaptadores descartados, ranuras de cardinalidad desconocida, cotas rotas y réplicas inexistentes ya no dan un veredicto positivo.
- Enlaces: todo build válido se puede volver a abrir (tope de 32 768 caracteres) y las piezas se comprueban siempre contra el catálogo.
- Embebido: `setBuild` antes de `ready`, aviso `taller6mm:error`, eco del socio sin bucle, contraste del tema resultante, `build-changed` con motivo y fuentes, y CORS para `integrity`. E2E con dos orígenes.
- Informe: `docs/informes/revision-adr-0015-0016.md`. Fechas de ADR-0015, ADR-0016 y del plan del MVP corregidas (21-12-2026).

### Fase 2 · T3a de la Trastienda: edición de interfaces y cotas (2026-12-16)
- Alta, edición, baja lógica y restauración de interfaces; alta, edición y «marcar sin dato» de cotas (de interfaces y plataformas). Una cota se guarda con fuente `https`, confianza y fecha de comprobación no futura, o queda sin dato con su motivo. Formularios que funcionan sin JavaScript (POST + redirección con aviso), errores atados a su campo con resumen enlazado, pantalla propia de confirmación para la baja, 0 KB de JS de cliente.
- Escritura segura reutilizable: `exigirEscritura`, CSRF y origen, freno de 30 escrituras por minuto y cuenta (falla cerrado), Zod estricto (NFC, límites, campos desconocidos rechazados), concurrencia optimista por `version` y errores sin detalles internos. `CUERPO_MAX` de la Trastienda sube de 8 a 32 KB.
- Cada cambio y su fila de `audit_log` (antes y después, actor, hash de IP con sal diaria, petición) van en el mismo lote y condicionados a la misma versión; un conflicto no deja auditoría. Reindexado de búsqueda con marca `reindex_pending` en la misma transacción (reintentable) e invalidación de la caché de filtros de 60 s.
- Migración `core` 0007 (aditiva): `version`, `updated_at` y `deleted_at` en `interfaces`, `version` y `updated_at` en `dimensions` y tabla `reindex_pending`. Las consultas públicas ignoran las interfaces dadas de baja. Runbook `docs/runbooks/trastienda-edicion.md`.

### Fase 2 · T2 de la Trastienda: lectura del catálogo (2026-12-16)
- `/trastienda/{plataformas,replicas,piezas,interfaces,relaciones,cotas}` y sus fichas: solo lectura, listas con búsqueda, filtros, orden y paginación siempre en SQL (parámetros validados con Zod; lo inválido se ignora con aviso), nivel de fidelidad, publicación (derivada de los activos) y estado de la fuente por separado, `is_demo` marcado, procedencia y licencia de los modelos, cotas con fuente, confianza y fecha (lo pendiente, «sin dato» con motivo) e historial del registro leído de `audit_log` (quién, cuándo y acción; sin IP ni petición).
- Autorización explícita `exigirLectura` (staff y admin) en cada ruta, límite de ritmo suave por sesión (120 lecturas por minuto y cuenta) y 0 KB de JavaScript de cliente. Las lecturas no se auditan (una fila por visita no aporta seguridad y gasta escrituras).
- Contrato con T3: el historial busca en `audit_log.entidad` los textos `plataforma`, `replica`, `pieza`, `interfaz`, `relacion` y `cota` (`ENTIDAD_AUDITORIA` en `packages/db/src/trastienda.ts`); las escrituras de T3 deben usar esos mismos.

### Fase 2 · T1 de la Trastienda: entrada y auditoría (2026-12-15)
- `/trastienda` solo con sesión: correo + contraseña (scrypt), una cuenta admin creada por `pnpm trastienda:crear-admin`, sin registro abierto; roles `staff` y `admin`. Sesión con cookie `__Host-`/`HttpOnly`/`SameSite=Lax`, CSRF y comprobación de origen, límite de ritmo y bloqueo progresivo, respuestas uniformes. Paquete `@taller6mm/auth` (sin dependencias nuevas).
- Migración `core` 0006: `staff_users`, `staff_sessions` y `audit_log` de solo añadir (disparadores). El test de cadena de suministro admite solo guardas `RAISE(ABORT)`.
- ADR-0014 (red privada + contraseña, sin Cloudflare Access ahora), runbook `docs/runbooks/trastienda-acceso.md` y diseño en `docs/informes/diseno-trastienda-t1.md`.

### Fase 2 · Fichas y búsqueda del catálogo (C3, 2026-12-02)
- Rutas SSR `/plataformas/[slug]`, `/replicas/[slug]` y `/accesorios/[slug]` con cotas con fuente (o «desconocida»),
  nivel de fidelidad visible, DEMO, visor honesto «modelo 3D próximamente», compatibilidad desconocida, canonical y
  JSON-LD con lista blanca. 404 útil con `noindex`.
- `/buscar` (formulario GET, filtros de tipo, marca y plataforma, paginación) y `/api/buscar` (Zod, límite de ritmo,
  respuesta acotada). FTS5 con expresión segura probada con entradas hostiles.
- `sitemap.xml` y `robots.txt` dinámicos según el entorno; La Armería enlaza a fichas de demo desde Armero y Accesorios.
- `serve-web.mjs` siembra el catálogo de demo antes de los e2e y Lighthouse; Lighthouse y e2e cubren las rutas nuevas.
- Detalle y límites en `docs/catalogo/fichas-y-busqueda.md`.

### Fase 1 · S1.1 de La Armería: esqueleto y póster (2026-11-22)
- `/` es ahora La Armería, prerenderizada: póster WebP como `<img>` en el HTML inicial (con `fetchpriority`, tamaño y
  texto alternativo), ocho zonas clicables encima, navegación HTML con roving tabindex (← → ↑ ↓ Inicio Fin), hoja de
  zona con Esc, «Más luz» siempre visible (se recuerda en `localStorage`, con alternativa si falta) y marcas de
  datos de demostración y siluetas provisionales. Isla React `client:idle`. Solo escritorio: el móvil queda aparcado.
- Lógica pura con tests (encuadre, CSS de zonas generado, preferencias, manifiesto) y e2e a 1440 px con axe.
- **Sin siluetas de réplicas** (Javi, 22-11-2026): la sala 3D (`escena/Sala.tsx`) se reescribe sin ellas, con ranuras,
  ganchos de sujeción, peanas con soportes y tapete vacíos, y los huecos pasan a ser **sockets** (`sockets.ts`, `replicaId: null`)
  con su rectángulo sobre el póster (CSS generado) y un marcador `socket.<id>` en la escena. Póster y pases re-horneados.
- Horno de vistas: sala 3D → glTF → Blender/Cycles (`scripts/armeria/hornear-cycles.mjs`), pases de datos con three.js
  (`hornear-datos.mjs`) y póster compuesto con el compositor del nivel B (`poster.mjs`, penumbra y «Más luz»).
- Dependencias de cliente aprobadas por Javi: `three` y `@react-three/fiber` (solo en el nivel A, con `import()`); `vite` solo para el horno.

### Fase 1 · S1 de La Armería: vistas horneadas en R2 (2026-11-22)
- Binding R2 `VISTAS` sobre un bucket dedicado `taller6mm-vistas-preview` en preview (un binding de R2 puede leer, escribir y borrar: por eso no se enlaza el bucket de assets) y ruta
  `/assets/armeria/<hash>/<archivo>.webp` en el Worker, con `Cache-Control` inmutable y ETag (`src/lib/vistas.ts`).
  Sin bucket público (decisión de Javi, 22-11-2026). Si el objeto no está, sigue la cadena normal.
- `scripts/validar-preview.mjs` acepta `r2_buckets` solo si son exactamente los de `main`, con tests.
- `apps/web/scripts/armeria/vistas.mjs`: manifiesto con hashes, copia local y comandos de subida a R2 (solo
  los imprime). Los binarios viven en `assets-src/vistas/armeria/` (fuera de git).
- El estado de las tres bases D1 pasa de `/` a `/estado`; el humo del despliegue de las Previews lo usa.

### Fase 2 · Esquema de datos del catálogo (C2, 2026-11-27)
- Esquema Drizzle de `core` (marcas, plataformas, réplicas, piezas, interfaces, cotas con fuente, activos) con CHECK que impone cotas con fuente o `NULL` + `pending`, y activos de terceros nunca publicables (ADR-0012).
- Índice FTS5 `search_catalog` en `busqueda`.
- Semillas `is_demo` desde `catalogo/*.json` con validación Zod (`pnpm db:seed:local`) y contratos de cota, activo y nivel en `@taller6mm/domain`.

### Herramientas de IA (2026-11-05)
- Reparto de modelos de Claude Code: sesión `opusplan` con esfuerzo medio, asesor en Opus, subagentes y skills
  con su modelo y esfuerzo, y el nuevo subagente `documentador` (`docs/ia/modelos.md`).
- Gemini como ayudante con Antigravity CLI (`agy` 1.4.12 por winget): `scripts/gemini.mjs`, skill `/gemini`
  y subagente `delegado-gemini`, en solo lectura y sin secretos; regla del hook guardián contra modos inseguros.
- `pnpm ia:uso`: tokens por modelo y día a partir de los registros locales (solo contadores), con línea base.
- CLAUDE.md: resumen del reparto de modelos y reglas para instalar herramientas.

### Fase 1 · Propuestas de La Armería (en curso, sin fusionar)
- Prototipo A, 3D en tiempo real con React Three Fiber (rama `spike/armeria-a-3d`).
- Prototipo B, 2,5D re-iluminable con pases horneados y WebGL2 (rama `spike/armeria-b-25d`).
- Informe comparativo con capturas, pesos, FPS y revisiones (`docs/informes/fase-1-propuestas.md`).

### Fase 0 · Cimientos
#### Añadido
- **S6 · Documentación** (#9, 2026-11-04): README con la puesta en marcha en 5 pasos, CONTRIBUTING (ramas,
  commits y definición de terminado), este registro de cambios, CLAUDE.md al stack real (Astro 7, Node 26,
  pnpm 12, TypeScript 6 y Vitest 4.1) y docs/07 y docs/08 al día.
- **S3 · Cloudflare de preview y previews por PR** (#8, 2026-11-04):
  - Entornos `preview` y `production` (configurado y cerrado) en `wrangler.jsonc`.
  - Recursos de preview: tres bases D1, la cola de ingesta con su cola de mensajes fallidos y los Workers
    `taller6mm-web-preview` y `taller6mm-jobs-preview`.
  - Página de estado `/` con cada binding.
  - Una Preview por PR (Worker Previews): se construye sin secretos y se despliega desde `main` con
    `workflow_run`, solo con el código del PR y la configuración de `main`.
  - Recolector diario y ZAP semanal contra la preview.
  - Receta de activación en `docs/runbooks/cloudflare-s3.md` y **ADR-0008 aceptado**.
  - Pendiente: los buckets R2, porque falta activar R2 en la cuenta.

#### Seguridad
- Tres revisiones de `revisor-seguridad` sobre S3. La Preview de un PR ya no usa la configuración que trae el
  propio PR (A1, alto). El alcance real de los tokens del CI, que es toda la cuenta, queda como riesgo
  aceptado en el ADR-0008 (M1). Pendientes en #11 y #12.
- **S5 · Sistema de diseño** (#7, 2026-11-01): tokens de color, tipografía, espacio, sombras, luces y
  movimiento en `packages/ui`; fuentes autoalojadas; componentes Botón, Placa, Rótulo, Insignia de fidelidad,
  Barra de dato y Cargador; página `/sistema`; e2e con axe y presupuestos de tamaño.
- **S4 · Seguridad base** (#6): cabeceras y CSP con hashes, `security.txt`, `SECURITY.md` y modelo de amenazas
  STRIDE.
- **S2 · Monorepo y calidad** (#5): pnpm + Turborepo, paquetes base con tests, Biome, TypeScript estricto,
  Vitest, lefthook con gitleaks, CI v1 (también en Windows), OSV-Scanner, Semgrep y Renovate.
- **ADR-0001** (#3 y #9): cifras del spike del stack en la nube y, el 03-11, en Cloudflare (505 KiB gz, arranque de 20 ms, CPU p99 de 4 ms en caliente; riesgo en frío vigilado). **Aceptada.**
- **S0 · Arranque seguro** (#1, #4): renombrado a Taller6mm, guardián de comandos con tests, MCP de Playwright
  multiplataforma, ajustes de seguridad del repositorio y plan de la Fase 0.

#### Cambiado
- `--naranja-senal` pasa a `#E75A31` y `--estado-error` y `--estado-desconocido` se aclaran para cumplir AA
  como texto (S5).
