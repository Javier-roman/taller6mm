# Casos de veredicto candidatos: plataforma AK (B5, tanda 1)

Generado el 2026-12-21 a partir de `catalogo/semilla-ak-tanda1.json` y `catalogo/compat-ak-candidatos.json`. Son **candidatos**: ningún caso está sembrado ni lo calcula todavía el motor; sirven a B1 y a los builds de oro como material con evidencia. Todos los datos son de fichas oficiales (Tokyo Marui, LCT), consultadas el 2026-12-21.

## Cómo leerlos
- **Veredicto**: el del ADR-0016, propuesto en la rama `docs/plan-mvp-banco` (`compatible`, `compatible_con_adaptador`, `requiere_modificacion`, `incompatible`, `desconocido`).
- **Política de «no sé»**: `compatible` solo con evidencia positiva en cada eslabón. LCT dice en cada ficha que fuera de LCT «no puede asegurar la compatibilidad», y Tokyo Marui remite a su tabla de opciones: por eso **todo cruce de marcas es `desconocido`**.
- **Confianza** = la del hecho más débil de la cadena. Una lista «LCT various designs LCK, salvo…» es evidencia positiva para lo no excluido, pero la tratamos como `media` porque no nombra el modelo.
- Las fichas de LCT están en `https://www.lctairsoft.com/en/html/product/show.php?pid=<pid>&cid=70&cid2=<cid2>` (accesorios) y `…cid=69&cid2=81&cid3=13` (réplicas). Abreviamos con el código de producto (PK438) y `pid`; el `pid` y la URL completa están en el campo `fuente` de la semilla.

## 1. Bocacha, apagallamas, silenciador y trazadora (`apagallamas`, `silenciador`, `trazadora`)
| # | Pieza sobre réplica | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| B1 | LCT PK438 (14 mm CCW) sobre LCT LCKM | compatible | LCKM tiene «Muzzle thread: 14mm CCW»; PK438 es de 14 mm CCW y su lista cita la serie LCK sin exigir adaptador para LCKM | PK438 pid 2247; LCKM pid 200 | media |
| B2 | LCT PK438 sobre LCT LCK-104 | compatible_con_adaptador | LCK-104 tiene 24 mm CW; la ficha de PK438 dice que LCK-104 «should be assembled the PK437» | PK438 pid 2247; LCK-104 pid 184; PK437 pid 2244 | alta |
| B3 | LCT ZDTK PUTNIK (24 mm CW) sobre LCT LCKM (14 mm CCW) | compatible_con_adaptador | PK311 (M14x1.0 LH a M24x1.5 RH) lo lista; la ficha de PUTNIK dice «Can be used with PK311» | PUTNIK pid 377; PK311 (ja) pid 462; LCKM pid 200 | alta |
| B4 | LCT ZDTK-4 (14 mm CCW) sobre LCT LCK-12 | incompatible | La ficha de ZDTK-4 excluye de forma explícita LCK-12, ZK-12, ZK-12U, LCK-15 y LCK-19 (incompatible en directo; una cadena con adaptadores no está documentada y quedaría `desconocido`) | ZDTK-4 pid 373 | media |
| B5 | Tokyo Marui Pro Silenciador corto (14 mm CCW) sobre LCT LCK-104 con PK437 | desconocido | Cruce de marcas: LCT no asegura piezas ajenas y TM solo lo declara para sus réplicas | PK437 pid 2244; listado de opciones TM productid=198 | alta |
| B6 | LCT PK438 sobre LCT LCK-74M | desconocido | La ficha de LCK-74M publica «14mm CCW / 24mm CW» sin decir cuál es de serie | LCK-74M pid 196 | alta |
| B7 | Tokyo Marui NEW Full Auto Tracer (14 mm CCW) sobre Tokyo Marui AK74MN | desconocido | Ambas fichas hablan de 14 mm CCW, pero la de la trazadora no nombra la AK74MN y pide mirar la tabla de opciones, que no se ha leído | AK74MN `nextgeneration/198`; trazadora `option/2/086` | media |

