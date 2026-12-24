# El entorno del Banco (B8)

La interfaz del configurador: una mesa de taller vista en primera persona, en penumbra, donde la réplica, las piezas y los textos son el mismo sitio. Se usa en `/demo/banco` (datos de ejemplo, solo local y preview) y en `/embed/banco` (catálogo real) ([embebido.md](embebido.md)). Código en `apps/web/src/components/banco/entorno/`; la escena se hornea con `apps/pipeline/blender/banco_entorno/`.

## La idea
- **Sin cajas.** No hay paneles, tarjetas ni bordes. El texto va impreso en el tapete; donde hace falta contraste se oscurece el tapete con una sombra sin borde. La interfaz comparte luz y perspectiva con la escena.
- **La réplica manda.** Está tumbada en el centro a la escala de las piezas. Cada ranura es un rótulo con una línea guía hasta su sitio.
- **Las piezas son objetos.** Al abrir una ranura, las candidatas aparecen en la parte baja del tapete a la misma escala que la réplica. La que encaja vuela hasta su ranura. La que no encaja, la que necesita adaptador y la que no sabemos se quedan **en prueba**, apartadas a un palmo, con el veredicto al lado. La que ya está puesta deja su hueco.
- **La luz es la atención.** Hay dos horneados, «penumbra» y «plena». El segundo va encima con una máscara redonda (el haz del flexo) que se mueve a la ranura o la pieza que se mira. «Más luz» abre la máscara entera.
- **Sin paso previo si no hay nada que elegir.** Con una sola réplica ilustrada en el catálogo, ya está sobre el tapete; la caja solo sale cuando hay que elegir entre varias. Ese montaje vacío no se comunica a la tienda (podría pisar el que tenga guardado) hasta que el usuario cambia algo.
- **Modo foco.** Con una ranura abierta, las demás se quedan en un anillo sobre la réplica, con su nombre y su nivel apartados y unidos por una línea; un «+» marca las vacías. Se cierra con «Cerrar», con `Esc` o pulsando el tapete.

## Honestidad
- El veredicto sale siempre del motor (`evaluate`), con motivo, fuente, confianza y fecha. Aquí no se decide nada. **Con 0 piezas no hay veredicto** (el motor 1.1.0 devuelve `sin_piezas`).
- El nivel (T0…T3) acompaña al nombre de cada pieza y de la réplica. Toda la escena de hoy es **T0**: modelado propio y genérico, sin marca, sin cotas y sin copiar un producto.
- Una pieza sin ilustración es una **caja de cartón cerrada** con «Sin ilustrar todavía»; nunca la forma de otra pieza. No lleva nivel: no hay imagen que calificar. Una réplica sin lámina se enseña como lista.
- **Réplica real sin lámina** (la SOPMOD M4): bajo sus ranuras se ve la **plantilla** de la familia AR, un esquema de líneas impreso en el tapete, con el aviso «Esquema de una AR genérica (T0), no de esta réplica». Es la vista `esquematica` del contrato, no un render: no puede pasar por su dibujo. Las piezas reales salen como cajas cerradas. Al montar una, su zona del esquema se entinta en latón.
- `is_demo` no significa inventado: la semilla real también lo lleva mientras no se publica. El aviso de datos ficticios y «nadie lo ha comprobado» solo salen con el catálogo de ejemplo; con la semilla real se enseña su fuente y se avisa de que el catálogo está en pruebas.
- Las láminas de hoy son genéricas y de ejemplo: solo se usan con fichas `is_demo` cuya `view2d` es `render`. Un producto real con el mismo `slug` sale como «Sin ilustrar todavía».
- Con datos reales, cada veredicto (también en la lista) nombra su fuente: tipo, dominio, confianza y fecha.
- «Montar con el adaptador» va destacado; «Montar sin confirmar», no: no se empuja a lo que no está comprobado.
- Los datos de ejemplo se avisan bajo el título y en la línea de fuente de cada veredicto.

