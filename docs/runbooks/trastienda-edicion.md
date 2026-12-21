# Runbook · Editar y restaurar registros en la Trastienda (T3a)

> Para quien administra el catálogo. Alcance de T3a: **interfaces** y **cotas** (de interfaces y plataformas). Plataformas, piezas y réplicas llegan en T3b y T4.

## Crear
- **Nueva interfaz**: escribe el nombre; el identificador (slug) lo genera el sistema (puedes fijarlo a mano en «Datos técnicos»). El tipo sale de una lista con los ya usados (no se duplican por mayúsculas).
- **Nueva cota**: elige el sujeto (interfaz o plataforma) y la medida de las listas, con nombres en español. Si la medida no existe, escribe su nombre en «Medida nueva» y el sistema genera la clave. Por defecto nace en «Pendiente»; nunca «Verificada».
- Cada sección dice si es de lectura o editable: réplicas, piezas y relaciones son de solo lectura hasta T3b/T4, y las cotas de réplica o pieza tampoco se editan (el servidor lo rechaza igual que la pantalla).

## Editar
- Abre la ficha y pulsa **Editar**. El identificador no se puede cambiar. Tras guardar, vuelves a la ficha (o a la lista de la que venías, con sus filtros: parámetro `desde`, que solo admite la consulta de una lista interna) y el aviso enseña qué cambió (antes → después, solo lo modificado).
- Una interfaz «verificada» necesita URL `https`, fecha de comprobación y confianza. Una cota con valor necesita fuente `https`, confianza y fecha. Para dejarla sin dato usa **Marcar sin dato** (muestra lo que se vaciará y pide el motivo).
- **Fecha de comprobación**: en cotas nuevas se rellena con hoy (editable, nunca futura). Regla de honestidad: la fecha es la de la última vez que se miró la fuente, así que no puede ser futura ni anterior a la ya guardada cuando cambias valor, rango o fuentes. Si cambias el dato y no tocas una fecha antigua, el sistema pone hoy; si la fecha guardada ya es hoy, se acepta, de modo que se puede corregir una cota varias veces el mismo día. El error cae sobre el campo de la fecha.
- Los errores de validación responden 422 y señalan su campo; el 409 es solo para conflictos de versión.
- Los valores van en mm (coma o punto, hasta 3 decimales). Los registros con «Dato de ejemplo» se pueden editar y siguen marcados; `pnpm web:node:preparar` los vuelve a sembrar y las ediciones se pierden.

## Conflictos de edición
Si otra persona guardó antes, verás «Otra persona ha cambiado este registro» con una tabla de diferencias. Lo que la otra persona cambió y tú no tocaste se conserva; lo tuyo sigue en el formulario, ya sobre la versión actual. Pulsa **Guardar mi cambio sobre la versión actual**; no se pierde nada.

## Dar de baja y restaurar
- **Dar de baja** marca `deleted_at` con un clic, sin pantalla de confirmación; el aviso ofrece **Deshacer** (restaurar). No se borra nada. Si la interfaz está en uso, el botón sale desactivado con el motivo y un enlace a sus relaciones.
- Una interfaz dada de baja desaparece de la web pública y del índice; en la Trastienda sale como «Dada de baja» (filtro `baja=si`). **Restaurar** la devuelve. Ambas acciones quedan auditadas.

## Auditoría
Cada cambio escribe una fila de `audit_log` (entidad `interfaz` o `cota`, acción `crear|editar|baja|restaurar|pendiente`, antes y después, actor, hash de IP y petición) en el mismo lote que el cambio. Se ve en el historial de la ficha. Si la auditoría falla, el cambio no se guarda.

## Búsqueda (reindexado)
- Solo las **interfaces** están en el índice FTS5 (`busqueda`); las cotas no.
- Cada cambio de interfaz deja en `core` una marca en `reindex_pending(kind, entity_id, requested_at)` dentro de su transacción y reindexa justo después, borrando la marca. Si el reindexado falla (otra base), la marca se queda y la ficha avisa «índice pendiente»; se reintenta en el siguiente cambio de esa interfaz.
- Consultar las pendientes: `SELECT * FROM reindex_pending;` sobre `core.sqlite`. El reindexado total (T5) llegará con el visor de auditoría.

## Límites
30 envíos por minuto y cuenta (429 con `Retry-After`; si el limitador falla, se rechaza). Cuerpo máximo de 32 KB.

## Límites de seguridad conocidos (revisión de T3a)
- La escritura depende de los controles de la red privada y de correo + contraseña (ADR-0014): no hay segundo factor. Antes de exponer la Trastienda fuera de la red privada hace falta passkey o TOTP para el personal.
- El freno de escrituras es por proceso: vale en el servidor Node (un solo proceso). En Cloudflare haría falta un limitador compartido (Durable Object o binding de límite); la Trastienda no existe allí.
- Los e2e crean un disparador de pruebas (`e2e_fallo_auditoria`) en la base local que usan los e2e (`.datos/web` por defecto; solo salta con un texto de prueba concreto, pero es una base de desarrollo). No ejecutes `pnpm e2e` con `DATA_DIR` apuntando a datos reales, y la imagen del contenedor nunca ejecuta la orden `e2e`.
- T3b: al permitir crear relaciones, no debe aceptar interfaces dadas de baja (guarda dentro del mismo lote).

## Plataformas y piezas (T3b)
- **Qué se edita.** Plataformas: nombre, familia, mecanismos y variantes (uno por línea), pozo de cargador, fuente (estado, URL, fecha, confianza) y notas. Piezas (`parts`): nombre, nombre visible, tipo, marca, familia de pieza y notas. El identificador publicado no se renombra. Nivel de fidelidad, generador, parámetros y `pose_of` no se editan aquí; una pieza nueva nace en T0 y sin marca de ejemplo. Las cotas se editan desde su ficha (T3a); marcas e interfaces son relaciones (T3c).
- **Baja bloqueada.** Una plataforma con réplicas o relaciones vivas, o una pieza con relaciones, poses o modelos, no se da de baja: el botón sale desactivado con el motivo y enlaces a la lista filtrada que hay que vaciar. Si alguien fuerza el envío, el servidor responde 422 (nunca 409, que es solo conflicto de versión) con el mismo enlace.
- **Restaurar.** Vuelve a comprobar que la familia, el pozo, la marca y la familia de pieza siguen vivos; si no, 422 en su campo. Una interfaz de baja sigue contando como «en uso» mientras una plataforma (aunque esté de baja) la tenga como pozo, para que restaurar nunca resucite un enlace muerto.
- **Búsqueda.** Plataforma y pieza se reindexan en la transacción con marca `reindex_pending` reintentable; las poses nunca se indexan y lo dado de baja sale del índice.
- **Límite conocido.** Renombrar una plataforma no reindexa los alias de sus réplicas (T4). Filtro `baja` de las listas: antes se ignoraba, ahora funciona (`baja=si|no`).
