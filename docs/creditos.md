# Créditos y atribuciones

Material de terceros usado en Taller6mm con permiso. Cada entrada dice qué se usa, bajo qué condiciones y cómo se retira.

## Hopup-Lab · Vojtěch Žáček
> **Actualización 21-12-2026:** el autor renunció por escrito al crédito y autorizó modificar el material de forma sustancial (licencia mundial, perpetua y no exclusiva, sublicenciable; retirada solo para usos nuevos). **Ya no se exige mostrar su nombre en la interfaz**; el registro de origen se conserva internamente. Detalle en [`fuentes/hopup-lab.md`](fuentes/hopup-lab.md). Javi confirmó que el correo llegó desde la dirección oficial del autor. El texto de crédito de abajo queda como histórico y ya no es obligatorio.
- **Enlace**: <https://hopup-lab.app/>
- **Texto de crédito (exacto)**: «Ilustraciones y datos de la biblioteca: Hopup-Lab · Vojtěch Žáček» con enlace a la web. Debe verse en la interfaz allí donde se muestre una ilustración suya y en el configurador incrustable.
- **Qué se usa**: ilustraciones de piezas y modelos (SVG), datos de la biblioteca (nombres, categorías, dimensiones, compatibilidades) y la lista de modelos soportados.
- **Licencia**: permiso escrito del autor; alcance, condiciones y límites en [`fuentes/hopup-lab.md`](fuentes/hopup-lab.md). Cubre la web gratuita y el configurador incrustable, también dentro del servicio de pago de una tienda, siempre que se cumplan las condiciones.
- **Etiquetado**: material **ilustrativo** (T0). Los tamaños y detalles son aproximados según el propio autor: nunca se presentan como medida verificada.
- **Marcas**: los nombres de producto son de sus dueños y solo identifican productos; sin logos ni marcajes.

### Procedimiento de retirada (inmediata, si el autor lo solicita)
1. `node scripts/importar-hopup-lab.mjs --retirar` borra `assets-src/raw/hopup-lab/` (SVG y caché), `assets-src/manifiestos/hopup-lab.json` y `catalogo/hopup-lab/`.
2. Si algún día se cargó en bases de datos: borrar las filas con `source = 'hopup-lab'` (los ids empiezan por `hopup-lab:`) en local, `preview` y `production`, y los objetos de R2 listados en el manifiesto (o con el prefijo `hopup-lab/`), con permiso expreso de Javi para lo remoto.
3. Quitar de la interfaz el crédito y cualquier referencia a sus ilustraciones; invalidar cachés de la CDN.
4. Quitar las referencias en `docs/` (esta entrada, `docs/fuentes/hopup-lab.md`) y anotar la retirada con su fecha en el `CHANGELOG`.
5. Borrar la rama y el PR remotos que contuvieran el material (el historial de git conserva lo ya publicado: pedir a Javi borrar la rama) y las copias locales del índice de caché.
6. Registrar la retirada con su fecha aquí o en el `CHANGELOG`, sin depender de borrar este archivo.
7. Avisar por escrito al autor cuando esté hecho.
