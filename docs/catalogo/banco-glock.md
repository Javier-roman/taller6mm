# Réplica montable 4: Glock 17 Gen4 de gas (Tokyo Marui)

Datos en `catalogo/banco-glock-17-gen4.json`, sembrados como `is_demo`, con el mismo formato que la [AK Storm y la Hi-Capa](banco-ak-hicapa.md), sin migración ni piezas nuevas. Los veredictos se comprueban con el motor real en `packages/db/test/banco-glock.test.ts`.

**Por qué esta.** Su ficha describe el raíl de 20 mm y recomienda la montura del Micro Pro Sight, que sirve de adaptador con fuente. En la Glock 17 Gen5 MOS el visor va casi directo y esa montura no figura en su listado de opciones. Las Glock de Umarex son de CO2 o tienen fichas con menos datos.

## Ranuras
| Ranura | Interfaz | Confianza |
|---|---|---|
| Óptica | corredera de Glock de gas de Tokyo Marui | alta |
| Linterna | raíl de 20 mm de Tokyo Marui | alta |
| Cargador | pozo de la Glock 17 de gas de Tokyo Marui | alta |

**No hay ranura de boca**: la ficha no menciona ninguna rosca.

## Veredictos
| Pieza | Ranura | Veredicto |
|---|---|---|
| Montura del Micro Pro Sight para Glock | óptica | compatible |
| Micro Pro Sight (tres colores) | óptica | **con adaptador**, la montura anterior |
| Holosun HS507C X2 y HS507K X2 | sobre esa montura | **incompatible**: su ficha dice que es exclusiva del Micro Pro Sight |
| Holosun HS507C X2 y HS507K X2 | óptica, directas | no sé: ninguna ficha habla de ellas en esta corredera |
| CQ-FLASH y Micro Light CQX (dos colores), LED Pro Light | linterna | compatible |
| Interruptor con cable | sobre la LED Pro Light | compatible |
| Streamlight TLR-1 HL | linterna | no sé: su ficha habla de raíles tipo Glock y MIL-STD-1913; la de la réplica, solo de 20 mm |
| Cargadores G17, G17 Custom, G17 versión 2.0, G22 y largo de 50 | cargador | compatible |
| Cargadores G19, G19 versión 2.0 y G26 | cargador | no sé: no están en el listado de esta réplica, pero ninguna ficha los excluye |

## Límites
- **En la lista del Banco no se ve ningún «no encaja» para esta pistola.** La interfaz pone cada adaptador junto a la pieza que lo pide, pero no ofrece las ranuras de una montura suelta. Los Holosun sobre la montura los evalúa el motor y los cubre el test.
- **La montura es adaptador en la Glock y pieza normal en la Hi-Capa.** El Banco no enseña los adaptadores sueltos; sin esa distinción, la Hi-Capa perdía el motivo de por qué la montura no le vale. `construirSnapshot` retira la regla de adaptador solo si no parte de ninguna ranura de la plataforma y una fuente lo excluye.
- Todo «compatible» sale con confianza media: ninguna de estas interfaces tiene una norma primaria consultada.
- **La única incompatibilidad con fuente está sobre la montura**, no en la pistola. Las fichas y los listados leídos no excluyen ningún cargador ni linterna, y no figurar en un listado no es ser incompatible.
- Los pozos de la G17, la G19 y la G26 son tres interfaces propuestas. Separan lo que el fabricante lista para cada modelo; no afirman que midan distinto.
- El asiento de la montura y el de la corredera D.O.R son dos interfaces, aunque los dos reciben el mismo visor: ninguna ficha dice que sean iguales.
- La montura trae dos tipos, con y sin mira de respaldo. Se siembra como una sola pieza.
- La LED Pro Light solo da corriente a pistolas eléctricas: en esta sirve de linterna.
- Los *backstraps* de la empuñadura (dos formas, dos tallas) vienen en la caja, pero no hay fichas de recambios: no se ofrece ranura.

## Fuentes
Lecturas del 23-12-2026 en `tokyo-marui.co.jp`: 16 páginas, entre fichas de réplica (G17 Gen4, G17 Gen5 MOS, G19 Gen3 y Gen4, G26), listados de opciones (G17 Gen4, G17 Gen5 MOS, G19 Gen4 y G26) y fichas de opciones (montura para Glock, montura media y alta, Micro Pro Sight, CQ-FLASH, Micro Light CQX, LED Pro Light y su interruptor). `robots.txt` responde 404 y no hay `Content-Signal`; un hilo, 7 s entre peticiones y User-Agent `Taller6mmBot/0.1`. Las fichas de Holosun son las de la [diligencia del 21-12-2026](../fuentes/diligencia-b5-2026-12-21.md); la de Streamlight, la de la semilla M4 (15-12-2026).

- **Las tablas de compatibilidad de Tokyo Marui no se han abierto ni se usan**: prohíben reutilizar su contenido. Un test vigila que ninguna regla las cite.
- **Pendiente de Javi:** las fichas de los cargadores, sembradas en la tanda 4, sí citan esas tablas en sus notas. Las reglas de aquí se apoyan solo en fichas y listados de opciones. Es la misma decisión que ya estaba abierta en [AK Storm e Hi-Capa](banco-ak-hicapa.md).
