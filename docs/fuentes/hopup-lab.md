# Hopup-Lab: material importado con permiso escrito del autor

Fuente: <https://hopup-lab.app/> (Hopup-Lab, de Vojtěch Žáček). Es una web gratuita y no comercial de un particular (planificador de builds de airsoft). **No es una tienda**: no entra en el rastreo de `docs/04`. Importado el 21-12-2026.

## Permiso y condiciones
El autor respondió por escrito (Javi confirmó que la respuesta llegó desde el contacto público de la web; el mensaje queda guardado por Javi, no en el repo) y autoriza:

**Pendiente**: Javi debe archivar el correo original (con cabeceras y fecha) fuera del repo y anotar aquí solo su ubicación privada y su huella SHA-256; la fecha exacta del permiso debe ser anterior a toda publicación.

1. las **ilustraciones de piezas**;
2. los **datos de la biblioteca** (nombres, categorías, dimensiones y compatibilidades);
3. la **lista de modelos soportados**;

tanto en la web gratuita de Taller6mm como en su **configurador incrustable** en webs o marketplaces de terceros, incluida una tienda que lo integre en un servicio de pago propio, siempre que se cumplan estas condiciones. También acepta el redimensionado, el cambio de formato y el etiquetado de fidelidad, y dice que el material puede cogerse directamente de la app.

Condiciones que cumple Taller6mm (y que debe cumplir cualquier uso futuro):

| Condición | Cómo se cumple |
|---|---|
| Crédito visible a «Hopup-Lab · Vojtěch Žáček» con enlace a <https://hopup-lab.app/> | `docs/creditos.md`; todo registro lleva `atribucion` y el manifiesto `enlace_atribucion`. La interfaz debe mostrarlo donde se vea una ilustración suya |
| Etiquetado honesto como material **ilustrativo** (no medida verificada) | Todo va como T0 «ilustrativa»; las dimensiones llevan `fuente: 'hopup-lab'`, `verificado: false` y confianza baja |
| No alterar el aspecto de forma engañosa | Los SVG se guardan tal cual; no se retocan |
| Retirada inmediata si lo pide | `node scripts/importar-hopup-lab.mjs --retirar` y los pasos de `docs/creditos.md` |

Lo que dice la propia web («About & privacy»): las ilustraciones son «nuestros propios dibujos, hechos como referencia» y «tamaños y detalles son aproximados». Sin permiso escrito prohíbe extraer o redistribuir las ilustraciones y la biblioteca: **por eso nada de esto sale de este permiso**. Los nombres de producto son marcas de sus dueños: se usan solo para identificar productos, sin logos ni marcajes.

## Cómo sirve sus datos la app (solo lo que el navegador pide al abrirla)
- `robots.txt`: `User-agent: *` / `Allow: /` y `Sitemap: https://hopup-lab.app/sitemap.xml`. Sin `Content-Signal`.
- `sitemap.xml`: 27 URL (portada y una página por familia: `/ak/`, `/ar-15/`, `/glock/`, `/hi-capa/`...). Son páginas de la SPA; no contienen los datos.
- Portada (solo inspeccionada, no se guarda): HTML de una aplicación Vite + React, que carga `/assets/index-<hash>.js` (hoy `index-BjVnUqx_.js`, 467 KB) y pre-carga las miniaturas de las réplicas.
- El paquete JS (solo se leyó, no se descompiló ni se modificó) llama a **`/parts/catalog.json`** (`fetch(...,{cache:'no-cache'})`, `Access-Control-Allow-Origin: *`, con `ETag`). Es el catálogo completo y público: 1,26 MB, `version: 1`.
- Las ilustraciones son archivos estáticos **SVG** en `/parts/<ruta>--<acabado>.svg` y miniaturas WebP en `/parts/thumbs/...?v=<hash>` (el hash cambia cuando cambia la miniatura; sirve de versión).
- No hay API, ni login, ni protección que saltarse. Nada que descompilar: el contrato del catálogo es lo que la app descarga abiertamente.

### Estructura de `catalog.json`
`{ version: 1, units: "1 SVG user unit = 0.1 mm ...", parts: [...] }`, con 887 registros de tres tipos:

| `type` | Cantidad | Qué es |
|---|---:|---|
| `assembly` | 76 | Un modelo (réplica) completo: `family`, `components[]` con `slug`, `z` (capa), `offset_mm` [x, y] (esquina superior izquierda del componente dentro del dibujo), tamaño y `files` por acabado, y `shared` |
| `part` | 194 | Pieza suelta reutilizable entre modelos: `families[]` (etiqueta) y `used_in[]` (modelos en cuyo dibujo aparece) |
| `component` | 617 | Pieza de un modelo concreto (`assembly`, `offset_mm`, `used_in`) |

