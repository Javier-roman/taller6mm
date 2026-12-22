# Primera réplica montable: SOPMOD M4 Next Generation (Tokyo Marui)

Datos en `catalogo/banco-m4-sopmod.json`, sembrados como `is_demo`. Comprobado con el motor real en `packages/db/test/banco-montable.test.ts`.

**Por qué esta réplica.** Su ficha describe la boca, el raíl, el tubo de culata y el cargador, y el fabricante publica además un listado de opciones para este modelo concreto. Las demás M4 de la semilla no se tocan: comparten plataforma (`m4a1`), pero sus fichas no dicen lo mismo, así que las ranuras cuelgan de la réplica.

## Ranuras
| Ranura | Interfaz | Piezas | Confianza |
|---|---|---|---|
| Boca | 14 mm inversa (al quitar el compensador) | una | media |
| Raíl superior, inferior, izquierdo y derecho | raíl de 20 mm de Tokyo Marui | varias | media |
| Culata | tubo M4 de Tokyo Marui | una | media |
| Cargador | pozo M4 Next Generation | una | alta |

## Veredictos
| Pieza | Ranura | Veredicto |
|---|---|---|
| Trazadora Full Auto Tracer, silenciador Pro corto, apagallamas APS de tres puntas | boca | compatible |
| Silenciador táctico de 16 mm a derechas | boca | **incompatible**: su ficha excluye las bocas de 14 mm inversa |
| Visores MTD y NEW Pro Sight | raíl superior | compatible |
| Holosun HS515CM | raíl superior | no sé: pide Picatinny y Tokyo Marui solo habla de 20 mm |
| Empuñadura corta, bípode Accuracy | raíl inferior | compatible |
| Empuñadura abatible APS | raíl inferior | no sé, por lo mismo |
| Linterna CQ-Flash | cualquier raíl | compatible |
| Culata VLTOR EMOD | culata | compatible |
| Culata APS CRS | culata | no sé: nombra la M4 AEG de Tokyo Marui sin decir qué serie |
| Cargadores Next Generation de 82 y 430 bolas | cargador | compatible |
| Cargador Standard de 68 bolas | cargador | **incompatible**: las dos fichas dicen que no son intercambiables |
| Tambor doble | cargador | **con adaptador**, el específico para M4 Next Generation |

Todo «compatible» sale con confianza media: ninguna de estas interfaces tiene una norma primaria consultada.

## Límites
- **Raíl de 20 mm no es lo mismo que Picatinny** mientras una fuente no lo diga. Si aparece, se declara una equivalencia y varios «no sé» se resuelven solos.
- Ninguna ficha publica cuántas ranuras de raíl ocupa cada pieza. Dos piezas en el mismo raíl dan «no sé».
- La batería de serie va dentro de la culata original. Las fichas no dicen dónde queda al montar la EMOD.
- El paso de la rosca de boca, las medidas de las piezas nuevas y las posiciones de las ranuras no están verificados.
- El adaptador del tambor se agrupa con los cargadores: el catálogo no tiene familia de adaptadores de cargador.

## Fuentes
Lecturas del 22-12-2026 en `tokyo-marui.co.jp`: fichas de la SOPMOD y la M4A1 Standard, sus listados de opciones y las fichas de opciones citadas en el JSON. `robots.txt` responde 404 y no hay `Content-Signal`; espera de 6 s entre peticiones y User-Agent `Taller6mmBot/0.1`. Las fichas de APS y Holosun son las de la [diligencia del 21-12-2026](../fuentes/diligencia-b5-2026-12-21.md).

- **La tabla de compatibilidad en PDF no se usa.** El propio documento prohíbe copiar, procesar o distribuir su contenido. Ningún dato de aquí sale de ella.
- **Condiciones de uso de Tokyo Marui, leídas el 22-12-2026.** Prohíben reproducir textos e imágenes sin permiso escrito, salvo lo que admita la ley. Aquí solo hay hechos redactados por nosotros, sin textos, fotos ni precios. Conviene que Javi lo valide antes de producción.
