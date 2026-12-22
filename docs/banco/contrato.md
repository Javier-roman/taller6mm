# Contrato de datos del Banco v1

Rebanada B1 del MVP ([plan](../informes/plan-mvp-banco.md), [ADR-0015](../adr/0015-configurador-embebible-iframe-con-cargador.md), [ADR-0016](../adr/0016-banco-v1-vistas-2d-3d-por-disponibilidad.md)). Los esquemas Zod viven en `packages/compat/src/contract/` y son la fuente de verdad; este documento los resume. Todos los objetos son estrictos: un campo desconocido se rechaza. Las funciones `parse*` no lanzan: devuelven `{ ok: true, value }` o `{ ok: false, issues }` (con ruta y mensaje, nunca el valor recibido).

## 1. `BuildTree` v1
Un build es un árbol: la réplica, y piezas que cuelgan de una ranura de su padre.
```json
{
  "schemaVersion": 1,
  "catalogEpoch": "515e52c250f7f8c6",
  "root": { "platformSlug": "m4a1", "replicaSlug": "marca-modelo" },
  "nodes": [
    { "id": "01JFZ0000000000000000000A1", "parentId": "root", "slotKey": "handguard", "partSlug": "guardamanos-x" },
    { "id": "01JFZ0000000000000000000A2", "parentId": "01JFZ0000000000000000000A1", "slotKey": "rail.top",
      "partSlug": "optica-y", "placement": { "railSlotIndex": 3 }, "owned": true }
  ]
}
```
- Piezas por **slug** estable (ADR-0012). Posición en raíl = `railSlotIndex` (entero ≥ 0), nunca mm.
- Máximo 128 nodos; ids únicos (ULID); el padre existe y va antes que el hijo.
- `catalogEpoch`: huella de 16 hex del catálogo con el que se hizo. Si difiere del actual, B3 migra o marca «pieza retirada».

## 2. `CatalogSnapshot` v1
`GET /api/v1/banco/catalogo?plataforma=<slug>` → JSON validado, con `ETag: "<catalogEpoch>"` (304 con `If-None-Match`) y `Cache-Control: public, max-age=60, stale-while-revalidate=300`. Solo acepta el parámetro `plataforma`; 400/404/405/429/500 sin detalles internos. Límite: 30 peticiones por minuto y cliente. Sin CORS: el Banco se sirve desde nuestro origen.

Contenido: `platform`, `replicas`, `parts`, `interfaces`, `dimensions` (cotas), `slots`, `mounts`, `adapters`, `overrides` y, opcional (B2), `interfaceEquivalences` e `interfaceExclusions` (direccionales y con fuente; las exclusiones salen de la tabla `interface_exclusions`, migración 0010; las equivalencias siguen sin tabla porque ninguna tiene fuente). Una ranura puede llevar `replicaSlug` opcional (ámbito de réplica, dueño plataforma), que sale de la tabla `replica_slots` (0010). Cada pieza y réplica lleva `level` (T0–T3), `fidelity` (ilustrativa / aproximada / verificada) y la disponibilidad de vista:
- `level` / `fidelity` son los de la **ficha**. Lo que se enseña en pantalla es siempre la etiqueta de la **vista activa**, que lleva su propio nivel:
  - `view2d`: `{kind:'esquematica', level:'T0'}` (la silueta propia, siempre disponible) o `{kind:'render', level, license, attribution, derivation}`.
  - `view3d`: `{kind:'ninguna'}`, o `{kind:'preview'|'publica', level, license, attribution, derivation}` (`preview` solo fuera de producción). Un activo cuenta solo si no es de terceros, tiene binario (`r2_key` y `sha256`) y, si su licencia es CC, atribución. El cargador 3D muestra siempre esa atribución.
  - `fidelity` debe corresponder a `level` (contrato).

Visibilidad: en producción solo salen réplicas con modelo `publico` y ninguna regla `is_demo`; fuera de producción salen todas las réplicas (el Banco monta sobre la silueta 2D aunque no haya modelo; difiere a propósito de las fichas) y las reglas de ejemplo, marcadas con `isDemo`. `parts[].interfaces` es **orientativo** (no tiene fuente): el motor decide solo con `mounts`, `slots`, `adapters` y `overrides`. `mounts.slotClass` (`rail`) designa la clase de las ranuras `rail.*`.

Una regla (o una URL) que no cumple el contrato se **omite** al construir (el motor tratará esa relación como `desconocido`) en lugar de tumbar toda la plataforma. Una interfaz solo lleva `source` si está `verified`; una fuente sin verificar nunca da confianza alta (ADR-0016 §6).

Honestidad: una cota `pending` no lleva valor, fuente, confianza ni fecha; una conocida exige los cuatro. Cada regla (`slots`, `mounts`, `adapters`, `overrides`) lleva `sourceKind`, `sources` (https), `checkedOn` y `confidence` (`high|medium|low`, la etiqueta de la base: no se convierte en número). `railFootprintSlots: null` = desconocida. Referencias cruzadas rotas (una interfaz o pieza que no está en el snapshot) invalidan el contrato.

