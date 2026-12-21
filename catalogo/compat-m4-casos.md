# Casos de veredicto candidatos · M4/AR (B5, tanda 2)

Base de los 30 builds de oro de B2 (ADR-0016). Es un **documento**, no un esquema: B1 y B2 deciden cómo se codifican.
Generado el 21-12-2026. Todo sale de fichas oficiales de Tokyo Marui, APS y Holosun (más las de Streamlight que ya constaban en la tanda 1). Ver `semilla-m4-tanda1.json`, `semilla-m4-tanda2.json` y `compat-m4-candidatos.json`.

## Cómo leerlo
- **Veredicto** es el que debería dar el motor **si todos los hechos de la cadena están en la base**. Los nombres son los de `packages/compat/src/verdict.ts`: `compatible`, `compatible_con_adaptador`, `requiere_modificacion`, `incompatible`, `desconocido`.
- **Evidencia** cita el hecho de réplica (H1-H6, en `compat-m4-candidatos.json`) y la ficha de la pieza. Una ficha de pieza que solo dice «compatible con M4» sin nombrar la réplica da, como mucho, confianza **baja**.
- **Conf.** es la del eslabón más débil. Una interfaz de la semilla marcada «propuesta» (por ejemplo `montaje-guardamanos-m4-aeg`) nunca da confianza alta.
- Hoy las plataformas `m4a1` y `mws` del catálogo siguen en estado `pendiente` (sin fuente): los hechos de réplica H1-H6 son los que lo sustituyen, y B1 debe poder guardarlos.
- Abreviaturas de réplica: **MWS** = `tokyo-marui-m4a1-mws` (GBBR); **NG** = `tokyo-marui-m4a1-carbine-next-gen`; **STD** = `tokyo-marui-m4a1-carbine-standard`; **SOPMOD** = `tokyo-marui-sopmod-m4-next-gen`; **EVOLT** = `tokyo-marui-m4a1-evolt`; **APS-EBB** = `aps-m4a1-style-ebb-v2`; **APS-KOMP** = `aps-m4-cqb-style-kompetitor`.

## Recuento
| Veredicto | Casos | Ids |
|---|---|---|
| compatible | 15 | B1, B2, B6, G1, P4, E1, C1, S1, S3, O1, O2, M2, M7, R1, R4 |
| compatible_con_adaptador | 4 | G6, G7, O3, O4 |
| requiere_modificacion | 0 |  |
| incompatible | 7 | B3, B4, G5, E3, O7, M1, M5 |
| desconocido | 23 | B5, G2, G3, G4, P1, P2, P3, E2, E4, C2, C3, C4, C5, S2, S4, O5, O6, O8, M3, M4, M6, R2, R3 |
| **Total** | **49** | |

Por tipo (grupo de familia): bocachas 6, guardamanos 7, pistoletes 4, empuñaduras y apoyos 4, culatas y tubos 5, miras mecánicas 4, ópticas y montajes 8, cargadores 7, accesorios de raíl y correas 4.

## Bocachas
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| B1 | MWS | `tokyo-marui-full-auto-tracer` | compatible | La ficha de la trazadora remite a la tabla de compatibilidad de Tokyo Marui (no leída). Sustituye al compensador de serie. H4: admite bocas de 14 mm inversa con el compensador fuera. Ficha de la trazadora: «14mm逆ネジ» (tm option/2/086). | media |
| B2 | NG | `aps-three-prong-flash-hider` | compatible | H1 (14 mm inversa). APS escribe «14mm -ve»: se interpreta como inversa; sin paso de rosca publicado en ninguna de las dos. | media |
| B3 | MWS | `tokyo-marui-tactical-silencer-black` | incompatible | La ficha del silenciador pide boca de 16 mm a derechas y dice que NO se puede montar en 14 mm inversa (option/2/422). H4: la MWS es 14 mm inversa. | alta |
| B4 | STD | `tokyo-marui-tactical-silencer-black` | incompatible | Igual que B3 con H3. | alta |
| B5 | MWS | `tokyo-marui-tactical-silencer-black` + adaptador de rosca | desconocido | No se encontró ningún adaptador 14 mm inversa → 16 mm CW en fichas oficiales (`buscados_sin_resultado`). No se afirma que exista. | n/a |
| B6 | NG | `aps-110mm-mock-silencer` | compatible | Rosca de 14 mm «+/-» (ambos sentidos) según APS, y H1. Sin paso de rosca. | media |

