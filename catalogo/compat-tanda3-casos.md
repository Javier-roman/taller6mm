# Casos de veredicto candidatos: MP5, G36 y SCAR (B5, tanda 3)

Generado el 2026-12-21 a partir de `catalogo/semilla-tanda3-mp5-g36-scar.json` y `catalogo/compat-tanda3-candidatos.json`. Son **candidatos**: ninguno está sembrado ni lo calcula todavía el motor; sirven a B1 y a los builds de oro como material con evidencia. Todos los datos son de fichas oficiales (Tokyo Marui, LCT) leídas el 2026-12-21.

## Cómo leerlos
- **Veredicto**: el del ADR-0016 (`compatible`, `compatible_con_adaptador`, `requiere_modificacion`, `incompatible`, `desconocido`).
- **Política de «no sé»**: `compatible` solo con evidencia positiva en cada eslabón. Tokyo Marui declara la compatibilidad con su selector de opciones por modelo (`opciones_listadas` en el JSON de candidatos) y remite a su tabla PDF, que no se pudo leer como texto. Que una opción no salga en el selector de un modelo **no** es incompatibilidad: es `desconocido`. Los cruces de marca (LCT con Marui) son siempre `desconocido`: LCT dice que no puede asegurar la compatibilidad con productos ajenos.
- **Confianza** = la del hecho más débil de la cadena. Una opción que sale en el selector, pero cuyo montaje físico la ficha no describe, es `media`.
- Las opciones de Marui se citan como `option/<categoría>/<número>` bajo `https://www.tokyo-marui.co.jp/products/`; los modelos, por su `productid` (504, 497, 487, 10, 7, 12, 13, 22, 263, 231, 270, 256, 264).
- Casos en los que figura una pieza ya sembrada por otra tanda (MTD, trazadora, zoom): no se usan aquí para no depender de ids de ramas aún sin fusionar.

## 1. Ópticas y monturas (`red-dot`, `montura-optica`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| O1 | `tokyo-marui-new-prosight` sobre `tokyo-marui-mp5-a4-next-gen` con la base `tokyo-marui-mp5-next-gen-mount-base` | compatible_con_adaptador | El punto rojo es de raíl de 20 mm y la base de 20 mm es propia de la serie; sin la base no hay dónde ponerlo | option/3/144 y option/4/453 salen en el selector del productid 504; ficha de la base: «光学サイトを搭載» | media |
| O2 | `tokyo-marui-micro-prosight` sobre `tokyo-marui-mp5-a5-next-gen` con `tokyo-marui-mp5-next-gen-micro-prosight-mount` | compatible_con_adaptador | Montura dedicada a la serie con mira de respaldo; el Micro ProSight va aparte | option/3/396 y option/4/454 salen en el selector del productid 487; ficha de la montura (no publica cómo se fija) | media |
| O3 | `tokyo-marui-micro-prosight` con `tokyo-marui-micro-prosight-mid-high-mount` sobre la base de `tokyo-marui-mp5-sd6-next-gen` | compatible_con_adaptador | La montura media/alta es para bases de 20 mm; la base de la serie es de 20 mm | option/4/405 y option/4/453 salen en el selector del productid 497; fichas de ambas | media |
| O4 | `tokyo-marui-mount-ring-high-25-4` sobre `tokyo-marui-mp5-sd6-standard` | desconocido | Las anillas piden una base de 20 mm y el selector de esa réplica no lista ninguna base | option/4/379 sale en el productid 13, sin ninguna base de 20 mm en la lista | alta |
| O5 | `tokyo-marui-mp5-next-gen-mount-base` sobre `tokyo-marui-mp5a4-hg-standard` | desconocido | La base se anuncia para la serie Next Generation y no sale en el selector de la Standard | ficha option/4/453 («次世代電動ガン MP5シリーズ対応»); selector del productid 10 | media |
| O6 | `tokyo-marui-new-prosight` en la montura `tokyo-marui-micro-prosight-mid-high-mount` | incompatible | La montura es dedicada al Micro ProSight («専用») | ficha option/4/405: «マイクロプロサイト専用» | media |
| O7 | `tokyo-marui-micro-prosight` sobre `tokyo-marui-scar-h-next-gen` | compatible | Sale en el selector del modelo y el Micro ProSight trae su propia base de 20 mm; la ficha de la SCAR no describe el raíl superior, de ahí la confianza | selector del productid 270; ficha option/3/396 (base incluida) | media |

