# Motor de compatibilidad v1

Rebanada B2 del MVP ([plan](../informes/plan-mvp-banco.md), [ADR-0016](../adr/0016-banco-v1-vistas-2d-3d-por-disponibilidad.md) §6). Código en `packages/compat/src/engine/`; TS puro, sin E/S, determinista. Entrada: `BuildTree` + `CatalogSnapshot` del [contrato](contrato.md). Salida: un `EvaluationReport`.

```ts
import { evaluate } from '@taller6mm/compat'; // alias en español: evaluar
const report = evaluate(snapshot, build);
```

## 1. Política de «no sé» (invariante central)
- `compatible` exige **evidencia positiva y con fuente en cada eslabón** de la cadena. Cualquier dato nulo, ausente o pendiente → `desconocido`, con el motivo concreto («Falta la cota X de …»).
- `incompatible` y `requiere_modificacion` exigen una regla o excepción **con fuente**.
- `compatible_con_adaptador` exige el adaptador, con fuente.
- **No figurar en una lista no es ser incompatible**: es `desconocido`.
- Última barrera (`finish`): un veredicto distinto de `desconocido` sin ninguna fuente real con URL no sale; se convierte en `desconocido`.
- `desconocido` no inventa fuente ni confianza: van a `null` (la evidencia que sí se conoce se conserva en `evidence`).

## 2. Confianza y fuente
- **Confianza = mínimo** de las confianzas (`high|medium|low`, la etiqueta de la base: no se convierte en número) de los hechos usados. Nunca se promedia ni se sube. Si el mismo hecho llega dos veces con la misma fuente, cuenta el más débil.
- Una interfaz **sin verificar** (pendiente o propuesta) aporta siempre `medium`, tenga o no fuente: así nunca da confianza alta y añadir una fuente nunca baja la confianza. Solo una norma verificada y con fuente aporta la suya. Por eso las normas de rosca o de raíl, que hoy no tienen fuente primaria, dejan la mayoría de veredictos en `medium`.
- **Fuente** del informe = la del hecho más débil **entre los que tienen URL** (solo en veredictos distintos de `desconocido`). Una norma sin fuente baja la confianza pero no se puede enlazar; sigue visible en `evidence`.
- Si el nodo no encaja, la confianza sale solo de los hechos de la regla que decide; si encaja, de todos los usados.
- `confidence` numérico de `VerdictReport` (`verdict.ts`) **no se usa** en el informe del motor; queda solo por compatibilidad.

## 3. Reglas, en el orden de docs/03 §5.2 (solo las que tienen datos)
1. **Interfaz.** Por cada ranura del anfitrión × montaje de la pieza (alternativas; gana la mejor, a igualdad la de mayor confianza):
   - misma interfaz → `compatible`;
   - **equivalencia declarada con fuente** (`interfaceEquivalences`, direccional y sin transitividad: «una ranura A acepta piezas de B» no implica lo contrario) → `compatible`;
   - **adaptador** (regla 7) → `compatible_con_adaptador`;
   - interfaces distintas con una **exclusión declarada con fuente** (`interfaceExclusions`, direccional: «una ranura A no admite una pieza B», lo dice la ficha) → `incompatible`;
   - equivalencia **y** exclusión del mismo par (dos fuentes que se contradicen) → `desconocido`;
   - cualquier otro caso → `desconocido` («no consta que A sea B»). Que dos normas sean distintas, o que una pieza no figure en una lista, **no prueba** que no encajen.
   - Sin ranura descrita o sin montaje de la pieza en esa clase de ranura → `desconocido`. La clase del montaje se une a la clave con `slotKey === clase || slotKey.startsWith(clase + '.')`.