## Guardamanos
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| G1 | NG | `aps-mil-spec-mlok-10-5-handguard` | compatible | APS: «Fits APS / TM / EMG AEG Guns». Nombra a Tokyo Marui, sin modelo ni cotas. Interfaz `montaje-guardamanos-m4-aeg` propuesta. | baja |
| G2 | MWS | `aps-boar-1-0-mlok-13-handguard` | desconocido | La ficha solo dice «ASR / M4»; la MWS es GBBR y APS no la cita. | n/a |
| G3 | EVOLT | `aps-phantom-6-0-mlok-13-5-handguard` | desconocido | La EVOLT tiene cañón intercambiable (H5) y la ficha de APS no la cita. | n/a |
| G4 | APS-KOMP | `aps-7in-od-free-float-unit` | desconocido | Mismo fabricante y dice «ASR / M4», pero la Kompetitor ya trae un guardamanos RIS integrado (tanda 1) y ninguna ficha dice si se cambia. | n/a |
| G5 | guardamanos APS RIS (4 caras de raíl) | `aps-dynamic-hand-stop-type-b-mlok` | incompatible | El tope es M-LOK (APS 1214); el guardamanos RIS ofrece raíl (APS 141) y la ficha no cita ranuras M-LOK. Interfaces distintas. | media |
| G6 | guardamanos Boar 1.0 (solo M-LOK) | `aps-flip-up-tactical-grip` + `aps-mlok-7-slots-rail-adapter` | compatible_con_adaptador | La empuñadura exige Picatinny (APS 116); el Boar ofrece M-LOK (APS 1181); el adaptador convierte M-LOK en «MIL-STD 1913 Rail» (APS 1177). | media |
| G7 | guardamanos KeyMod de otra marca | `aps-flip-up-tactical-grip` + `aps-keymod-rail-4-5-with-qd-plate` | compatible_con_adaptador | La empuñadura exige Picatinny (APS 116); el tramo de APS se fija a KeyMod y ofrece «MIL-STD 1913 Rail» (APS 1146). No hay réplica de la semilla con KeyMod: caso de interfaz. | media |

## Pistoletes
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| P1 | STD | `aps-loading-perfect-angle-grip` | desconocido | Ajustar el motor es montaje normal, no modificación; APS no cita Tokyo Marui. Trae disipador de «altura de motor ajustable» y tornillos (APS 1528): el montaje exige ajustar el motor. APS no cita Tokyo Marui. | n/a |
| P2 | NG | `aps-m4-pistol-grip-with-qd-sling` | desconocido | «M4 style» sin modelos; la NG tiene motor y mecánica propios (ficha NG) y APS no la cita. | n/a |
| P3 | MWS | `aps-416-pistol-grip-with-heat-sink` | desconocido | Pistolete de AEG (disipador de motor) frente a una GBBR sin motor: no hay ficha que lo resuelva. Probablemente incompatible, no afirmado. | n/a |
| P4 | APS-EBB | `aps-m4-pistol-grip-with-qd-sling` | compatible | Misma marca y réplica «M4A1 style» (tanda 1); la ficha dice «compatible with M4 style». | baja |

## Empuñaduras delanteras y apoyos
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| E1 | MWS | `aps-flip-up-tactical-grip` | compatible | H4: R.A.S. con raíl «Picatinny (20 mm)» donde van «forgrips»; APS 116: «Mil-STD 1913 Picatinny». Ojo: 20 mm frente a los 21 mm nominales del Picatinny: cifra de Tokyo Marui sin norma. | media |
| E2 | SOPMOD | `aps-tactical-bipod-1913` | desconocido | H2: R.A.S. de cuatro caras, pero esa ficha no nombra Picatinny. | n/a |
| E3 | MWS | `aps-dynamic-hand-stop-type-b-mlok` | incompatible | El tope es M-LOK (APS 1214); la ficha de la MWS (H4) solo cita raíl Picatinny, sin ranuras M-LOK. | media |
| E4 | cualquiera | `aps-full-metal-bipod` | desconocido | APS lo monta en réplicas de francotirador y habla de «el mismo sistema de montaje» sin nombrarlo. | n/a |

