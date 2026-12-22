# ADR-0016 — El Banco v1: vistas 2D y 3D según lo que haya, y plataformas M4 y AK

- **Estado**: Propuesta (21-12-2026). Concreta el arranque del [ADR-0009](0009-modos-2d-y-3d-del-banco.md) y amplía el alcance a dos plataformas. Pendiente del OK de Javi.
- **Fecha**: 2026-12-21
- **Decisores**: Javi (+ Claude Code)

## Contexto
- Javi (21-12-2026): el Banco v1 «lleva la 2D y la 3D para lo que esté disponible, e ir metiendo poco a poco más material». Y entran **M4 y AK**, no solo M4.
- El ADR-0009 ya fija los dos modos sin mezclarlos y que el 3D solo se ofrece si **todas** las piezas del build lo tienen. Pero su vista 2D se **renderiza desde el 3D por pieza y ángulo, con máscara y profundidad**, y esos renders no existen: hoy ninguna réplica M4 de la semilla tiene imagen y los cinco modelos web (AKM, AK-105, carabina AR, Glock, 1911) son de otras plataformas, sin sockets y ninguno `publico`.
- Los datos de compatibilidad casi no existen: faltan `slots`, `mounts`, `adapters` y `compat_overrides`. La semilla actual cubre 5 tipos de pieza y el criterio v1 de docs/03 pide 8.
- Fidelidad honesta (ADR-0011): sin medidas en mm sin fuente; el nivel T0–T3 siempre visible.

## Decisión
1. **Dos modos que se ofrecen por disponibilidad, nunca mezclados** (se mantiene el ADR-0009 §2):
   - **2D**: siempre disponible. En el v1 es una **vista esquemática propia en SVG** de la plataforma (silueta ilustrativa T0 generada por nuestro pipeline, con las ranuras como nodos «+», la pieza montada etiquetada y el resalte de posiciones válidas en el raíl). Va **sobre** la lista accesible, que es la fuente de verdad. Cuando existan renders por pieza y ángulo (ADR-0009 §4), la 2D con profundidad los usa pieza a pieza.
   - **3D**: se activa cuando **todas** las piezas del build tienen modelo 3D publicable o de `preview`. Si falta alguna, el interruptor sigue visible y desactivado, y dice cuáles faltan.
2. **Disponibilidad por pieza** en el catálogo (`vista2d`, `vista3d`, nivel T0–T3 y estado de publicación). El Banco nunca finge: una pieza sin 3D no se «aproxima» con un modelo ajeno.
3. **Se amplía poco a poco**: cada pieza que alcanza calidad de publicación mejora los modos sin cambiar el contrato. En la enseñanza privada a tiendas se pueden usar activos en estado `preview` con su atribución CC exacta; nunca se entregan a un socio activos sin licencia ni procedencia revisada.
4. **Plataformas del v1: M4/AR (AEG y GBBR/MWS) y AK (AEG).** La GBB de pistola queda «próximamente». Cada plataforma aparece en el Banco solo cuando tiene réplicas, ranuras y reglas con fuente suficientes (umbral en la tabla de abajo); si no, figura como «próximamente», no a medias.
5. **La posición en el raíl se guarda como índice de ranura** (`railSlotIndex`), no en mm. Solo se muestran mm si la interfaz tiene cota citada. (Enmienda a docs/03 §4.)
6. **Política de «no sé»**: `compatible` exige evidencia positiva en cada eslabón de la cadena; cualquier dato nulo da `desconocido` con el motivo concreto. Confianza = mínimo de las confianzas de los hechos usados. Una norma «pendiente de fuente primaria» nunca da confianza alta.

**Umbral mínimo de contenido por plataforma para entrar en el Banco v1**

| Concepto | Mínimo |
|---|---|
| Réplicas | las de la semilla de esa plataforma (M4: 8) |
| Tipos de pieza con datos de compatibilidad | ≥ 8 (el criterio v1 de docs/03) |
| Accesorios con ficha citada | ≥ 45 por plataforma (≥ 3 por tipo) |
| Adaptadores/monturas con fuente | ≥ 6 |
| Casos por veredicto (`compatible`, `con_adaptador`, `requiere_modificacion`, `incompatible`, `desconocido`) | ≥ 4 cada uno, con fuente |
| Builds de oro | 30 documentales en total (cada veredicto trazado a una ficha o norma citada) |

## Alternativas consideradas
| Opción | Pros | Contras | Por qué no |
|---|---|---|---|
| Esperar a renders por pieza para tener 2D | Más vistoso | No existen: exigen pipeline y sockets; retrasa el MVP meses | Se arranca con 2D esquemática y se enriquece |
| Solo 2D en v1, 3D más tarde | Más simple | Javi quiere el 3D desde ya donde haya | Decisión de Javi |
| Solo M4 en v1 | Menos contenido que reunir | Javi quiere M4 y AK | Decisión de Javi; el contenido es el riesgo principal, se vigila |
| Mezclar 2D y 3D en una escena | Cada pieza usa lo que tiene | Se nota el collage (Javi, 19-11-2026) | Ya descartado en ADR-0009 |

## Consecuencias
- Positivas: hay Banco usable y honesto pronto; el 3D no se abandona; lo que se añade después mejora lo existente sin rehacerlo.
- Negativas: la 2D esquemática es menos vistosa que renders con profundidad; se duplica el trabajo de contenido (M4 y AK), que es el mayor riesgo de plazo.
- Riesgos: muchos `desconocido` por normas con fuente débil (todas Wikipedia hoy) y piezas sin cotas; mitigación: elegir las piezas por completitud de datos y mostrar con claridad qué falta.
- Trabajo: migración `core` aditiva con `slots`, `mounts`, `adapters`, `compat_overrides`; tanda 2 de contenido para M4 y tanda para AK; silueta esquemática de ambas plataformas.

## Validación
- Criterios v1 de docs/03 medidos como en `docs/informes/plan-mvp-banco.md`.
- `arquitecto-ux` sin bloqueantes en cada rebanada visual.
- Ningún `compatible` sale con un dato nulo (propiedad con `fast-check`).

## Disparadores de revisión
- Si el contenido de AK no alcanza el umbral a tiempo: el Banco sale con M4 y AK como «próximamente» (decisión de Javi).
- Cuando haya renders por pieza y ángulo: la 2D con profundidad sustituye pieza a pieza a la esquemática.