2. **Geometría**, solo si la pieza declara una cota `fits.<clave>` (rango `min`/`max`). Se compara con la cota `<clave>` de la réplica (si cuelga de la raíz) o de la pieza anfitriona. Falta una cota o está pendiente → `desconocido` («Falta la cota …»); dentro del rango → `compatible`; fuera → `incompatible`; solape parcial → `desconocido`. Una cota rota (valor nominal fuera de su propio rango) cuenta como ausente. Unidades distintas → `desconocido`. No se usan cotas de plataforma para una réplica concreta.
3. **Ocupación de raíl** (en índices de ranura, `railSlotIndex`, nunca mm). Solo entre piezas hermanas del mismo anfitrión y ranura, y solo si se conocen las dos posiciones y las dos huellas (`railFootprintSlots`): solape → `incompatible` en ambas; huella o posición ausentes → `desconocido`. No se comprueba el límite del raíl: la base no guarda cuántas ranuras tiene ni dónde está el 0. Una ranura de cardinalidad `one` con dos piezas → `incompatible` en ambas. Dos piezas en una ranura **sin describir** (entraron por excepción) o con filas que discrepan en la cardinalidad → `desconocido`: no se sabe cuántas admite.
4. **Reglas cruzadas con fuente** (cargador GBBR frente a AEG, rosca CW frente a CCW, tubo mil-spec frente a comercial, rosca 24 mm frente a 14 mm): no son código, son **datos**: exclusiones declaradas entre interfaces (`interfaceExclusions`) o excepciones de un caso concreto. El motor no tiene ningún slug escrito. Sin ese dato, `desconocido`. Las exclusiones se guardan en `interface_exclusions` (migración 0010).
5. **Excepciones** (`compat_overrides`). Una excepción que aplica **sustituye a la regla de interfaz** (1, con la 4 y la 7 dentro) en ambos sentidos. Aplican las de `target` plataforma o réplica a las piezas que cuelgan de la raíz, y las de `target` pieza a las que cuelgan de esa pieza; las **exclusiones** (`incompatible`) de réplica o plataforma valen además a cualquier profundidad (montar sobre un adaptador no es un atajo). Precedencia: primero el destino (pieza > réplica > plataforma: una de plataforma nunca pisa a una de réplica) y a igual destino la que fija la ranura. Si el grupo más específico se contradice → `desconocido`. Una excepción **positiva** (`compatible`, `requiere_modificacion`) debe llevar `slotKey`: sin él no dice dónde vale y da `desconocido`. Una excepción `compatible_con_adaptador` no nombra la pieza: da `desconocido`. Una excepción positiva que choca con una exclusión declarada de la regla 1 da `desconocido`. Las reglas 2 y 3 se siguen aplicando (manda la peor).
6. **Comunidad: no implementada en v1.** Los informes de «lo he montado» no existen aún y, además, nunca anularán una incompatibilidad física sin revisión.
7. **Adaptadores.** Búsqueda en el grafo de `adapters` (`fromInterface` = la que ofrece la ranura, `toInterface` = la que exige la pieza), **máximo 2 saltos**, sin repetir pieza ni volver atrás. Orden determinista: mayor confianza, menos saltos, ids; **sin precio** (no hay precios en v1). Cada propuesta lleva sus piezas, confianza, fuente y evidencia: la interfaz las presenta para «aceptar adaptador» en un clic. No se propone un camino con un eslabón descartado aquí por una excepción `incompatible` o `requiere_modificacion` (del adaptador en esta réplica, plataforma o anfitriona, o de la pieza sobre ese adaptador). Por lo demás, el motor no comprueba que el adaptador en sí se monte en la ranura: lo supone por su propio hecho (`from → to`).

Cuando varias reglas aplican, **manda el peor veredicto** (`incompatible` > `desconocido` > `requiere_modificacion` > `compatible_con_adaptador` > `compatible`).

## 4. Réplicas dentro de una plataforma
Una plataforma agrupa réplicas que difieren en lo que importa (por ejemplo, la rosca de boca). Para no atribuir a todas un hecho de una, `slots[].replicaSlug` (opcional, solo con dueño plataforma) limita la ranura a una réplica y **sustituye** a la de plataforma de la misma clave. Se guarda en la tabla `replica_slots` (migración 0010), aparte de `slots` porque el índice único de esta (plataforma, clave) impediría que dos réplicas tuvieran la misma ranura. Una ranura de plataforma solo se siembra si el hecho vale para todas sus réplicas. La primera réplica con ranuras es la SOPMOD M4 Next Generation de Tokyo Marui ([detalle](../catalogo/banco-m4-sopmod.md)); le siguen la AK Storm, la Hi-Capa 4.3 D.O.R ([detalle](../catalogo/banco-ak-hicapa.md)) y la Glock 17 Gen4 ([detalle](../catalogo/banco-glock.md)).