## Culatas y tubos
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| C1 | NG | `aps-crs-collapsible-rifle-stock` | compatible | La ficha dice «TM M4 AEG» sin nombrar la NG. APS 1280: «fully compatible with TM M4 AEG». La ficha NG cita tubo de culata metálico, sin diámetro. | baja |
| C2 | NG | `aps-folding-stock-adapter-ar-m4-aeg` | desconocido | Cambiar la placa final del tubo es cambiar una pieza; en la NG la ficha de APS no dice que encaje. «Fits APS / TM AEG Rifle» e incluye una placa final de tubo (APS 1954): hay que retirar el extremo del tubo de serie. | n/a |
| C3 | MWS | `aps-rs-1-butt-stock` | desconocido | «Rifle with AEG buffer tube» (APS 810); la MWS es GBBR y APS vende tubos «GBB thread» aparte (APS 1425). | n/a |
| C4 | NG | `aps-tele-shark-stock-cheek-support` | desconocido | Trae su propio tubo y no se sabe si rosca en la NG. Trae su propio tubo metálico (APS 168): sustituye al tubo de la réplica. | n/a |
| C5 | NG | `aps-m4-buffer-tube-gbb-thread` | desconocido | Hecho para receptores GBBR de APS y EMG (APS 1425); ninguna ficha dice que sirva a una AEG de Tokyo Marui. | n/a |

## Miras mecánicas
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| S1 | MWS | `aps-hawk-back-up-sight-set` | compatible | APS 1518: «MIL-STD 1913 Rail Mountable»; H4: raíl Picatinny en el R.A.S. | media |
| S2 | NG | `aps-phantom-back-up-sight-set` | desconocido | H1 no describe ningún raíl en el cuerpo ni en el guardamanos. | n/a |
| S3 | STD | `aps-lets-tactical-rear-sight` | compatible | Con la condición «sin asa de transporte» (H3); H3 dice 20 mm, no MIL-STD-1913. H3: el raíl superior solo queda libre quitando el asa de transporte. | baja |
| S4 | APS-KOMP | `aps-athena-back-up-sight` | desconocido | El estándar del RIS de la Kompetitor no está citado. La Kompetitor trae un guardamanos RIS con 4 raíles (tanda 1) y la mira es «MIL-STD-1913»; el estándar del RIS no está citado. | n/a |

## Ópticas, magnificadores y monturas
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| O1 | MWS | `holosun-hs515cm` | compatible | Montaje directo a Picatinny (Holosun) y H4 (raíl Picatinny). Las ópticas Holosun son de arma real, usadas aquí como accesorio de réplica. | media |
| O2 | STD | `holosun-hs515cm` | compatible | Con la condición «sin asa de transporte» (H3); H3 dice 20 mm, no MIL-STD-1913. H3: hay que quitar el asa de transporte para usar el raíl superior. | baja |
| O3 | MWS | `holosun-hs407c-x3` + `holosun-507c-pic-mount` | compatible_con_adaptador | Huella RMR; el adaptador de Holosun la lleva a Picatinny (ficha 507C-PIC-MOUNT lista la 407C). | media |
| O4 | MWS | `holosun-hs507comp` + `holosun-507c-pic-mount` | compatible_con_adaptador | Igual que O3 (la ficha cita la 507COMP). | media |
| O5 | MWS | `holosun-hs507k-x2` | desconocido | Huella «K»: ninguna ficha de Holosun da un adaptador a Picatinny. | n/a |
| O6 | MWS | `holosun-hm3x-micro` tras una óptica sobre `holosun-507c-pic-mount` | desconocido | Alturas centrales del magnificador publicadas (1,41 y 1,63 in), pero la altura del adaptador 507C no se publica: no hay alineación comprobable. | n/a |
| O7 | MWS | `holosun-509mnt-0-82-pic` + `holosun-hs407c-x3` | incompatible | La montura es para ópticas de huella 509 y AEMS-MACRO; la 407C es de huella RMR. Ambas fichas de Holosun. | alta |
| O8 | MWS | `tokyo-marui-mtd-dot-sight` | desconocido | El MTD no tiene interfaz asignada (la ficha dice «base de 20 mm», sin nombrar Picatinny). Tokyo Marui: base de 20 mm para el MTD y R.A.S. «Picatinny 20 mm» en la MWS. Dos cifras de 20 mm sin norma y la ficha remite a su tabla de compatibilidad. | n/a |

