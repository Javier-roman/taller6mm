# Informe de la Fase 1 · La Armería y sistema de diseño

11-12-2026 · Estado: **casi cerrada**. Lo construido está en `main` (#65, #66, #67, #81, #83) y Javi dio su OK visual al póster, a los
módulos (02-12) y a S3 (03-12). Quedan tres puntos abiertos, listados abajo, que no bloquean el paso a la Fase 2 ya en curso.

## 1. Criterios de aceptación

| Criterio (docs/10 y docs/02 §3.6) | Estado | Evidencia |
|---|---|---|
| Prototipos A/B y ADR-0002 | ✅ | `docs/adr/0002-enfoque-tecnico-del-inicio.md`; ramas `spike/armeria-*` (no se fusionan) |
| Escena con 8 módulos y datos de demo (`is_demo`) | ✅ | #81: hojas de contenido de los 8 módulos, accesibles y con teclado; 72 tests de la web |
| Intro de primera visita, linterna y apertura del compactus | ⚠️ | #83. Intro ≤ 2,5 s, linterna y apertura en el nivel B (2.5D) y en el póster. **La apertura es un zoom de cámara**: las baldas no ruedan sobre sus raíles (pide el nivel A o capas por cuerpo) |
| Teclado, móvil y póster alternativo | ⚠️ | Teclado completo y póster alternativo ✅ (e2e). **Móvil aparcado por decisión de Javi**: no se ha pulido ni medido en un móvil real |
| Componentes base completos en `/sistema` | ✅ | #66 (dirección «Plano de cotas», ADR-0010); Lighthouse de `/sistema` 100/100/100/100 |
| Presupuestos de rendimiento (docs/02 §3.6) | ✅ con una salvedad | JS de todas las islas 101 KB gz (límite 120); CSS de la portada 10,6 KB (15); imágenes del nivel B 1,1 MB (4 MB); fuentes 328 KB (400); LCP móvil 1,8 s; CLS 0; INP con GPU 128 ms (200); 60 FPS. **Salvedad:** sin GPU (SwiftShader) el nivel B va a 7-11 FPS y el INP sube a 320 ms; el vigía devuelve el póster en menos de 1 s |
| axe (WCAG 2.2 AA) sin errores | ✅ | 0 violaciones en intro, escena ampliada, hoja abierta y las 8 hojas; e2e 129 pasados |
| Regresión visual en verde | ❌ | **No implementada**: no hay capturas de referencia en CI (rebanada S4). Los e2e comprueban comportamiento, y han demostrado que no detectan fallos visuales (p. ej. placas sin estilo tras un rebase) |
| Aprobación de Javi con capturas | ✅ | 02-12 (póster y módulos), 03-12 (S3), capturas en `docs/informes/capturas/fase-1-s*/` |

## 2. Qué se ha construido, por área

- **Escena (póster y nivel B):** póster WebP como `<img>` en el HTML inicial con ocho zonas clicables; nivel B 2.5D con compositor WebGL2 propio y caída automática al póster (sin WebGL2, FPS bajos, imágenes ausentes o renderizador por software). El nivel A (three.js) **no está activo**; la lógica de intro, linterna y apertura es compartida y lo esperará.
- **Interacción (S3):** intro con un solo reloj desde el primer pintado, linterna con una abstracción común para ratón, lápiz, dedo y teclado, apertura de módulos con cámara, «Más luz» siempre visible, movimiento reducido.
- **Módulos (S2):** ocho hojas con contenido de ejemplo marcado DEMO, fechado y con enlace a su sección futura. La hoja se carga de forma perezosa (CSS aparte).
- **Plataforma:** vistas horneadas servidas desde R2 (`VISTAS`, bucket dedicado, lista de rutas permitidas); conjunto `67ce0c7c7df2` (16 WebP) subido a `taller6mm-vistas-preview`; CI de Windows con 45 min de margen.
- **Sistema de diseño:** tokens, componentes base y página `/sistema`; CSS dividido en núcleo y sistema.

**Cómo probarlo, en 5 pasos:** (1) `pnpm dev` y abrir `/`; (2) ver la intro y saltarla con cualquier tecla; (3) pulsar «Linterna» o la tecla L y mover el puntero; (4) abrir un módulo con la barra de zonas, comprobar el foco y cerrar con Esc; (5) probar `?nivel=poster` y el modo de movimiento reducido del sistema.

## 3. Decisiones y deuda técnica

- **ADR nuevos o cambiados:** 0009 (modos 2D/3D del Banco), 0010 (dirección de arte «Plano de cotas»), 0011 (fidelidad visual honesta), 0012 (esquema core del catálogo). Cambio de comportamiento ya documentado en docs/02 §3.
- **Deuda registrada:**
  - Regresión visual en CI (S4) y lightmaps del nivel A, aplazados.
  - Baldas que ruedan (nivel A o capas por cuerpo) y banco con réplica, plano y cámara reencuadrada, en cola hasta que las réplicas pasen de 7/10.
  - Horneado final del póster y de la sala con muestras altas en los PC con RTX (el actual es de calidad de comprobación); la sala vale 7,5/10.
  - Medición en un móvil real y pulido móvil (aparcado).
  - `pnpm size` mide la portada excluyendo el chunk perezoso `Hoja.*.css` (2,2 KB gz), que Astro enlaza igualmente en el `<head>`.
  - El póster se ve algo blando en pantallas de alta densidad (fuente de 2560 px).

## 4. Riesgos y preguntas abiertas para Javi

1. **Regresión visual:** ¿la hacemos ya como S4, o la dejamos hasta tener la web casi completa? Es lo único de la aceptación que no está.
2. **CI:** el `verify` de Windows tarda unos 37 min y el de Linux 22. ¿Aligeramos los tests del pipeline para que solo corran cuando se toca el pipeline?
3. **Nivel A (3D en escritorio):** ¿lo activamos antes de la Fase 3 o esperamos a tener réplicas mejores en las baldas?
4. **Memoria del equipo:** los servidores y procesos huérfanos de las sesiones con agentes han llegado a agotarla; conviene cerrarlos al terminar.
5. **R2:** el conjunto de imágenes está en el bucket de preview. Producción sigue cerrada hasta el lanzamiento.

## 5. Propuesta para lo que sigue

Cerrar la Fase 2 en rebanadas pequeñas, en este orden, sin saltar a la Fase 3:
1. Fusionar C3 (fichas y búsqueda, #84).
2. **Réplicas T0 en las fichas, en modo preview**: alta en `replicas` con procedencia y atribución, GLB desde R2 con lista de rutas permitidas, visor 3D con alternativa 2D.
3. Trastienda mínima: CRUD del catálogo con auditoría (autenticación con Better Auth).
4. Semilla con fuentes citadas y revisión de procedencia de las réplicas.
5. Informe de la Fase 2 y OK de Javi; después, **Fase 3: El Banco v1** (con el configurador pensado para poder embeberse en webs de vendedores).

Pendientes transversales: regresión visual (S4), revisión de procedencia antes de abrir al público y `RITMO_SECRET` y `SITE_ORIGIN` en preview y producción.