Campos comunes: `slug`, `category` (weapons + 15 categorías: accessories, barrels, foregrips, handguards, lights, magazines, mounts, muzzle, optics, pistol-grips, receivers, sights, small-parts, stocks, suppressors), `title`, `brand` (casi siempre `null`; solo 6 ópticas/luces con marca), `model`, `kind`, `view` (siempre `right`), `length_mm`, `height_mm`, `files` y `thumbs` por acabado (`black`, `olive`, `tan`, `coyote` y alguno raro), `default_finish`, `status` (todo `approved`) y `source`.

Hechos que importan:
- **Una sola vista** (derecha) y dibujo 2D: no hay modelo 3D.
- Las medidas en mm salen del escalado del propio dibujo, que el comentario de cada SVG describe como «trazado» sobre una foto de referencia (`...traced bbox... in parts/weapons/<x>/ref.jpg`). Son **aproximadas por diseño** y no vienen del fabricante.
- `source` apunta a fotos de producto de tiendas de terceros o a «foto aportada por el usuario». **No se copia ni se usa esa URL** (son fotos ajenas; el permiso del autor cubre sus dibujos, no esas fotos). En los datos solo queda `declara_foto_de_referencia: true/false`.
- `used_in` y `families` significan «aparece dibujada en este modelo» y «etiqueta de familia»: **no son una prueba de que encaje**.
- No hay posiciones de montaje con significado técnico: `offset_mm` coloca el dibujo dentro de la ilustración; no es un anclaje verificado.

## Qué se importó y dónde
- **Ilustraciones** (binarios): `assets-src/raw/hopup-lab/parts/...` (ignorada por git; no se sube a ningún remoto). Solo el SVG del acabado por defecto de cada registro; los demás acabados son recoloreados del mismo dibujo y quedan listados (`acabados_declarados`) sin descargar, para no cargar su servidor.
- **Manifiesto** versionado: `assets-src/manifiestos/hopup-lab.json` (nombre, SHA-256, tamaño, dimensiones del SVG, URL, fecha, versión de origen, licencia, atribución, T0, estado `interno`).
- **Staging de datos**: `catalogo/hopup-lab/` (`modelos.json`, `piezas.json`, `compatibilidades.json`, `categorias.json`, `informe-importacion.json`). Todos los registros llevan `source: 'hopup-lab'`, URL y fecha de origen, `confianza`, `is_demo: true`, `nivel_fidelidad: 'T0'` y `estado_publicacion: 'interno'`. Los ids van con prefijo `hopup-lab:` para no colisionar con nuestro catálogo.
- **Recuentos** (importación del 21-12-2026, `catalog.json` v1): 76 modelos, 811 piezas (194 `part` + 617 `component`), 15 categorías de pieza, 26 familias, 841 componentes dentro de modelos, 937 relaciones de «compatibilidad» (solo «aparece dibujada en» y etiqueta de familia) y **887 ilustraciones SVG (30,8 MB)**. Cero registros descartados por Zod, cero referencias huérfanas, cero slugs duplicados ni imágenes idénticas. Unas 900 peticiones en total, a ritmo de una cada 2,2 s.
- Colisiones: 12 slugs de Hopup-Lab (`hk416`, `m14`, `mp7`, `mp9`, `mpx`, `p226`, `pkm`, `rpk`, `scar-h`, `scar-l`, `svd`, `vector`) coinciden con ids de `catalogo/plataformas.json`. No hay colisión real porque los ids importados llevan el prefijo `hopup-lab:`; sirven de pista de emparejado.
- Emparejado con las 101 plataformas: 59 modelos por encima del umbral (propuesta), 12 candidatos a revisar (puntuación 0,5) y 5 sin equivalente; 40 plataformas distintas cubiertas.
- Recuentos exactos y regenerables: `catalogo/hopup-lab/informe-importacion.json` (se regenera con cada ejecución).

## Cómo se importó
`node scripts/importar-hopup-lab.mjs` (Node, sin dependencias nuevas; Zod de `packages/domain`): un hilo, 1 petición cada 2,2 s, User-Agent `Taller6mm-importer (+https://github.com/Javier-roman/taller6mm)`, espera creciente (5, 15 y 45 s) y parada inmediata ante 429 o 5xx repetidos. Caché local con SHA-256 por archivo: una segunda ejecución no hace ninguna petición (`--offline` lo garantiza). Una sola pasada: no se repite sin motivo.

## Emparejado con `catalogo/plataformas.json`
Cada modelo lleva `emparejado_plataforma` con la plataforma, una **puntuación** (1,0 = mismo modelo; 0,8 = variante cercana; 0,5 = solo la misma familia) y el motivo. Umbral de aceptación **0,75**: por debajo queda como `candidata_a_revisar` y no se acepta sola. Sin equivalente (APC9/SPC9, VP9...) queda `sin_candidato`.

