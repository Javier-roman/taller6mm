# Plan del MVP: La Armería + catálogo + El Banco v1 (sin precios), embebible

Fecha: 21-12-2026. Estado: propuesta aprobada en lo esencial por Javi; falta su OK a los ADR-0015 y ADR-0016 y al ritmo de las rebanadas.

## 1. Decisiones de Javi (21-12-2026)
- **MVP** = La Armería + catálogo con fichas y búsqueda + El Banco v1, **sin precios ni stock**. Cada pieza enlaza a tiendas sin precio.
- **Prioridad para las tiendas**: que el configurador se pueda traspasar a su marketplace, y que sea «perfecto» (medible, §5).
- **Embebido**: iframe con cargador de ~2 KB ([ADR-0015](../adr/0015-configurador-embebible-iframe-con-cargador.md)).
- **Vistas**: 2D y 3D según lo que esté disponible, sin mezclarlos, ampliando poco a poco ([ADR-0016](../adr/0016-banco-v1-vistas-2d-3d-por-disponibilidad.md), sobre el ADR-0009).
- **Plataformas**: M4 y AK.
- **Enseñarlo**: demo guiada más Cloudflare Access (código por correo) para quien quiera probarlo solo. Sin dominio ni Tunnel todavía.
- Ritmo: sin prisa pero sin pausa. Solo escritorio a 1440 px.

## 2. Estado de partida (verificado el 21-12-2026 sobre `origin/main`)
| Pieza | Estado |
|---|---|
| La Armería, catálogo, fichas y búsqueda | Hechos (datos de ejemplo `is_demo`) |
| Trastienda | T1-T3a hechas; T3b (plataformas y piezas) en curso |
| Servidor propio | Adaptador Node, Docker, Caddy y `jobs` en local; **nada desplegado en la VM** |
| Motor de compatibilidad | Solo tipos (`packages/compat/src/verdict.ts`, 76 líneas); sin reglas |
| Modelo del build, ranuras, monturas, adaptadores, excepciones | **No existen** (`packages/db/src/core.ts` no los tiene) |
| Contenido | M4: 8 réplicas y 17 accesorios de 5 tipos; el criterio v1 pide ≥ 8 tipos. AK: sin semilla propia de réplicas con fuente |
| Imágenes | Ninguna réplica M4 tiene imagen; los 5 modelos web son de otras plataformas, sin sockets y ninguno `publico` |
| Seguridad | `frame-ancestors 'none'` en todo el sitio: no se puede incrustar |
| Estado en cliente | Sin `nanostores`; sin ruta `/banco` |
| Legales | No hay `/legal/*` |

## 3. Rebanadas (orden y dependencias)
B0 → B1 → (B2 ∥ B5) → B3 → B4 → B6 → B7 → B8 → B9. En paralelo y sin bloquear: M4 (despliegue del preview), legales, T3b/T4.

| # | Rebanada | Esf. | Clave |
|---|---|---|---|
| B0 | ADR-0015 y ADR-0016; enmienda de docs/03 (`railSlotIndex`, criterios v1) | S | Solo documentos |
| B1 | **Contrato de datos versionado**: `BuildTreeSchema`, `CatalogSnapshotSchema`, `PartnerConfigSchema`, `EmbedMessageSchema` (Zod, en `packages/compat`); migración `core` 0008 aditiva (`slots`, `mounts`, `adapters`, `compat_overrides`, todas con fuente, confianza y fecha); `construirSnapshot` y `GET /api/v1/banco/catalogo` | M | Sin esto no hay embebido |
| B2 | **Motor v1** (camino crítico): reglas por interfaz, geometría solo con cota citada, ocupación de raíl, reglas cruzadas con fuente, excepciones, adaptadores (máx. 2 saltos); **30 builds de oro** y propiedades con `fast-check` | L | `compatible` imposible si falta un dato |
| B3 | Estado y persistencia: reductor puro, deshacer/rehacer, URL compartible `#b=…`, código autocontenido, guardado local con `schemaVersion` y migraciones; estabilidad entre versiones del catálogo (`catalogEpoch`, slugs, «pieza retirada») | M | `nanostores` al catálogo de pnpm |
| B4 | **Paquete `@taller6mm/banco`** desacoplado + interfaz mínima accesible (la lista es la fuente de verdad); `/banco` y `/embed/banco` con `frame-ancestors` por socio; cargador `banco-embed.js`; protocolo `postMessage` v1; socios como archivos | L | Primer hito visual. `revisor-seguridad` obligatorio |
| B5 | **Contenido** (en paralelo a B2-B4): tanda 2 de M4 (≥ 8 tipos, ≥ 45 accesorios, ≥ 6 adaptadores con fuente) y tanda de AK al mismo umbral | L | Mayor riesgo de plazo: fuentes del fabricante, robots respetado, nada `--live` |
| B6 | **Demo de integración** `/demo/socio` con un socio ficticio, segundo origen local | S-M | Es lo que se enseña a las tiendas |
| B7 | Vista 2D esquemática SVG sobre la lista; 3D por disponibilidad; interruptor 2D/3D con motivo | L | Hito visual central |
| B8 | «Dónde comprar» sin precio y ficha ↔ Banco; enlaces curados solo con tu OK tienda a tienda | M | En embebido, URL/SKU del socio |
| B9 | Puerta de calidad: regresión visual, e2e, axe, Lighthouse, NVDA, tamaño, 3,5 s y 60 FPS, informe de fase | M | Final |