## 2. Cargadores y adaptadores (`cargador-mp5`, `clip-cargadores`, `adaptador-tambor`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| A1 | Tambor doble de Marui con `tokyo-marui-twin-drum-adapter` (serie MP5) en `tokyo-marui-mp5a4-hg-standard` | compatible_con_adaptador | La ficha del adaptador tiene una variante para la serie MP5 y el selector la lista | option/1/380 y selector del productid 10 («serie MP5用») | alta |
| A2 | Tambor doble con el adaptador de la serie G36 en `tokyo-marui-g36c-standard` | compatible_con_adaptador | El selector lista la variante G36 | option/1/380 y selector del productid 22 («G36シリーズ用») | alta |
| A3 | Tambor doble con el adaptador de la serie M4 Next Generation en `tokyo-marui-scar-l-next-gen` | compatible_con_adaptador | El selector de la SCAR-L lista la variante «次世代M4シリーズ用» | option/1/380 y selector del productid 256 | alta |
| A4 | Tambor doble con adaptador en `tokyo-marui-mp5-a4-next-gen` | desconocido | El selector del productid 504 no lista el tambor ni el adaptador | selector del productid 504 | media |
| A5 | `tokyo-marui-twin-drum-adapter` en `tokyo-marui-scar-h-next-gen` | desconocido | El selector del productid 270 no lista el adaptador ni el tambor | selector del productid 270 | media |
| A6 | `lct-tp001-tp5-90rds-magazine` en `lct-tp5-a2-pro-aeg` | compatible | La ficha del cargador dice «For LCT TP5 series» y la réplica trae cargador de 90 bolas | ficha TP001 (pid 2226) y ficha de la réplica (pid 2237) | alta |
| A7 | `lct-tp001-tp5-90rds-magazine` en `lct-tp5-a2-aeg` | compatible | Ídem: serie TP5 de LCT y capacidad de 90 bolas | ficha TP001 (pid 2226) y ficha de la réplica (pid 2208) | alta |
| A8 | `lct-tp001-tp5-90rds-magazine` en `tokyo-marui-mp5-a4-next-gen` | desconocido | LCT no asegura piezas ajenas y Marui no declara cargadores de otra marca | ficha TP001 (pid 2226); ficha 504 | alta |
| A9 | `tokyo-marui-mp5-next-gen-double-magazine-clip` con dos cargadores de `tokyo-marui-mp5-a5-next-gen` | compatible | Clip propio de la serie y listado para el modelo | option/5/455 y selector del productid 487 | alta |
| A10 | `tokyo-marui-mp5-next-gen-double-magazine-clip` con cargadores de `tokyo-marui-mp5a4-hg-standard` | desconocido | El clip es de la serie Next Generation y los cargadores Standard son otros | ficha option/5/455; selector del productid 10; ficha 504 | media |
| A11 | Cargador de `tokyo-marui-mp5-a4-next-gen` en `tokyo-marui-mp5a4-hg-standard` | incompatible | La ficha avisa de que los cargadores NG no sirven en los MP5 de otras series | ficha 504: «他シリーズのMP5モデルとは…互換性がありません» | alta |
| A12 | Cargador de `tokyo-marui-mp5-sd6-next-gen` en `tokyo-marui-mp5-sd6-standard` | incompatible | Ídem en la ficha de la SD6 NG | ficha 497 | alta |
| A13 | Cargador de `tokyo-marui-mp5-a5-next-gen` en `tokyo-marui-mp5-j-standard` | incompatible | Ídem en la ficha de la A5 NG | ficha 487 | alta |
| A14 | Cargador de `tokyo-marui-scar-h-next-gen` en `tokyo-marui-m4a1-carbine-standard` | incompatible | La ficha dice que no es compatible con los cargadores de la serie Standard | ficha 270: «電動ガン スタンダードタイプとはマガジンの互換性がありません» | media |
| A15 | Cargador de `tokyo-marui-mp5a4-hg-standard` en `tokyo-marui-mp5-a4-next-gen` | incompatible | La advertencia de la ficha NG es simétrica («no es compatible con otras series»), pero solo está escrita desde el lado NG | ficha 504 | media |

