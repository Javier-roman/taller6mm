# Semilla tanda 3: MP5, G36 y SCAR (B5 del MVP)

Contenido del Banco v1 para las plataformas MP5, G36 y SCAR según el umbral del ADR-0016, con las fuentes que de verdad se pudieron leer. Fecha: 21-12-2026. Todo es `is_demo`.

## Archivos
| Archivo | Qué es |
|---|---|
| `catalogo/semilla-tanda3-mp5-g36-scar.json` | 19 réplicas, 15 accesorios, 2 interfaces propuestas, 2 familias nuevas y las fuentes descartadas. Se carga junto a la semilla M4 (`packages/db/src/seed/tanda3.ts` y `build.ts`). |
| `catalogo/compat-tanda3-candidatos.json` | Opciones que Tokyo Marui lista por modelo, 8 adaptadores o monturas con fuente y 5 hechos de réplica. Datos candidatos para B1: no se siembra. |
| `catalogo/compat-tanda3-casos.md` | 36 casos de veredicto con su evidencia. |
| `docs/fuentes/diligencia-b5-tanda3-2026-12-21.md` | Dominios leídos, descartados y por qué. |

## Umbral del ADR-0016
| Concepto | Mínimo | Resultado |
|---|---|---|
| Réplicas | ≥ 8 por plataforma | **MP5: 13** (11 Tokyo Marui y 2 LCT, repartidas en `mp5`, `mp5k`, `mp5sd` y `mp5-lcc`). **G36: 3** y **SCAR: 3** (solo Tokyo Marui): no se halló otro dominio oficial de fabricante que se pudiera leer. |
| Tipos de pieza con ≥ 3 accesorios | ≥ 4 | **3**: ópticas y monturas (6), empuñaduras, bípodes y correas (4), cargadores y alimentación (4). Cubrerraíles: 1. |
| Adaptadores y monturas con fuente | ≥ 6 | 8 |
| Casos por veredicto | ≥ 4 cada uno | `compatible` 7, `compatible_con_adaptador` 8, `incompatible` 6, `desconocido` 15; `requiere_modificacion` 0 (ninguna ficha describe modificaciones). |
| Accesorios con ficha citada | ≥ 45 por plataforma | **No se llega**: 15 en toda la tanda. Las piezas de otros fabricantes con ficha oficial legible no existen para estas plataformas. |

## Cómo se guarda cada dato
- Cada cota con valor es del dominio oficial de la marca (Tokyo Marui o LCT), con fuente https, fecha y confianza, y se siembra `verified`. Sin valor es `pending` con motivo.
- El peso va en las notas porque el catálogo no tiene unidad de masa. Una cifra imposible (`29.4kgs` en la LCT TP5 A2) no se usa.
- Las longitudes con culata plegable guardan los dos extremos que publica la ficha (retraída y extendida); el valor intermedio de las SCAR y las dos longitudes de cañón de la SCAR-H, en la nota.
- Tokyo Marui describe sus raíles solo por el ancho (20 mm), sin nombrar la norma Picatinny. Se propone la interfaz `rail-20mm-segun-marui` (`pending`, confianza media); no se hace pasar por `picatinny-mil-std-1913`.
- La compatibilidad entre modelos sale del selector de opciones de Marui por modelo: lo que sale es evidencia positiva; lo que no sale es `desconocido`, nunca incompatible. LCT no asegura piezas ajenas: todo cruce de marcas es `desconocido`.

## Lo que no se pudo verificar
- La tabla PDF oficial de compatibilidad de Tokyo Marui (símbolos no extraíbles como texto).
- Paso de rosca de la boca de la LCT TP5 (solo «14 mm CCW»), peso de la LCT TP5 A2 y dimensiones de la mayoría de opciones de Marui.
- Ninguna ficha de fabricante de G36 o SCAR distinta de Tokyo Marui.
- Las condiciones de uso de Tokyo Marui y LCT siguen sin leerse (pendiente antes de producción).

## Recuentos de tests (se suman a los de `main`)
Con esta tanda sola sobre `main`: piezas 157 → 172, familias de pieza 83 → 85, réplicas 13 → 32, búsqueda `tipo=part` 152 → 167 (9 páginas, 7 en la última), `plataforma=ak` 14 → 27, accesorios sin activo 17 → 32. Si se fusionan antes las ramas de AK (+46 piezas, +11 réplicas) y M4 tanda 2 (+60 piezas), los números esperados son los de `main` más estos deltas: **+15 piezas, +2 familias, +19 réplicas, +15 accesorios sin activo**; `plataforma=ak` suma 13 (tanda 3) a lo que dé la AK.