## Piezas del código
| Archivo | Qué hace |
|---|---|
| `Entorno.astro` | HTML del servidor: el fondo es el primer contenido visible |
| `entorno.ts` | Interfaz: ranuras, bandeja, veredicto, acciones, lista, mensajes y foco |
| `escena.ts` | Capas 2D (entrar, salir, volar, realzar) y el foco de luz |
| `geometria.ts` | Sitios de los rótulos, reparto de la bandeja, sitio «en prueba» y líneas guía (puro, con tests) |
| `candidatas.ts` | Qué piezas se ofrecen y qué diría el motor si se montaran (puro, con tests) |
| `vista3d.ts` | Vista 3D (chunk perezoso) |
| `tema.ts` | Acento de la tienda ajustado hasta que se lee sobre el tapete (≥ 4,5:1) |
| `laminas/` | Láminas WebP, `capas.json` (posiciones) y `banco3d.bin`, generados por el pipeline |

Es TypeScript sin framework: el embebido se descarga dentro de la web de otro y cada KB cuenta. Todo texto entra con `textContent`. Los contratos usan `zod/mini` (mismas reglas, sin la API encadenada): el Banco sin 3D pasa de 55 a 38 KB gz, con un tope de 45. **No importes `zod` a secas** en `packages/compat` ni `packages/banco`: volvería a entrar entero.

Montar una pieza (quitar la anterior, poner el adaptador y poner la nueva) es **un solo paso de deshacer**: `store.transact()` de `@taller6mm/banco` aplica varias acciones, todas o ninguna.

## 2D y 3D
Son dos vistas del mismo sitio y nunca se mezclan ([ADR-0009](../adr/0009-modos-2d-y-3d-del-banco.md)): al pasar a 3D se oculta la escena 2D entera. La cámara de partida es la misma, así que el cambio se lee como «ahora puedo cogerla». El 3D gira con el ratón, con las flechas y con + y −, y solo dibuja cuando algo se mueve.

El modelo 3D va en un GLB cuantizado (`KHR_mesh_quantization`) comprimido con gzip que se abre con `DecompressionStream`: la CSP del embebido no admite WASM, y por eso no se usa Meshopt.

## Accesibilidad
- Las ranuras y las piezas son listas de botones reales; la escena es decorativa (`aria-hidden`). El orden de tabulación es de culata a boca y luego la bandeja.
- `Esc` cierra la prueba y después la ranura. Al repintar, el foco vuelve al mismo control.
- «Ver como lista» enseña lo mismo en texto y permite montar y quitar sin la escena. Es automático por debajo de 896 px de ancho (iframe estrecho o zoom alto), porque ahí los rótulos no caben.
- Con movimiento reducido nada vuela ni gira: los cambios son instantáneos o fundidos cortos.

## Volver a hornear
```
cd apps/pipeline/blender/banco_entorno
blender --background --factory-startup --python escena.py -- --modo capas --luz penumbra --salida <carpeta> --ancho 2160 --muestras 256
blender … --modo capas --luz plena …      # misma carpeta
blender … --modo plantilla …              # plantilla-trazo.webp y plantilla-fondo.webp
blender … --modo glb …                    # banco3d.bin
blender … --modo fondo --luz penumbra …   # el fondo ancho va al final: `capas` lo sobrescribe
blender … --modo fondo --luz plena …
blender … --modo fondo --atrezo 0 --luz penumbra …   # y plena: el banco vacío de la vista 3D
```
`--solo pieza-a,pieza-b` rehace solo esas. `--gpu 1` usa OptiX. Copia los `.webp` (con `fondo3d-*`), `capas.json` y `banco3d.bin` a `laminas/` y ejecuta `node apps/web/scripts/banco/manifiesto-laminas.mjs`: apunta la huella, la licencia y el origen de cada binario en `assets-src/banco-entorno/manifiesto.json` (un test comprueba que está al día).

Para añadir una pieza: su forma en `piezas.py` (montada y suelta) con el mismo `slug` del catálogo, hornear con `--solo` y copiar.