## 3. Empuñaduras, correas y accesorios de raíl (`empunadura-vertical`, `bipode`, `correa`, `protector-rail`, `bateria`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| E1 | `tokyo-marui-vertical-foregrip` en `tokyo-marui-g36k-next-gen` | compatible | Listada para el modelo; pide raíl de 20 mm bajo el cañón | option/5/081 y selector del productid 231 | media |
| E2 | `tokyo-marui-tactical-bipod` en `tokyo-marui-g36k-next-gen` | compatible | Listado para el modelo | option/5/197 y selector del productid 231 | media |
| E3 | `tokyo-marui-tactical-bipod` en `tokyo-marui-mp5-a4-next-gen` | desconocido | El selector del productid 504 no lo lista | selector del productid 504 | media |
| E4 | `tokyo-marui-vertical-foregrip` en `tokyo-marui-scar-l-next-gen` | desconocido | El selector del productid 256 no la lista | selector del productid 256 | media |
| E5 | `tokyo-marui-tactical-sling-set` en `tokyo-marui-mp5-a4-next-gen` | compatible_con_adaptador | Listada; la ficha condiciona el uso a un adaptador trasero aparte cuando el modelo no tenga anclaje | option/5/126 y selector del productid 504 | media |
| E6 | `tokyo-marui-quick-adjust-two-point-sling` en `tokyo-marui-mp5-a5-next-gen` | compatible | Listada para el modelo | option/5/391 y selector del productid 487 | media |
| E7 | `tokyo-marui-rail-cover-set` en `tokyo-marui-g36k-next-gen` | compatible | Listado para el modelo; cubre raíles de 20 mm | option/5/201 y selector del productid 231 | media |
| E8 | `tokyo-marui-rail-cover-set` en `tokyo-marui-scar-h-next-gen` | desconocido | El selector del productid 270 no lo lista | selector del productid 270 | media |
| E9 | `tokyo-marui-an-peq16-battery-case` como caja de batería en `tokyo-marui-g36k-next-gen` | desconocido | Que salga en el selector no prueba la función de batería: la ficha pide comprobar el modelo para ese uso | option/5/199 («対応モデルをご確認ください»); selector del productid 231 | media |
| E11 | `tokyo-marui-an-peq16-battery-case` como pieza de adorno en el raíl de `tokyo-marui-g36k-next-gen` | compatible | Listada para el modelo y de raíl de 20 mm; sin función de batería ni láser | option/5/199 y selector del productid 231 | media |
| E10 | `tokyo-marui-an-peq16-battery-case` en `tokyo-marui-scar-l-next-gen` | desconocido | El selector del productid 256 no lo lista | selector del productid 256 | media |

## 4. Cruces de marca (Tokyo Marui con LCT)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| X1 | `tokyo-marui-mp5-next-gen-mount-base` sobre `lct-tp5-a2-aeg` | desconocido | La base es de la serie NG de Marui y LCT no asegura piezas ajenas | ficha option/4/453; ficha de la réplica LCT | alta |
| X2 | `tokyo-marui-micro-prosight` sobre `lct-tp5-a2-pro-aeg` | desconocido | La ficha de LCT no publica raíl ni montura superior | ficha de la réplica LCT (pid 2237) | alta |
| X3 | `tokyo-marui-vertical-foregrip` en `lct-tp5-a2-pro-aeg` | desconocido | Marui la lista solo para sus modelos y LCT no publica raíl inferior | ficha option/5/081; ficha de la réplica LCT | alta |
| X4 | `tokyo-marui-mp5a4-hg-standard` con el cargador `lct-tp001-tp5-90rds-magazine` | desconocido | Cruce de marcas: ninguna de las dos marcas declara la compatibilidad con la otra | ficha 10; ficha TP001 | alta |

## Notas de revisión
- `requiere_modificacion` queda con 0 casos con fuente: ninguna ficha leída describe una modificación (cortar, taladrar, cambiar piezas internas). Si no hay fuente, no se inventa el caso.
- Falta la lectura humana de la tabla PDF de compatibilidad de Tokyo Marui (símbolos no extraíbles como texto): los casos `media` que dependen del selector mejorarían con ella.
- Una pieza LCT solo se cuenta como compatible con réplicas LCT de la misma serie. Para G36 y SCAR no hay accesorios de otro fabricante con ficha oficial leída: sus casos son solo de Tokyo Marui.
