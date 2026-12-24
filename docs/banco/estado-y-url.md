# Estado del Banco, deshacer y URL compartible

Rebanada B3 del MVP ([plan](../informes/plan-mvp-banco.md)). Código en `packages/banco` (`@taller6mm/banco`): TS puro, sin E/S ni DOM en el núcleo; el adaptador reactivo (nanostores) está aparte, en `@taller6mm/banco/store`.

## 1. Estado
El estado ES el `BuildTree` del [contrato](contrato.md) (`schemaVersion`, `catalogEpoch`, `root`, `nodes`). Cambia solo con acciones, por un reductor puro (`applyAction`) que devuelve `{ok, state}` o `{ok:false, error}`; nunca lanza ni muta.

| Acción | Efecto |
|---|---|
| `add-part` | Monta una pieza (id de nodo dado por quien llama) en una ranura de `root` o de otro nodo |
| `remove-part` | Quita la pieza y todo lo que cuelga de ella |
| `move-part` | Cambia ranura, padre o posición en el raíl (`railSlotIndex`, `null` = sin posición) |
| `change-platform` | Otra plataforma vacía el árbol; otra réplica de la misma lo conserva |
| `set-owned` | «Ya la tengo» |
| `accept-adapter` | Mete 1-2 adaptadores propuestos entre la ranura y la pieza; la posición del raíl pasa al primero |

El reductor garantiza la **estructura** (ids únicos, padre antes que hijo, sin ciclos, máx. 128 nodos). Si una pieza encaja lo decide el motor de compatibilidad, no el reductor. Con catálogo cargado, el almacén rechaza piezas que no existen en él (`pieza-desconocida`): nunca se inventan piezas.

## 2. Deshacer y rehacer
Historial ilimitado en la sesión (`past/present/future`, estados con estructura compartida). Un paso sin cambios no se apunta; un paso nuevo descarta el futuro. El modo de vista (2D/3D) **no** forma parte del historial: cambiarlo no borra el futuro y deshacer no cambia de vista. Propiedades comprobadas con fast-check: `deshacer × n` devuelve el estado inicial, `rehacer × n` el final, `undo` y `redo` conmutan.

## 3. Formato de la URL
`#b=<versión>.<carga>`, por ejemplo `#b=1.WyJhYWFh…`.
- **Versión** (`1`): formato de la URL, independiente de `schemaVersion`. Un decodificador por versión; una versión futura o desconocida da `version-no-soportada`.
- **Carga v1**: JSON `[catalogEpoch, tabla de cadenas, índice plataforma, índice réplica, filas]` en base64url sin relleno. Cada fila de nodo: `[padre (-1 = raíz, o índice de un nodo anterior), ranura, pieza, railSlotIndex (-1 = ninguno), banderas]` (bit 0 `owned`, bit 1 `flipped`).
- **Sin ids de nodo ni datos personales**: al leer, los ids se regeneran por posición. Por eso la ida y vuelta conserva todo menos los ids, y `URL → estado → URL` es idempotente.
- **Determinista y canónica**: mismo árbol, mismos caracteres; al leer se exige la forma canónica (re-codificar da exactamente lo recibido), así no hay dos URL para un mismo build.
- **Límite**: 32 768 caracteres (se comprueba **antes** de decodificar). Cubre el mayor build que admite el contrato (128 nodos con claves de longitud máxima, 28 985): **todo build válido hace la ida y vuelta**. Un montaje normal ocupa menos de 1000; por encima de unos 2000 algunas aplicaciones de mensajería cortan el enlace, y para eso estará el código corto con servidor (fuera del v1).
- La versión tampoco admite ceros delante (`01.` no es `1.`).

### Errores al leer (`decodeBuild` / `readFragment`, nunca lanzan)
| Código | Cuándo |
|---|---|
| `vacio` | No hay build |
| `demasiado-grande` | Supera el límite |
| `formato` | No es base64url/JSON, estructura incorrecta, referencias fuera de la tabla, padre no anterior, fragmento con otros parámetros o forma no canónica |
| `version-no-soportada` | Versión del formato desconocida o futura |
| `contrato` | El árbol no cumple `BuildTreeSchema` (slug, ranura, epoch…) |

Los errores traen ruta y mensaje genérico; **nunca el valor recibido**. Se rechaza todo lo que esté fuera del contrato (objetos estrictos).

### Migración
- URL: una versión anterior que se deje de escribir se queda en `URL_DECODERS` leyendo y devolviendo un build actual.
- Builds guardados o recibidos como JSON: `migrateBuild(raw, migrations)` encadena `schemaVersion n → n+1`. Hoy solo existe la 1, así que no hay migraciones reales (los tests usan una inyectada); una versión **más nueva** que la nuestra se rechaza.

## 4. Estabilidad entre versiones del catálogo
`reconcileWithCatalog(build, snapshot)`:
- Mismo `catalogEpoch`: se comprueban igual las piezas (la huella es pública y un enlace puede llevarla junto a piezas inventadas). Si todas existen, no toca nada y devuelve el mismo objeto.
- Otro epoch: **conserva** lo que sigue existiendo (por slug), **quita y avisa** de lo retirado (`retirada`) y de lo que colgaba de ello (`huerfana`), y pasa el build al epoch actual (`epochChanged: true`, para el aviso «el catálogo ha cambiado»). Nunca sustituye una pieza por otra ni inventa nada.
- La réplica o la plataforma raíz ya no existen: `rootRetired: true` y el build no se modifica.

## 5. Selectores
- `availableSlots(snapshot, build)`: ranuras de la plataforma y de cada pieza montada, con ocupación y si siguen libres. Con ámbito de réplica (`replicaSlug`), la ranura de la réplica sustituye a la de plataforma y las de otras réplicas no salen, igual que en el motor.
- `noticesOf(report)`, `incompatibleParts(report)`, `unknownReasons(report)`: agrupan el informe del motor; cada «no sé» conserva su motivo.
- `vistasDisponibles(snapshot, build)` ([ADR-0016](../adr/0016-banco-v1-vistas-2d-3d-por-disponibilidad.md)): por vista, `available`, el **peor nivel** (T0-T3) y su etiqueta, las piezas que faltan (`sin-3d` o `retirada`), si algún activo es solo `preview` y las **atribuciones exactas** de los activos de esa vista. 2D y 3D se juzgan enteras, nunca mezcladas; la 3D exige modelo en la réplica y en todas las piezas. Por defecto, 2D.

## 6. Motor inyectable
El Banco recibe un `Evaluator = (snapshot, build) => EvaluationReport`. Los tipos de `EvaluationReport` son un subconjunto estructural del informe del motor v1 (rebanada B2): el motor real se pasa tal cual. La web pasa `evaluate` de `@taller6mm/compat`; `unknownEvaluator` queda como reserva sin motor y marca todo como `desconocido` con ese motivo (nunca finge compatibilidad). Si el evaluador lanza, el almacén lo indica (`$evaluatorFailed`) y no inventa informe.

## 7. Almacén (islas React)
`createBancoStore({ evaluator })` (nanostores): `$build`, `$report`, `$notices`, `$slots`, `$views`, `$activeView` (la pedida si está disponible; si no, 2D sin tocar el build), `$canUndo/$canRedo`, `$reconciliation`; métodos `start`, `load`, `dispatch`, `undo`, `redo`, `setSnapshot`, `setView`, `reconcile`. `nanostores` 1.5.5 (~1 KB gz) entra en el catálogo de pnpm.