## Mapeo propuesto al esquema (para B1; no se ha tocado `packages/db` ni el motor de compatibilidad)
| Hopup-Lab | Taller6mm | Notas |
|---|---|---|
| `assembly` | réplica/variante bajo una `plataforma` | Vía `emparejado_plataforma`; `family` ≈ familia de plataforma |
| `part` / `component` | pieza de catálogo (`categoria`) | `category` se mapea a nuestras categorías; la pieza de un modelo (`component`) es una variante de dibujo |
| `components[].offset_mm`, `z` | solo composición de la ilustración T0 | **No** son `mounts`/`slots`: no se deben cargar como anclajes técnicos |
| `used_in` | «candidata de uso» con confianza baja | Un veredicto de compatibilidad exige interfaz con fuente (ADR-0011); aquí no la hay |
| `length_mm`, `height_mm` | `dimension` con `fuente: 'hopup-lab'`, confianza baja | Nunca «verificada» ni «medido_comunidad» sin más |
| SVG | asset T0 `interno` | Pasa por la revisión de procedencia de Javi antes de `preview` o `publico` |

## Qué NO se importó
- Los acabados distintos del de por defecto (`olive`, `tan`, `coyote`...): se pueden recolorear, o bajar más adelante con permiso de Javi y otra pasada lenta.
- Las miniaturas WebP (derivadas de los SVG).
- Las fotos de referencia (`ref.jpg`) y las URL de tiendas de `source`: son de terceros.
- Ninguna compatibilidad técnica, ni anclajes, ni medidas verificadas: la fuente no los tiene.
- El código, el diseño y los textos de la web: el permiso cubre ilustraciones, datos de la biblioteca y lista de modelos.

## Riesgos y condiciones de publicación
- **Obra derivada**: el autor declara que sus dibujos están trazados sobre fotos de referencia de tiendas de terceros (comentario en cada SVG y campo `source`). Pueden ser obra derivada de esas fotos. Antes de pasar de `interno` a `preview` o `publico` hace falta la revisión de procedencia de Javi y la consulta de propiedad intelectual de docs/05 §5.
- **Repositorio público**: el permiso cubre usar el material en la web y el configurador, no redistribuir la biblioteca. Por eso el staging (`catalogo/hopup-lab/`, salvo el informe de recuentos) y el manifiesto NO se versionan: se regeneran con `node scripts/importar-hopup-lab.mjs --offline` desde la caché local. Una primera versión de esos archivos llegó a subirse a la rama remota (commit bb8ae02): hay que borrar esa rama o aclararlo con el autor.
- **license_status**: se anota `ceded` (cedido por un particular) en cada archivo del manifiesto; falta añadir `cedido_autor` a la tabla de docs/05 §5 y ampliar la definición de T0 («ilustración cedida») en docs/05 §2 y el ADR-0011.
- `is_demo: true` se mantiene por encargo (datos de staging que no deben llegar a producción sin revisión); las dimensiones se mapearán en B1 a `status: cited` con esta fuente.
- Marcas: revisar a ojo los SVG con `marca_origen` (Magpul, Aimpoint, EOTech, Trijicon, KAC, SureFire) antes de publicar.
- Copias de la app (JS y HTML) usadas solo para la inspección: borradas; el permiso no las cubre.

## Ampliación del permiso (21-12-2026)
Segunda confirmación escrita del autor, sin datos personales aquí (el correo íntegro, con cabeceras, se archiva fuera del repo; pendiente anotar su ubicación privada y su huella SHA-256). **Pendiente de que Javi confirme que llegó desde la dirección oficial publicada en la web del autor.**

Acepta, con efecto sobre el permiso inicial:
1. **Sin crédito ni aval:** se puede usar sin nombrar al autor ni a Hopup-Lab en ningún sitio. No se presenta como avalado por él. Se conserva un registro interno del origen (manifiesto y este documento).
2. **Derecho a modificar de forma sustancial** ilustraciones y datos (formas, proporciones, estilo, color, tamaño, formato), combinarlos con obra propia y quitar metadatos y marcas. Las adaptaciones se usan y licencian como obra propia, sin reclamar haber creado los dibujos originales.
3. **Alcance:** licencia mundial, perpetua y no exclusiva, con permiso de sublicenciar el uso a las tiendas que incrusten el configurador (incluido un servicio de pago de la tienda).
4. **Retirada:** solo aplicable a **usos nuevos**; no afecta a adaptaciones ya publicadas.
5. **Autoría:** confirma ser autor único y que, hasta donde sabe, los dibujos no reproducen obras de terceros. Matiz: el propio material declara fotos de referencia de tiendas en su campo `source`; la confirmación del autor no cubre derechos que no sean suyos.
6. Sin exclusividad: él conserva sus derechos.

### Qué sigue vigente (no lo cambia este permiso)
- Etiquetado honesto (ADR-0011): lo derivado sigue siendo **T0 «ilustrativa»**; una variación sustancial nunca se presenta como más fiel.
- Sin logos ni marcajes de marcas (seis SVG por revisar: Magpul, Aimpoint, EOTech, Trijicon, KAC, SureFire).
- Revisión de procedencia de Javi antes de `preview` o `publico`, y el repo público no versiona la biblioteca ni los dibujos originales.
- Las adaptaciones publicadas se guardan con su registro interno de origen (manifiesto privado); limpiar metadatos en lo público no autoriza a perder ese registro.
