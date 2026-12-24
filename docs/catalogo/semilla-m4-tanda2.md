# Semilla M4/AR, tanda 2 (B5 del MVP)

Contenido del Banco v1 para la plataforma M4/AR (AEG y GBBR MWS), según el umbral del ADR-0016. Fecha: 21-12-2026. Todo es `is_demo`.

## Archivos
| Archivo | Qué es |
|---|---|
| `catalogo/semilla-m4-tanda2.json` | 62 accesorios con ficha oficial citada, 4 interfaces propuestas y las fuentes descartadas. Se carga junto a la tanda 1 (`packages/db/src/seed/build.ts`). |
| `catalogo/compat-m4-candidatos.json` | Hechos de réplica (H1-H6), ranuras candidatas y 10 adaptadores o monturas con fuente. Datos candidatos para B1: no se siembra. |
| `catalogo/compat-m4-casos.md` | 49 casos de veredicto con su evidencia, base de los 30 builds de oro de B2. |

## Umbral del ADR-0016
| Concepto | Mínimo | Resultado |
|---|---|---|
| Tipos de pieza con datos (grupo de familia) | ≥ 8 | 9: ópticas, bocachas, guardamanos, pistoletes, empuñaduras, culatas, miras, cargadores y accesorios de raíl |
| Accesorios con ficha citada | ≥ 45 (≥ 3 por tipo) | 77 (15 de la tanda 1 y 62 de la tanda 2) |
| Adaptadores y monturas con fuente | ≥ 6 | 10 (7 de ellos con accesorio en la semilla) |
| Casos por veredicto | ≥ 4 cada uno | ver `compat-m4-casos.md` (requiere_modificacion: 0 con fuente) |

Los tipos que faltaban (bocacha y apagallamas, guardamanos, pistolete, empuñadura delantera y culata) ya tienen entre 4 y 10 piezas.

## Cómo se guarda cada dato
- Cada cota con valor lleva fuente https, fecha y confianza, y un `estado`: `verified` solo si la fuente es el dominio oficial de la marca (APS, Holosun, Tokyo Marui) y la confianza es alta; `cited` si la cifra es interpretada o sale del nombre; `pending` si no hay valor. En la base, `verified` se siembra como cota verificada y el resto como citada.
- Lo que la ficha no publica es `null` con motivo. Cifras incoherentes se descartan (por ejemplo, el tubo delgado de APS dice «26.5cm» de diámetro).
- Interfaces nuevas que no existían (`montaje-guardamanos-m4-aeg`, `montaje-pistolete-m4-aeg`, `rosca-m16-cw`, `huella-holosun-509`) se siembran como `pending` con su fuente y confianza (baja o media), nunca como verificadas.
- Las piezas de APS dicen «compatible con M4» por familia, no por medidas: la compatibilidad con una réplica concreta de Tokyo Marui solo sale cuando la ficha la nombra.

## Lo que no se pudo verificar
- Paso de rosca de las bocas (14 mm inversa y 16 mm a derechas) y diámetro del tubo de culata.
- Ancho real del raíl: Tokyo Marui dice «Picatinny (20 mm)», sin norma.
- La tabla oficial de opciones de Tokyo Marui (PDF): descargada, pero no legible como texto.
- Adaptador de rosca CW↔CCW: no hay ficha oficial leída que lo documente.
