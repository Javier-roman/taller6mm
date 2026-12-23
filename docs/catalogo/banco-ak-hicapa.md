# Réplicas montables 2 y 3: AK Storm y Hi-Capa 4.3 D.O.R (Tokyo Marui)

Datos en `catalogo/banco-ak-storm.json` y `catalogo/banco-hi-capa-4-3-dor.json`, sembrados como `is_demo`, con el mismo formato que la [SOPMOD M4](banco-m4-sopmod.md) y sin migración nueva. Los veredictos se comprueban con el motor real en `packages/db/test/banco-ak-hicapa.test.ts`.

**Por qué estas dos.** Sus fichas describen las ranuras y el fabricante publica un listado de opciones para cada modelo. La ficha de la AK Storm da además un cargador que no vale y dos adaptadores incluidos. La LCT LCK-104, la otra candidata, no tiene ninguna exclusión oficial.

## AK Storm (AEG, Next Generation)
| Ranura | Interfaz | Confianza |
|---|---|---|
| Boca | 14 mm inversa (al quitar el apagallamas) | media |
| Raíl superior e inferior | raíl de 20 mm de Tokyo Marui | media |
| Lados izquierdo y derecho | M-LOK | alta |
| Cargador | pozo AK47 Next Generation | alta |

| Pieza | Ranura | Veredicto |
|---|---|---|
| Trazadora, silenciadores Pro corto y tipo Knights | boca | compatible |
| Silenciador táctico de 16 mm a derechas | boca | **incompatible**: su ficha excluye las bocas de 14 mm inversa |
| Visores MTD y Micro Pro Sight (tres colores) | raíl superior | compatible |
| Holosun HS515CM | raíl superior | no sé: pide Picatinny y la ficha no da la norma de esa base |
| Empuñadura vertical, bípode táctico | raíl inferior | compatible |
| Empuñadura abatible APS | raíl inferior | no sé, por lo mismo |
| Tope de mano y placa QD de APS, linterna Streamlight HL-X | lados | compatible |
| Estuche AN/PEQ-16 | lados | **con adaptador**: el raíl M-LOK incluido |
| Cargador AK47 Next Generation de 90 | cargador | compatible |
| Cargadores AK Standard de 70, 250 y 600 | cargador | **con adaptador**, el incluido con la réplica |
| Cargador del AK74 de 480 | cargador | **incompatible**: lo dice la ficha de la réplica |
| Cargador LCT PK121 | cargador | no sé: LCT solo responde de sus réplicas |

Con el adaptador de cargador puesto se pierden la parada automática y la retención del cerrojo, y el cargador propio deja de valer. Va en las notas de la pieza.

## Hi-Capa 4.3 D.O.R (gas)
| Ranura | Interfaz | Confianza |
|---|---|---|
| Óptica | asiento del Micro Pro Sight en la corredera | alta |
| Linterna | raíl de 20 mm de Tokyo Marui | media |
| Cargador | pozo Hi-Capa | alta |

| Pieza | Ranura | Veredicto |
|---|---|---|
| Micro Pro Sight (tres colores) | óptica | compatible |
| Montura alta incluida | óptica | compatible, y admite el visor encima |
| Montura del visor para Glock | óptica | **incompatible**: su ficha la da en exclusiva para la Glock de gas |
| Holosun HS507C X2 y HS507K X2 | óptica | no sé: nadie equipara su huella con la del Micro Pro Sight |
| CQ-FLASH y Micro Light CQX (dos colores), LED Pro Light | linterna | compatible |
| Interruptor con cable | sobre la LED Pro Light | compatible |
| Cinco cargadores de la serie Hi-Capa | cargador | compatible |

- **No hay adaptador**: ninguna fuente leída describe uno para esta pistola.
- La ranura se llama `light` y no `rail.bottom` a propósito. Con el raíl a secas, el motor daría por buenas empuñaduras y bípodes de fusil, y el fabricante solo lista linternas.

## Límites
- Todo «compatible» sale con confianza media: ninguna de estas interfaces tiene una norma primaria consultada.
- **La lista oficial manda más que la anchura del raíl.** La linterna CQ-Flash, la empuñadura corta, el bípode Accuracy y el NEW Pro Sight no salen en el listado de la AK Storm, pero el motor los da por compatibles porque piden el mismo raíl de 20 mm. No figurar no es ser incompatible; aun así, conviene confirmarlo.
- **Raíl de 20 mm y Picatinny.** La ficha de la AK Storm llama «Picatinny» a los raíles M-LOK de 20 mm incluidos. Es la primera fuente que los iguala, pero solo para esa pieza. Declararlo como equivalencia general pide una tabla que no existe; queda para otra tanda.
- La culata de la AK Storm se ajusta, pero la ficha no dice si se cambia: no hay ranura de culata. La Hi-Capa tampoco tiene ranura de boca, por lo mismo.
- No se sabe cuántas ranuras de raíl ocupa cada pieza: dos en el mismo raíl dan «no sé».

## Fuentes
Lecturas del 23-12-2026 en `tokyo-marui.co.jp`: fichas de las dos réplicas, sus listados de opciones y las fichas de opciones citadas en los JSON. En `lctairsoft.com`, la ficha del PK121. Los dos `robots.txt` responden 404 y no hay `Content-Signal`; un hilo por dominio, 6 s entre peticiones y User-Agent `Taller6mmBot/0.1`. Las fichas de APS y Holosun son las de la [diligencia del 21-12-2026](../fuentes/diligencia-b5-2026-12-21.md); la de Streamlight, la de la semilla M4 (15-12-2026).

- **Las tablas de compatibilidad de Tokyo Marui no se usan**, tampoco en HTML (`option_supply/table…`). Llevan el mismo aviso que el PDF: prohíben reutilizar, copiar o procesar su contenido. Se abrieron dos para comprobarlo y ningún dato de aquí sale de ellas; un test lo vigila.
- **Pendiente de Javi:** la tanda 4 de pistolas (`catalogo/semilla-pistolas-tanda4.json` y `compat-pistolas-casos.md`) sí cita esas tablas. Hay que decidir si se rehace con fichas y listados de opciones.
- Peticiones sobrantes, sin datos usados: 82 páginas de LCT (fichas y listados) leídas al valorar la LCK-104, de las que solo se usa la del PK121, dos de Tokyo Marui con la ruta mal formada, un listado que respondió 404 y las fichas de la Hi-Capa E y la Hi-Capa D.O.R.