## Cargadores
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| M1 | STD | cargador de 82 BB de NG (ficha NG) | incompatible | H6: Standard y Next Gen no comparten cargador. | alta |
| M2 | MWS | `tokyo-marui-m4a1-mws-spare-magazine` | compatible | Ficha oficial «para la M4A1 MWS» (tanda 1). | alta |
| M3 | MWS | `aps-gbox-36-rds-green-gas-magazine` | desconocido | APS lo da para «APS GBox series M4»; no cita Tokyo Marui. | n/a |
| M4 | MWS | `aps-gbox-30-rds-co2-magazine` | desconocido | Cargador de CO2 de APS; ídem M3 y además otro gas. | n/a |
| M5 | MWS | `tokyo-marui-twin-drum-magazine` | incompatible | La ficha del tambor solo lista AEG Standard y High Cycle de la serie M4; la MWS es gas. | media |
| M6 | STD | `tokyo-marui-twin-drum-magazine` | desconocido | «Algunos modelos necesitan un adaptador aparte»; la ficha remite a una tabla no legible (`buscados_sin_resultado`). | n/a |
| M7 | APS-EBB | `aps-mid-cap-m4-u-mag-black` | compatible | APS 1891: «fits APS M4 and UAR». | media |

## Accesorios de raíl y correas
| Id | Réplica | Pieza | Veredicto | Motivo y evidencia | Conf. |
|---|---|---|---|---|---|
| R1 | MWS | `streamlight-tlr-1-hl` | compatible | Ficha de la linterna: llaves para Picatinny (tanda 1); H4: raíl Picatinny. | media |
| R2 | MWS | `streamlight-tlr-1-hl-x` | desconocido | Su ficha no cita Picatinny (tanda 1). | n/a |
| R3 | MWS | `aps-quick-detach-sling-swivel` | desconocido | H4 solo recomienda un cabestrillo QD de Tokyo Marui; no dice qué zócalo tiene la réplica. | n/a |
| R4 | MWS | `streamlight-protac-rail-mount-hl-x` | compatible | Montura fija a Picatinny o con la montura M-LOK incluida (ficha de Streamlight, tanda 1); H4: raíl Picatinny. | media |

## Notas de revisión
- **requiere_modificacion**: con la definición de docs/03 («limar, cortar, calzar») ninguna ficha leída documenta un caso así. Las acciones que sí constan (quitar el asa de transporte, cambiar la placa del tubo, ajustar el motor) se tratan como condiciones o como `desconocido`. El umbral de ≥ 4 casos de este veredicto queda **sin alcanzar con fuente**.
- La interfaz `montaje-guardamanos-m4-aeg` es una asignación de confianza baja solo para tres guardamanos (141, 156 y 1979). Los guardamanos flotantes no la llevan: ninguna ficha dice cómo se fijan.
- Los enlaces `requiere`/`ofrece` no llevan confianza propia en el modelo actual: la que aquí se indica por caso es la que B1 debería poder guardar por enlace.
- SureFire queda fuera de la semilla: su robots.txt veta a los bots de IA, así que se retiraron las dos linternas de SureFire de la tanda 1 (ver docs/fuentes/diligencia-b5-2026-12-21.md).
- Hallazgo 13: el alto del cuerpo del HS515CM queda en `desconocido`/null; el 1,63 in de la ficha solo aparece en el nombre «QD 1.63 Mount» (altura de la montura), sin ejes etiquetados, y no se usa para ningún caso de alineación.

## Qué falta para subir la confianza
1. Leer la tabla oficial de opciones de Tokyo Marui (PDF): convertiría muchos `desconocido` y `baja` en `compatible` o `incompatible` con fuente de primera mano.
2. Medidas con calibre de la réplica de Javi: diámetro del tubo de culata, paso de rosca de boca, ancho real del raíl.
3. Fuente primaria de las normas (MIL-STD-1913, M-LOK): hoy son Wikipedia, así que ninguna interfaz da confianza alta por sí sola.