## 2. Adaptador de rosca (`adaptador-rosca`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| A1 | PK437 sobre LCT LCK-104 | compatible | La ficha de PK437 lista LCK-104 | PK437 pid 2244 | alta |
| A2 | PK437 sobre LCT LCKM | incompatible | PK437 entra en 24 mm CW; LCKM tiene 14 mm CCW y no figura en la lista de PK437 | PK437 pid 2244; LCKM pid 200 | media |
| A3 | PK404 sobre LCT LCK-12 | compatible | La ficha de PK404 lista LCK-12 | PK404 pid 320 | alta |
| A4 | PK404 sobre Tokyo Marui AK47 | desconocido | La ficha de PK404 no publica la rosca de entrada ni habla de otras marcas | PK404 pid 320 | alta |
| A5 | PK311 (M14x1.0 LH a M24x1.5 RH) con ZDTK-4P | compatible | La ficha de PK311 lista ZDTK-4P | PK311 pid 462 | alta |
| A6 | PK311 sobre Tokyo Marui AKS74U | desconocido | TM publica 14 mm CCW para su boca; LCT no asegura piezas ajenas | AKS74U `nextgeneration/199`; PK311 pid 462 | alta |

## 3. Culata (`culata-fija`, `culata-plegable`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| C1 | LCT PK173 (madera fija) sobre LCT LCK-74M | compatible | LCK-74M está en la lista oficial | PK173 pid 673 | alta |
| C2 | LCT PK173 sobre LCT LCK-104 | desconocido | LCK-104 no figura en la lista de PK173 (no figurar no es lo mismo que ser incompatible) | PK173 pid 673 | alta |
| C3 | LCT PK344 sobre el tubo LCT PK340 | compatible | PK340 dice «Can be used with PK308 / PK344 / PK353» | PK340 pid 312 | alta |
| C4 | LCT PK308 sobre LCT LCKM | desconocido | La lista de PK308 no incluye LCKM | PK308 pid 309 | alta |
| C5 | LCT PK344 sobre Tokyo Marui AKS47 | desconocido | Cruce de marcas, y la culata de la AKS47 es plegable propia | PK344 pid 1710; AKS47 `nextgeneration/463` | alta |

## 4. Riel y montura de óptica (`montura-optica`, `segmento-rail`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| R1 | LCT PK357 sobre LCT LCKS-74UN | compatible | Lista oficial | PK357 pid 892 | alta |
| R2 | LCT PK357 con LCT PK209 o PK212 | incompatible | La ficha dice «This item is not compatible with PK209 / PK212» | PK357 pid 892 | alta |
| R3 | Montaje de óptica en Tokyo Marui AK74MN | compatible_con_adaptador | La base lateral no basta: la ficha exige el riel lateral de 20 mm, vendido aparte | AK74MN `nextgeneration/198`; AKS74N `nextgeneration/220` | media |
| R4 | LCT PK229 sobre LCT MPi-AKS-74NK | compatible | Lista oficial | PK229 pid 1285 | alta |
| R5 | LCT PK218 sobre LCT LCK-12 | incompatible | La ficha excluye LCK-12 de forma explícita | PK218 pid 868 | alta |
| R6 | LCT PK294 sobre el cañón exterior de Tokyo Marui AK74MN | desconocido | PK294 admite cañón de Ø13 a 16,8 mm, pero TM no publica el diámetro del cañón exterior | PK294 pid 888; AK74MN `nextgeneration/198` | alta |

## 5. Guardamanos (`guardamanos-ak`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| G1 | LCT PK060 sobre LCT LCKS-74UN | compatible | Lista oficial | PK060 pid 628 | alta |
| G2 | LCT PK058 sobre LCT LCKM-63 | compatible_con_adaptador | La ficha dice que esa serie necesita sustituir la pieza PK167 (retén) | PK058 pid 279 | alta |
| G3 | LCT PK058 sobre LCT PP-19-01 | requiere_modificacion | Hay que desmontar las piezas metálicas para cargarlo directo, según la ficha | PK058 pid 279 | media |
| G4 | LCT PK434 sobre LCT LCK-104 | compatible | Lista oficial | PK434 pid 2200 | alta |
| G5 | LCT PK060 sobre LCT LCK-104 | desconocido | LCK-104 no está en la lista de PK060 | PK060 pid 628 | alta |

## 6. Pistolete (`pistolete-ak`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| P1 | LCT PK057 sobre LCT LCK47 | compatible | Lista oficial («LCK47 / LCK47S») | PK057 pid 591 | alta |
| P2 | LCT PK364 sobre LCT LCK-47 | incompatible | La ficha excluye LCK-47 y LCK-47S | PK364 pid 895 | alta |
| P3 | LCT PK045 sobre LCT LCK-12 | incompatible | Exclusión explícita | PK045 pid 280 | alta |
| P4 | LCT PK009 sobre LCT LCK-104 | compatible | «LCT various designs LCK» y LCK-104 no está excluido | PK009 pid 563 | media |
| P5 | LCT PK187 sobre Tokyo Marui AK47 | desconocido | Cruce de marcas | PK187 pid 594; AK47 `nextgeneration/440` | alta |

