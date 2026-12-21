# ADR-0015 — El configurador se ofrece a las tiendas como iframe con un cargador ligero

- **Estado**: Propuesta (23-12-2026). Pendiente del OK de Javi para pasar a Aceptada. Javi eligió el iframe el 23-12-2026.
- **Fecha**: 2026-12-23
- **Decisores**: Javi (+ Claude Code)

## Contexto
- Prioridad de producto (Javi, 23-12-2026): «sobre todo para las tiendas, que se pueda traspasar a su marketplace, y el configurador perfecto». Las tiendas querrán ver un MVP antes de dar feeds o permisos (memoria `producto-mvp-y-configurador-embebible`).
- Hoy `apps/web/src/lib/security-headers.ts` pone `frame-ancestors 'none'` en todo el sitio y `connect-src 'self' blob:`: el configurador no se puede incrustar en ningún sitio.
- El configurador no existe todavía (el motor `packages/compat` solo tiene tipos de veredicto). Es el momento de diseñarlo desacoplado, no de adaptarlo después.
- Principios que condicionan: sin cookies de terceros ni trackers (RGPD, principio 8), tokens de `packages/ui` como único tema, coste ~0 €, nada de multi-inquilino real todavía.

## Decisión
1. **Iframe + cargador de ~2 KB** (`banco-embed.js`, sin dependencias). El cargador crea el iframe, lo redimensiona con un mensaje `resize` y traduce los mensajes a `CustomEvent` sobre el elemento anfitrión. Para la tienda se comporta como un componente; por dentro, el configurador vive aislado.
2. **Paquete propio `@taller6mm/banco`**: una isla React que **no importa nada de `apps/web`** (ni rutas ni portada). Recibe el catálogo, la configuración del socio y el build inicial **por contrato** y emite eventos tipados. Un test comprueba que no importa de `apps/web`.
3. **Contrato de datos versionado y validado con Zod** en `packages/compat`: `BuildTreeSchema` (v1, con `schemaVersion` y `catalogEpoch`; los nodos referencian piezas por **slug estable**, nunca por ordinal, ADR-0012), `CatalogSnapshotSchema`, `PartnerConfigSchema` (tema por tokens, orígenes permitidos, mapa SKU→URL, textos) y `EmbedMessageSchema` (protocolo `postMessage`).
4. **Ruta de embebido aparte** `/embed/banco`, sin cabecera ni portada, con `frame-ancestors` **solo para los orígenes del socio** (lista cerrada y validada, nunca comodines). El resto del sitio mantiene `frame-ancestors 'none'`.
5. **Protocolo `postMessage` v1**: saliente `ready`, `build-changed`, `go-to-shop`, `add-to-cart`, `resize`; entrante `hello`, `set-build`, `set-theme`. Todos llevan `{origen: 'taller6mm-banco', v: 1}`. El `targetOrigin` saliente nunca es `'*'`; los entrantes se validan por origen y con Zod, y lo no válido se ignora.
6. **Nosotros no vendemos ni cobramos.** El socio recibe `{sku, url}` y decide. El mapa `PartnerConfig.sku[slugDePieza]` lo aporta el socio; una pieza sin SKU no muestra botón de compra.
7. **Socios como archivos versionados** (`socios/<id>.json`, validados con Zod al arrancar). Se deja preparado el esquema y la resolución por `socio=<id>`. **No se construye** alta de socios, claves de API, autenticación, analítica por socio ni facturación: ADR propio cuando una tienda lo pida.
8. **Seguridad del embebido**: sin cookies ni trackers, CSP propia estricta, `sandbox="allow-scripts allow-same-origin allow-popups"` recomendado en el iframe, `Permissions-Policy` vacía, `Referrer-Policy` mínima. El socio solo ve el JSON del build (slugs y veredictos), nada personal. Si el navegador particiona o bloquea el almacenamiento dentro del iframe, se degrada a memoria con un aviso y la URL compartible sigue funcionando.
9. **Assets**: el embebido solo sirve activos `publico` y con procedencia revisada. Mientras no haya ninguno, no entrega imágenes de terceros. Un panel «Créditos» recoge las atribuciones que exija cada licencia.
10. **Rendimiento en página ajena**: `loading="lazy"`, el cargador no bloquea el render del anfitrión, la isla se hidrata al ser visible; presupuesto propio en `.size-limit.json`.
11. **Prueba de aceptación**: una página de demostración (`/demo/socio`) que incrusta el configurador como lo haría una tienda, con tema y SKU de un socio ficticio, servida desde un segundo origen local.

## Alternativas consideradas
| Opción | Pros | Contras | Por qué no |
|---|---|---|---|
| Web component puro (Shadow DOM) | Integración visual y de eventos más nativa | Mete ~400 KB de React en la página de la tienda; choca con su CSP; expone el configurador a su JavaScript y a sus estilos | Peor aislamiento y más peso en página ajena. Se mantiene la **fachada**: el cargador emite `CustomEvent` |
| Enlace a nuestra web con parámetros | Trivial | La tienda pierde al usuario; no es «su marketplace» | No cumple el requisito |
| Biblioteca npm para que la tienda la compile | Máxima integración | Cada socio tiene que integrar y actualizar; difícil de soportar | Demasiada fricción para el primer socio |
| Multi-inquilino completo desde ya | Listo para escalar | Claves, panel, analítica y facturación sin ningún socio todavía | Alcance excesivo (principio de coste ~0 y MVP) |

## Consecuencias
- Positivas: aislamiento de CSS y JS, la tienda no toca su CSP, sin cookies de terceros, configuración por socio en un archivo y un contrato que sirve también para la página autónoma.
- Negativas: altura dinámica (resuelta con `resize`), almacenamiento particionado en algunos navegadores, menos integración visual que un web component.
- Riesgos: `postMessage` mal validado y `frame-ancestors` mal calculado (un comodín sería grave); una tienda pedirá enseguida claves, analítica o precios (se documenta como fuera de alcance).
- Trabajo: nuevo paquete, ruta `/embed/banco`, cabeceras por ruta, demo de integración, tests e2e con dos orígenes y revisión de `revisor-seguridad` obligatoria.

## Validación
- e2e con dos orígenes locales: `/embed/banco` desde un origen no permitido queda bloqueado por el navegador; desde uno permitido funciona; el resto del sitio sigue sin poder incrustarse.
- Mensajes con origen o forma no válidos se ignoran (test).
- Demo de integración: montar una pieza emite `build-changed`; «añadir al carrito» entrega `{sku, url}` a la página anfitriona; el tema del socio cumple contraste AA; sin errores de CSP.
- La página anfitriona sigue interactiva durante la carga.

## Disparadores de revisión
- Una tienda necesita autenticación propia, datos por socio o analítica.
- El almacenamiento dentro del iframe resulta inutilizable en navegadores relevantes.
- Un socio exige integración sin iframe.