## Ver y capturar
- `pnpm dev` y `/demo/banco?estado=` con `ranura`, `no-encaja`, `no-se`, `adaptador`, `lista`, `vacio`, `cargando` o `error`.
- `node scripts/banco/tienda-demo.mjs` (desde `apps/web`): tienda ficticia en `http://localhost:4400` con el Banco incrustado.
- `node scripts/banco/capturas.mjs <carpeta> [estados] [--reducido]`. `real` captura los estados de la SOPMOD M4 con la semilla real y `/demo/socio`.
- `node scripts/banco/contraste.mjs [estados]`: contraste de cada texto medido sobre la imagen, también en 3D (axe no sabe medir sobre fotos). Sale con error si algo baja de 4,5:1.

## Prototipo local sobre las réplicas 3D
Decisión de Javi (23-12-2026): el esquema genérico no vale como base. Se parte de la réplica 3D ya hecha y se le cambian o añaden piezas. El código está en `apps/web/prototipos/banco-3d` y **no forma parte de la web**: sus modelos no tienen revisión de fidelidad ni de licencias.

- Montar: `node apps/web/prototipos/banco-3d/montar.mjs <carpeta de modelos> [salida.html]`. Salen un HTML ligero que se abre con doble clic y, a su lado, la carpeta `banco-3d.modelos` con un archivo por pieza, que se lee solo cuando hace falta (hay que moverlos juntos). El script se niega a escribir en una ruta que git no ignore.
- Capturas: `node apps/web/prototipos/banco-3d/capturas.mjs <banco-3d.html> <carpeta ignorada> [01,02…]`. Tampoco se publican.
- Las piezas nuevas entran solas si el `catalogo.json` de su fábrica declara un tipo que esté en `TIPOS` (`catalogo.ts`); el script enumera las que se quedan fuera. Las linternas y láseres de pistola van en una lista aparte (`DE_PISTOLA`).
- La AK es la modular: cuerpo fijo y guardamanos, culata, pistolete, cargador y bocacha en sus anclajes.
- En los rifles, los nombres van por zonas (culata, cuerpo, miras, guardamanos y boca): la vista general enseña las zonas y cuántos cambios llevan; al entrar en una, sus partes. Escape vuelve atrás.
- El guardamanos manda en lo que se le cuelga: al cambiarlo se recolocan la mira delantera, la empuñadura, el bípode y los lados, con adaptador o sin él. Si el nuevo no tiene dónde sujetarlos, se quitan y se avisa; todo es un solo paso de deshacer.
- Los veredictos salen del motor con datos de ejemplo. Donde la réplica no trae sujeción conocida (óptica de AK y pistolas, boca de pistola, y todo guardamanos, pistolete, palanca, cuerpo o módulo de AK que no sea el de serie) sale «No sé si encaja», y la base que se dibuja es solo visual.
- El aviso de que dos piezas se cruzan compara las cajas de sus mallas en este modelo. No es un dato de compatibilidad.

## Límites conocidos
- **Con datos reales se montan cuatro réplicas**: la SOPMOD M4 ([banco-m4-sopmod.md](../catalogo/banco-m4-sopmod.md)), la AK Storm y la Hi-Capa 4.3 D.O.R ([banco-ak-hicapa.md](../catalogo/banco-ak-hicapa.md)) y la Glock 17 Gen4 ([banco-glock.md](../catalogo/banco-glock.md)). Las tres últimas no tienen esquema de su familia y se montan desde la lista.
- **Ranuras de las piezas**: la interfaz solo llega a ellas a través de un adaptador. El interruptor de la LED Pro Light y el visor sobre la montura alta de la Hi-Capa están en el catálogo, pero aún no se pueden poner.
- El resto de réplicas se pueden sacar, pero el Banco dice que no tiene los datos de sus ranuras.
- **Una pieza por ranura.** Los raíles de la SOPMOD admiten varias, pero la interfaz cambia una por otra. El motor sí evalúa dos: hoy da «no sé», porque ninguna ficha dice cuánto ocupan.
- Solo la carabina de ejemplo tiene lámina. Cada réplica nueva necesita su horneado y sus anclas, y los rótulos (`ROTULOS`) están colocados a mano para esa silueta.
- Los binarios viven en git porque son propios, pesan poco y así la escena y el código cambian juntos. Cuando haya más de una réplica deben ir a R2 como el resto de assets.
- Sin revisar en móvil (aparcado): por debajo de 896 px se ve la réplica arriba y la lista debajo.