## 7. Cargador (`cargador-ak`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| M1 | Cargador TM de 480 para AKS74U sobre Tokyo Marui AK47S (Standard) | incompatible | El listado de opciones y la ficha del AKS74U dicen que no es compatible con el tipo estándar | TM opciones productid=198; AKS74U `nextgeneration/199`; AK47S `standard/27` | alta |
| M2 | Cargador AK estándar sobre Tokyo Marui AKS47 | compatible_con_adaptador | Trae 2 adaptadores; se desactivan el autostop y la liberación del cerrojo | AKS47 `nextgeneration/463` | alta |
| M3 | Cargador de AK74 sobre Tokyo Marui AK Storm | incompatible | «AK74用マガジンとはマガジンの互換性がありません» | AK Storm `nextgeneration/476` | alta |
| M4 | LCT PK121 (70 bolas) sobre LCT LCK-104 | compatible | «LCT various designs LCK» sin excluir LCK-104 | PK121 pid 281 | media |
| M5 | LCT PK121 sobre LCT RPD | incompatible | RPD está excluido en la ficha | PK121 pid 281 | alta |
| M6 | LCT PK121 sobre Tokyo Marui AK47 | desconocido | Cruce de marcas; TM tampoco certifica cargadores ajenos | PK121 pid 281; AK47 `nextgeneration/440` | alta |

## 8. Empuñadura delantera (`empunadura-angular`, `empunadura-vertical`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| F1 | LCT PK283 (3 posiciones) sobre LCT LCK-104 | compatible | «LCT various designs LCK» | PK283 pid 870 | media |
| F2 | LCT M022 sobre cualquier réplica | desconocido | La ficha no lista modelos ni fijación | M022 pid 1962 | alta |
| F3 | LCT PK406 sobre una AEG de LCT | compatible | «For LCT AEG» | PK406 pid 322 | media |
| F4 | LCT PK406 en el guardamanos M-LOK de la AK Storm | desconocido | PK406 no publica el sistema de fijación; la AK Storm tiene M-LOK y raíl de 20 mm, y cruce de marcas | PK406 pid 322; AK Storm `nextgeneration/476` | alta |
| F5 | LCT PK283 sobre Tokyo Marui AK102 | desconocido | Cruce de marcas y sin fijación publicada | PK283 pid 870; AK102 `nextgeneration/219` | alta |

## 9. Óptica (`red-dot`, `mira-telescopica`)
| # | Caso | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|
| O1 | Tokyo Marui MTD sobre AK74MN | desconocido | MTD va en raíl de 20 mm y la AK74MN pide un riel lateral de 20 mm aparte, pero ninguna ficha nombra al otro modelo (mismo criterio que O4) | MTD `option/3/456`; AK74MN `nextgeneration/198` | media |
| O2 | Tokyo Marui Pro Scope zoom sobre AKS74N | compatible_con_adaptador | Necesita anillos y base; la AKS74N usa el riel lateral AK74 de 20 mm y el anillo M | Pro Scope `option/3/122`; AKS74N `nextgeneration/220` | media |
| O3 | Tokyo Marui NEW Illuminated Short Zoom sobre AKS74N | compatible_con_adaptador | Trae anillos para raíl de 20 mm; falta el riel lateral | `option/3/283`; AKS74N `nextgeneration/220` | media |
| O4 | Tokyo Marui MTD sobre AK Storm | desconocido | La ficha pide mirar la tabla de opciones y no nombra la AK Storm (que trae montura propia para otro modelo) | MTD `option/3/456`; AK Storm `nextgeneration/476` | media |
| O5 | Cualquier óptica con «20mm» sobre un raíl Picatinny | desconocido | TM escribe «20mm» y no afirma la norma Picatinny; no se asume | MTD `option/3/456` | alta |

## Lo que falta para que haya al menos un caso por veredicto y tipo
Todos los tipos de pieza tienen ≥ 4 casos. Veredictos con pocos casos de esta tanda: `requiere_modificacion` (solo G3). Las «tapas de receptor» (ZB-33, PK213) tienen 2 accesorios y no alcanzan el mínimo de 3 por tipo: no cuentan para el umbral y no tienen casos.
