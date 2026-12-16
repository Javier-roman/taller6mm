# Runbook · Editar y restaurar registros en la Trastienda (T3a)

> Para quien administra el catálogo. Alcance de T3a: **interfaces** y **cotas** (de interfaces y plataformas). Plataformas, piezas y réplicas llegan en T3b y T4.

## Editar
- Entra en `/trastienda/interfaces` (o `/trastienda/cotas`), abre la ficha y pulsa **Editar**. El identificador (slug) no se puede cambiar.
- Una interfaz «verificada» necesita URL `https`, fecha de comprobación (no futura) y confianza. Sin fuente, déjala en «pendiente». La URL solo se guarda: nunca se abre ni se descarga.
- Una cota con valor necesita al menos una fuente `https`, confianza y fecha de comprobación. Para dejarla sin dato usa **Marcar sin dato** (pide el motivo y vacía valor, fuente, confianza y fecha). El formulario de edición no admite el estado «pendiente».
- Los valores van en mm (decimales con coma o punto, hasta 3 decimales).
- Los registros `is_demo` se pueden editar y siguen marcados. **Cuidado:** `pnpm web:node:preparar` sustituye todas las filas `is_demo`, así que las ediciones de datos de ejemplo se pierden al volver a sembrar.

## Conflictos de edición
Si otra persona guardó antes, verás «Otra persona ha cambiado este registro»: tu texto sigue en pantalla, nada se pisa. Usa «Recargar con los datos actuales» y repite el cambio.

## Dar de baja y restaurar
- **Dar de baja** (pantalla de confirmación propia) marca `deleted_at`; no se borra nada. Se bloquea mientras la interfaz tenga usos (plataformas, piezas, familias o cargador de plataforma): quita antes el uso.
- Una interfaz de baja desaparece de la web pública y del índice de búsqueda; en la Trastienda sale con la etiqueta «De baja» y el filtro `baja=si`.
- **Restaurar** (desde su ficha) la devuelve a la web y al índice. Ambas acciones quedan auditadas.

## Auditoría
Cada cambio escribe una fila de `audit_log` (entidad `interfaz` o `cota`, acción `crear|editar|baja|restaurar|pendiente`, antes y después, actor, hash de IP y petición) en el mismo lote que el cambio. Se ve en el historial de la ficha. Si la auditoría falla, el cambio no se guarda.

## Búsqueda (reindexado)
- Solo las **interfaces** están en el índice FTS5 (`busqueda`); las cotas no.
- Cada cambio de interfaz deja en `core` una marca en `reindex_pending(kind, entity_id, requested_at)` dentro de su transacción y reindexa justo después, borrando la marca. Si el reindexado falla (otra base), la marca se queda y la ficha avisa «índice pendiente»; se reintenta en el siguiente cambio de esa interfaz.
- Consultar las pendientes: `SELECT * FROM reindex_pending;` sobre `core.sqlite`. El reindexado total (T5) llegará con el visor de auditoría.

## Límites
30 envíos por minuto y cuenta (429 con `Retry-After`; si el limitador falla, se rechaza). Cuerpo máximo de 32 KB.