`catalogEpoch` = 16 primeros hex del SHA-256 del JSON canónico (claves ordenadas) del cuerpo sin el epoch: mismo contenido, mismo epoch; sin fechas de generación.

```json
{ "schemaVersion": 1, "catalogEpoch": "…", "platform": { "slug": "m4a1", "name": "…", "mechanisms": ["AEG"], "isDemo": true, "source": null },
  "replicas": [], "parts": [ { "slug": "optica-y", "name": "…", "kind": "accessory", "familySlug": "…", "level": "T0", "fidelity": "ilustrativa",
    "view2d": "esquematica", "view3d": "ninguna", "isDemo": true, "interfaces": [ { "interfaceSlug": "picatinny-mil-std-1913", "role": "requires" } ] } ],
  "interfaces": [], "dimensions": [], "slots": [], "mounts": [], "adapters": [], "overrides": [] }
```
Estado actual: `slots`, `mounts`, `adapters` y `overrides` salen vacíos hasta que haya contenido con fuente (B5).

**Límites conocidos (v1).**
- `railSlotIndex` y las posiciones esquemáticas `position` (0-1) **nunca se convierten a mm**: los mm solo se obtienen con una cota de paso con fuente (`verified`/`cited`). Hoy `slots` no guarda cuántas ranuras tiene un raíl ni dónde está el índice 0; hasta que exista (B2/B5), la ocupación de raíl da `desconocido`. `positionStatus: citada` aún no tiene fuente propia (usa la de la ranura).
- Confianza y motivo: **resueltos en B2** ([motor.md](motor.md)). El informe del motor usa `high|medium|low` (la etiqueta de la base, sin convertirla en número); el `confidence` numérico de `VerdictReport` queda solo por compatibilidad. `build-changed` admite, como campos opcionales, `engineVersion` y por nodo `reason`, `confidence` y `sources`.
- Coste: cada reconstrucción lee varias veces `parts` en D1. Se mitiga con 60 s de memoria por isolate, un solo vuelo simultáneo, 30 s de caché negativa y 30 peticiones/min por cliente; la solución definitiva (snapshot materializado en R2/KV o Cache API con invalidación) queda para B4.
- Las URLs deben empezar por `https://` y no llevar `\`. Solo se validan por forma: no hay lista de dominios ni bloqueo de IP privadas (nada las descarga todavía).

## 3. `PartnerConfig` v1
Archivo por socio (`socios/<id>.json`, validado al arrancar).
```json
{ "schemaVersion": 1, "id": "tienda-ficticia", "name": "Tienda Ficticia",
  "allowedOrigins": ["https://tienda-ficticia.example", "http://localhost:4400"],
  "theme": { "surface": "#ffffff", "text": "#111111", "accent": "#0b5cad", "accentText": "#ffffff" },
  "skus": { "optica-y": { "sku": "TF-0001", "url": "https://tienda-ficticia.example/p/tf-0001", "label": "Ver en Tienda Ficticia" } },
  "texts": { "title": "Monta tu M4" } }
```
- `allowedOrigins` alimenta `frame-ancestors`: lista cerrada, 1-10 orígenes exactos, **sin comodines**, rutas ni credenciales; `http` solo para `localhost`/`127.0.0.1`.
- `theme` (los orígenes `http://localhost` son solo para desarrollo: el cargador de socios deberá rechazarlos en producción; el contraste se mide por pares fijados, B4 lo comprobará tras combinar con los tokens por defecto): solo seis claves enumeradas con `#rrggbb` (nada de CSS libre) y contraste AA 4,5:1 en los pares que se fijan (`text`/`surface`, `textMuted`/`surface`, `accentText`/`accent`).
- `skus`: clave = slug de pieza; URL https sin credenciales. Una pieza sin entrada no muestra botón de compra.
- Textos de 1 línea, acotados, sin `<`, `>` ni caracteres de control. Sin claves de API, analítica ni precios (ADR-0015 §7).

## 4. Mensajes `postMessage` v1
Todos llevan `{ "origen": "taller6mm-banco", "v": 1, "type": … }`. Quien recibe valida con Zod **y** comprueba `event.origin` y `event.source`; lo no válido se ignora. El `targetOrigin` de quien envía nunca es `*`.
| Sentido | `type` | Campos |
|---|---|---|
| Banco → socio | `ready` | `catalogEpoch`, `platformSlug` (o `null`) |
| | `build-changed` | `build`, `verdict` (los cinco o `sin_piezas`), `nodeVerdicts[{nodeId, verdict, reason?, confidence?, sources?}]`, `engineVersion?` |
| | `go-to-shop` / `add-to-cart` | `partSlug`, `sku`, `url` (https) |
| | `resize` | `height` entero 0-20000 |
| Socio → Banco | `hello` | — |
| | `set-build` | `build` |
| | `set-theme` | `theme` (mismas reglas que `PartnerConfig.theme`) |

Ejemplo: `{ "origen": "taller6mm-banco", "v": 1, "type": "resize", "height": 640 }`.

## 5. Versionado
`schemaVersion` sube solo con cambios incompatibles; añadir un campo opcional no lo cambia. Las migraciones de un build antiguo son de B3.