## 5. Informe
`EvaluationReport`: `engineVersion`, `catalogEpoch`, `epochMatches`, `verdict` global (peor de los nodos; sin piezas es `sin_piezas`: no hay nada que comprobar y no se pinta como un acierto, salvo que la réplica o la plataforma no estén en el catálogo: entonces `desconocido`), `nodes[]` y `emptyRequiredSlots[]`. Cada `NodeReport`: `verdict`, `reason` (lenguaje claro, sin ids ni jerga, texto plano, ≤ 300 caracteres), `confidence` y `source` (nulos solo en `desconocido`), `evidence[]` (los hechos usados), `adapters[]`, `newSlots[]` (ranuras que aporta la pieza: ranuras dinámicas, docs/03 §3.2), `rules[]` y `demo` (algún hecho es `is_demo`).

`engineVersion` (`ENGINE_VERSION`, hoy `1.1.0`) sube con cualquier cambio de reglas: invalida los veredictos guardados y los builds de oro.

Casos límite: plataforma o réplica del build distintas de las del snapshot → todo `desconocido`; pieza retirada del catálogo o padre ausente → `desconocido`; `catalogEpoch` distinto → se evalúa contra el catálogo actual y `epochMatches` es `false`.

### `build-changed`
El contrato añade, **todos opcionales** (el v1 original sigue siendo válido, `schemaVersion` no cambia): `engineVersion`, y por nodo `reason` (≤ 300, sin `<`, `>` ni controles), `confidence` y `sources` (URL https, ≤ 8). Es un mensaje `postMessage` que no se guarda, así que no necesita migración.

## 6. Rendimiento
El catálogo se compila una vez por snapshot (`WeakMap`; el snapshot se trata como inmutable). Evaluar un build típico (~12 piezas, catálogo de 400) tarda ≪ 5 ms (la mediana se comprueba en `bench.test.ts`); compilar el catálogo la primera vez es único por snapshot.

## 7. Pruebas
- Unitarias por regla (`evaluate.test.ts`) y casos de la segunda revisión, 1.0.0 → 1.1.0 (`revision.test.ts`): claves con nombre de `Object.prototype`, fuentes contradictorias, adaptadores descartados, cotas rotas.
- **30 builds de oro** documentales en `src/oro/*.json` (`oro.test.ts`): cada uno con su snapshot mínimo (solo los hechos que cita, con la URL de la ficha), su build, el veredicto, la confianza y la fuente esperados y la evidencia en texto. Cubren los cinco veredictos (≥ 4 cada uno). Cada interfaz de los casos va sin fuente primaria (ninguna la tiene hoy), así que ninguno da un `incompatible` por interfaz: los incompatibles salen de exclusiones explícitas de la ficha. Además, una **prueba de mutación**: quitar cualquier hecho usado por un veredicto positivo lo cambia. Cuando el oro difiere del caso candidato de la semilla, el JSON lo dice en `nota` (la política del motor es más prudente: una norma sin fuente baja la confianza de alta a media; «no figura en la lista» o «la ficha solo cita raíl» no bastan para `incompatible` y quedan `desconocido`).
- **Propiedades** con `fast-check` (`properties.test.ts`): determinismo; ida y vuelta de serialización; el orden de inserción no cambia el veredicto; quitar una pieza (y su rama) no empeora a las demás; **`compatible` nunca sale si falta un dato** (oráculo independiente que reconstruye la cadena desde el snapshot); toda salida lleva fuente y confianza salvo `desconocido`; confianza = mínimo.
- Rendimiento y cobertura: `pnpm --filter @taller6mm/compat coverage` (umbral ≥ 90 % de líneas, sentencias y funciones; ramas ≥ 80 %).

## 8. Lo que NO hace el v1
- Comunidad (regla 6), precios o disponibilidad al ordenar adaptadores, internos (gearbox, hop-up), peso o longitud.
- Límite del raíl y posición del índice 0 (faltan datos en la base).
- Verificar que el adaptador propuesto se monte en la ranura.
- Convertir `railSlotIndex` o posiciones esquemáticas a mm.
- Cotas de plataforma como sustituto de la de una réplica.
- El oro final de M4 y AK se cierra cuando el contenido de la semilla pase de candidato a sembrado: hoy cada caso se ha transcrito de los casos candidatos, no de la base.