Cada rebanada visual (B4, B6, B7, B8, B9) pasa por `arquitecto-ux` antes de enseñarte capturas. Sin bloqueantes, no se te enseña.

## 4. Para enseñarlo a las tiendas sin publicarlo
- **Preview privado**: terminar M4 (contenedor en la VM `web-taller6mm`, solo Tailscale/LAN). Demo guiada en vivo; quien quiera probarlo solo, tras Cloudflare Access con código por correo (gratis hasta 50 usuarios). **Por comprobar**: que Access esté configurado en el Worker de preview.
- Banda DEMO visible, `noindex`, sin cuentas ni datos personales, trastienda inaccesible (ADR-0014).
- **Contenido creíble**: umbrales en ADR-0016. Plataformas que no los alcancen: «próximamente».
- **Legales mínimas**: `/legal/aviso`, `/legal/privacidad`, `/legal/cookies` (el Banco no usa cookies ni trackers). Borradores; la revisión de un abogado es requisito del lanzamiento público, no de la enseñanza privada. La identidad del responsable es decisión de Javi.
- **Copias**: activar `04-copias.sh` (OAuth de Drive, lo hace Javi) y ensayar la restauración. Los builds son locales: solo hay catálogo y trastienda que copiar.
- **Procedencia**: nada pasa a `publico` sin revisión humana. El embebido de un socio no entrega assets sin licencia.

## 5. «Configurador perfecto», medible
1. Cada veredicto con motivo, fuente y confianza; **cero `compatible` con datos faltantes** (propiedad `fast-check`).
2. Cero estados confusos: cada ranura vacía, ocupada, bloqueada o con aviso, con texto e icono propios; informe de `arquitecto-ux` sin bloqueantes.
3. Deshacer/rehacer fiable (`deshacer × n` devuelve el estado inicial).
4. URL y código estables entre versiones del catálogo.
5. Accesibilidad completa: lista equivalente, teclado, lector de pantalla, zoom 200 %, movimiento reducido.
6. Primer render ≤ 3,5 s y 60 FPS; JS ≤ 400 KB gz.
7. Intuición como puerta obligatoria en cada rebanada visual.

## 6. Riesgos
1. **Contenido insuficiente** (el mayor): M4 y AK al umbral con fuentes del fabricante; si no llega, la plataforma sale «próximamente».
2. Mucho `desconocido` por normas con fuente débil (hoy todas Wikipedia): se eligen piezas por completitud y se muestra qué falta.
3. Cambiar el motor invalida builds y oro: `engineVersion` y oro versionado.
4. Embebido: validación de `postMessage` y `frame-ancestors` (nunca comodines); almacenamiento particionado en iframe.
5. Una tienda pedirá claves, analítica o precios: fuera de alcance, ADR propio cuando toque.
6. RAM y CI: un proceso pesado a la vez; ~40 min de CI por PR, agrupar.
7. Legal: marcas solo como texto referencial, enlaces a tiendas con permiso, aviso legal con datos personales, abogado antes del lanzamiento público.
8. `node:sqlite` en estado RC (ADR-0013).
9. Invalidaría el plan: renders o 3D completos obligatorios en v1 para todas las piezas; que el preview con Access no exista; que la primera tienda exija precios y stock (Fase 4); que Javi rechace el iframe.

## 7. Pendiente de Javi
- OK a ADR-0015 y ADR-0016.
- Quién figura como responsable en el aviso legal y la privacidad.
- Enlaces a tiendas concretas, una a una.
- Activar las copias (OAuth de Drive) y la renovación del permiso (caduca el 18-12-2026).
- Leer las condiciones de uso de Tokyo Marui antes de producción.
