# Versiones web de las réplicas ilustrativas (MVP del visor 3D de las fichas)

> Estado a 08-12-2026. Manifiesto: `catalogo/replicas-web-assets.json` (contrato Zod en `packages/domain/src/replica-web-assets.ts`, con su test). Código: `apps/pipeline/blender/replicas_web.py` (Blender) y `apps/pipeline/web/optimizar_replicas.mjs` (gltf-transform). Binarios en `assets-src/web/replicas/<slug>/`, ignorada por git; **no se ha subido nada a R2 ni a ningún servicio**. Esto no es asesoramiento jurídico (docs/09).

Decisión de Javi (08-12-2026): «los 3D que tenemos, aunque sean justos, los ponemos; ya sabemos que hay que mejorar». Son las cinco réplicas ilustrativas de `docs/catalogo/replicas-ilustrativas.md` (tanda 5, rama `worktree-agent-ac4e4dcd983f98d5a`, commit `e31db71`), preparadas para la web sin tocar su forma.

## Tabla por réplica

| Réplica (slug) | LOD0 escritorio | LOD1 móvil | IoU web frente a la malla de origen (LOD0 / LOD1) | Licencia | Atribución | ¿Publicable? | Nota 1-10 |
|---|---|---|---|---|---|---|---|
| `akm-lamoot` | 736 KB · 31.790 tri · atlas 2048 | 371 KB · 15.895 tri | 0,9987 / 0,9987 | CC0 1.0 (Lamoot, OpenGameArt) | No obligatoria; se da igualmente | **No** | **7** |
| `ak105-lamoot` | 792 KB · 39.446 tri · atlas 2048 | 416 KB · 19.723 tri | 0,9985 / 0,9985 | CC0 1.0 (Lamoot, OpenGameArt) | No obligatoria; se da igualmente | **No** | **5,5** |
| `mk18-mrm0lten` | 1.197 KB · 56.000 tri · atlas 2048 | 579 KB · 27.999 tri | 0,9997 / 0,9995 | CC BY 4.0 (MrM0lten, Sketchfab) | **Obligatoria** | **No** | **5,5** |
| `glock-locarem` | 464 KB · 28.416 tri · atlas 1024 | 207 KB · 14.207 tri | 0,9995 / 0,9995 | CC0 1.0 (locarem, OpenGameArt) | No obligatoria; se da igualmente | **No** | **6** |
| `pistola-1911-solid3ddd` | 426 KB · 16.326 tri · atlas 1024 | 181 KB · 8.162 tri | 0,9998 / 0,9987 | CC BY 4.0 (solid3DDD, Sketchfab) | **Obligatoria** | **No** | **6,5** |

- **Presupuestos (docs/05 §4)**: todas por debajo de 1,5 MB y 60.000 triángulos en LOD0 y de 600 KB en LOD1 (la más justa, el Mk18: 1.197 KB y 579 KB). Ninguna se acerca al tope de 2 MB del encargo.
- **IoU de silueta**: el del archivo final (posiciones cuantizadas por Meshopt) reimportado en Blender contra la malla original de la tanda 5, en tres vistas ortográficas (lado, planta y frente) a 2048 px. Todas ≥ 0,998 (umbral pedido: 0,99).
- **Vistas 2D** (lateral = lado izquierdo, boca a la izquierda; tres cuartos; frontal desde la boca): WebP con fondo transparente, 1200 x 800, entre 12 y 35 KB (tope 150 KB). Render de Cycles con la luz y los materiales del registro, sin espejar nunca la réplica.
- **Validación**: gltf-validator 2.0.0-dev.3.10 sin errores en los diez GLB; LOD0 sin avisos; LOD1 con avisos `MESH_PRIMITIVE_GENERATED_TANGENT_SPACE` (2-4), porque se exporta sin tangentes para caber en 600 KB: three.js las deriva en el sombreador. GLTFLoader de three.js 0.186.1 (con MeshoptDecoder) carga los diez en Node y engancha color, ORM y normales a cada material; Blender 5.2.3 los importa sin errores.

Los hashes SHA-256 y pesos exactos de cada GLB y cada WebP están en el manifiesto.

## Procedencia y por qué ninguna es publicable todavía

| Réplica | Origen | Qué se modificó (resumen; texto completo en `derivada`) |
|---|---|---|
| AKM | «High-poly AK-47», Lamoot, CC0, OpenGameArt | Retexturizada, ajustada por tramos lisos a una silueta, culata girada, freno oblicuo propio |
| AK-105 | El mismo AK-47 de Lamoot | Sin culata de madera; culata telescópica, tubo, freno de dos cámaras y raíl de tapa propios; cargador enderezado |
| Mk18 | «M4A1 Carbine», MrM0lten, CC BY 4.0, Sketchfab (archivo de la copia de Objaverse) | Sin asa, guardamanos ni alza A; RIS, culata CTR y cargador propios; acabado arena; simplificada |
| Glock | «High Poly Glock-18 (No-Textures)», locarem, CC0, OpenGameArt | Internos borrados; estrías, raíl, base del cargador y lomo propios; punteado horneado |
| 1911 | «Colt Pistol M1911A1 Game Asset», solid3DDD, CC BY 4.0, Sketchfab (copia de Objaverse) | Estrías traseras talladas; cachas de nogal cuadriculado horneado |

`license_status` es `cc0` o `cc-by` (licencias que permiten publicar, CC BY con atribución), comprobadas en vivo el 25-11-2026 en la ficha de OpenGameArt o en la API de Sketchfab. Aun así **las cinco quedan `publishable: false`**, porque docs/05 §5 y el registro exigen una revisión humana de procedencia (una etiqueta CC no prueba que quien subió el modelo tuviera los derechos). Además:

- **Glock**: procedencia menos clara que las demás (no consta que locarem sea el autor original ni se revisó si se calcó de un juego); es una G18 selectora de una marca registrada (solo se usa la forma).
- **Mk18 y 1911**: el archivo se tomó de la copia de Objaverse en Hugging Face, no de Sketchfab; hay que confirmar que es la misma versión que la ficha.
- **1911**: el título del modelo de origen nombra una marca (Colt); la ficha no usa ese nombre como nombre del producto (se llama «1911»). **TODO de atribución, pendiente de que Javi lo confirme en Sketchfab:** el GLB de origen trae como autor «Danut_Stanciu (sketchfab.com/solidmodelsproject)» y el manifiesto dice «solid3DDD». No se ha cambiado nada hasta entonces (campo `pendientes` del manifiesto).
- El 08-12-2026 se intentó volver a leer las fichas: OpenGameArt respondió 403 y la API de Sketchfab no respondió en 30 s. No se insistió ni se sorteó.

**Esa columna NO mide fidelidad.** El IoU de la tabla compara la malla web (LOD0 y LOD1) con la malla de origen ya ajustada: solo dice que la compresión no deformó nada. La fidelidad real es el IoU contra la foto de referencia: AKM 0,822; Mk18 0,747; AK-105 0,7025; Glock 0,696; 1911 0,623 (todas muy por debajo de 0,95: por eso son T0 «ilustrativa»).

### Tercera tanda: revisión de fidelidad (ADR-0011, 12-12-2026)
- **Mk18** pasa a llamarse «Carabina AR corta con RIS» (nombre, entradilla y título del manifiesto): no se lee como un Mk18 concreto. El slug `mk18-mrm0lten` se queda: es el identificador estable (ADR-0012) y forma parte de las claves de R2 ya preparadas, y el enlace a la plataforma M4A1 sigue como referencia.
- **Glock**: «Pistola tipo Glock» y estado `interno` hasta corregir la barra sobrante, el disparador y el ánima. No se sirve ni aparece en ficha, búsqueda ni sitemap; el enlace de plataforma se queda.
- **AK-105**: `interno` (retirada de la preview): el modelo no se lee como un AK-105.
- **AKM** se mantiene y el **1911** se mantiene como «1911» (con el TODO de atribución de arriba). Quedan tres réplicas visibles en preview: AKM, Carabina AR corta con RIS y 1911.
- **El texto público ya no dice que la CC BY 4.0 obligue a citar el título del modelo**: la licencia exige atribución (autor, licencia, enlace y aviso de cambios), y el título se da por buena práctica, no por obligación.

### Mejora pendiente: manchas blancas en los AK (diagnóstico, sin arreglar)
Las manchas blancas que se ven en las culatas y cajones del AKM (y del AK-105) del visor vienen de una **luz sin oclusión**: el visor usa iluminación por imagen (IBL, `RoomEnvironment`) más una luz direccional, ninguna con oclusión ambiental, con exposición 1,5, y los GLB no llevan `occlusionTexture`. Las aristas y juntas reciben luz plena y queman a blanco. Camino de arreglo: hornear AO en el atlas y exportarlo como `occlusionTexture` (o bajar exposición y luz direccional), y comprobarlo con capturas a 1440 px. Pendiente; no se toca en esta tanda.

Texto de atribución exacto (campo `atribucion`; va también en `asset.copyright` de cada GLB):

- Mk18: «M4A1 Carbine» de MrM0lten (https://sketchfab.com/3d-models/m4a1-carbine-9bb8f18ad94d4b468e447a2d43bd08b9), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modificado: retexturizado, ajustado a una silueta, con guardamanos, culata y cargador propios y simplificado para la web.
- 1911: «Colt Pistol M1911A1 Game Asset» de solid3DDD (https://sketchfab.com/3d-models/colt-pistol-m1911a1-game-asset-b2af7029a4694344a1290dee3cb7e6da), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modificado: retexturizado, con estrías traseras talladas y cachas cuadriculadas.
- AKM, AK-105 y Glock (CC0, cortesía): ver el manifiesto.

## Cómo se hizo

1. **Reconstrucción exacta** (`replicas_web.py --modo construir`): ejecuta `replicas_cc.py` de la rama de réplicas con su receta final (trabajos `_trabajos/<id>-render.json`), sin vistas ni exportación. Se comprueba el hash de geometría contra el del GLB limpio de la tanda 5: coincide en cuatro; en la 1911 difiere en 3 triángulos (la booleana de las estrías no es determinista), y se acepta porque la silueta frente al GLB limpio da IoU 1,0 en las tres vistas.
2. **Vistas 2D** desde esa escena (Cycles, 64 muestras, OIDN, la luz del registro).
3. **Malla web**: une todas las partes en una sola malla (un primitivo por material), triangula, simplifica solo si pasa de 60.000 triángulos (Mk18: 85.215 → 56.000, colapso), desenvuelve (smart UV + reempaquetado cóncavo con giros) y **hornea** los materiales propios en un atlas: color base y metalizado emitidos sin luz, rugosidad y normales (tangentes, con el relieve del cuadriculado, el punteado y la base CC0). Las texturas salen solo de los materiales de la biblioteca propia (bases CC0 de `catalogo/materiales-cc0.json`); ninguna foto. Atlas de 2048 en los fusiles y 1024 en las pistolas; el LOD1 lleva la mitad.
4. **Exportación** en metros, +Y arriba, boca hacia +X, materiales `mat.<zona>` (`mat.metal`, `mat.polimero`, `mat.madera`…), extras con slug, nivel y aviso.
5. **Optimización** (`optimizar_replicas.mjs`, gltf-transform 4.5.1): texturas WebP (`EXT_texture_webp`), `dedup`, `prune` y Meshopt (`EXT_meshopt_compression` + `KHR_mesh_quantization`). Es determinista: dos pasadas dan los mismos SHA-256.
6. **Comprobación** (`replicas_web.py --modo comprobar`): copia sin Meshopt, reimportada en Blender, IoU contra las máscaras originales y un render de revisión con los materiales glTF tal cual (`_build/revision-check-lod0.png`).

Hojas de contacto (locales, ignoradas por git): `assets-src/web/replicas/hoja-vistas-2d.png` (las 15 vistas 2D) y `assets-src/web/replicas/hoja-glb-web.png` (los cinco GLB web renderizados con sus materiales glTF).

### Reproducir

Herramientas fijadas en una carpeta fuera del repo (pnpm, versiones publicadas hace más de 3 días): `@gltf-transform/core`, `/extensions` y `/functions` 4.5.1, `meshoptimizer` 1.2.0, `gltf-validator` 2.0.0-dev.3.10 y `three` 0.186.1.

```
blender --background --factory-startup --python apps/pipeline/blender/replicas_web.py -- --modo construir \
  --id <slug> --trabajo <rama réplicas>/assets-src/vistas/replicas-cc/_trabajos/<slug>-render.json \
  --script <rama réplicas>/apps/pipeline/blender/replicas_cc.py --salida assets-src/web/replicas/<slug> \
  --limpio <rama réplicas>/assets-src/vistas/replicas-cc/_limpios/<slug>.glb --hash <hash de geometría> \
  [--pasos vistas,web] [--tex 2048 --margen_px 6] [--tris_lod0 56000]
node apps/pipeline/web/optimizar_replicas.mjs --herramientas <carpeta> [--solo <slug>]
blender ... replicas_web.py -- --modo comprobar --glb assets-src/web/replicas/<slug>/_build/check-lod0.glb \
  --salida assets-src/web/replicas/<slug> --render 1
node apps/pipeline/web/optimizar_replicas.mjs --herramientas <carpeta>   # recoge el IoU reimportado
```

Fusiles con `--tex 2048 --margen_px 6`; Mk18 además con `--tris_lod0 56000`. Equipo con poca memoria: un solo Blender a la vez; cada réplica tarda 2-4 minutos.

## Límites honestos y pendientes

- **Ejes**: el GLB deja **+Z a la derecha del tirador**. docs/05 §4 dice «+Z izquierda», pero con +X boca y +Y arriba un sistema a derechas (glTF) pone +Z a la derecha; espejar la réplica para cumplirlo la falsearía. Mismo criterio que `docs/catalogo/m4-cuerpo-base.md`. Falta corregir el texto de docs/05.
- **Origen**: centro de la caja de la réplica, no el punto de referencia de la plataforma; **sin sockets** (`socket.*`): los modelos de origen no los traen y no se inventan. Estos GLB sirven para el visor, no para montar accesorios.
- **Texturas en WebP, no KTX2**: docs/05 §4 pide KTX2 (Basis), pero codificarlo necesita `toktx` (KTX-Software), que no está instalado. WebP pesa poco en disco pero ocupa más en la GPU (un atlas de 2048 sin comprimir ocupa unos 21 MB por mapa con mipmaps: unos 64 MB por fusil con sus tres mapas). Pasar a KTX2 es una instalación que debe aprobar Javi.
- **Materiales a doble cara** (`doubleSided`), como salen de Blender: algunas mallas de origen son abiertas (el guardamanos del AK-105). Cuesta algo de relleno de píxeles; se puede afinar por pieza.
- **Escala**: la del registro (relativa, ADR-0011); `longitud_mm_verificada` es `null` en todas. Las cinco son T0 «ilustrativa» y el aviso del registro viaja en el GLB y en el manifiesto.
- **Marcajes**: ninguna textura del modelo original se conserva y los renders no muestran texto legible; falta la revisión humana que pide el registro.
- **Aspecto** (notas 1-10 de la versión web, criterio duro): AKM 7 (la mejor; pierde la oclusión fina de Cycles), 1911 6,5 (el cuadriculado apenas se ve a tamaño de visor; retén del cargador con madera), Glock 6 (armazón Gen1 grueso), AK-105 5,5 (no se lee como un AK-105) y Mk18 5,5 (sin alzas, RIS sin tapas y abierto por delante, como enseña la vista frontal).
- **Fallo del controlador**: Blender se cerró dos veces con un fallo de segmento en el controlador de la GPU Intel (`igxelpgicd64.dll`) **después** de escribir sus resultados (al salir del render de revisión en Eevee). Repetido, sale limpio; no afecta a los archivos.
- El visor de las fichas (apps/web) no se ha tocado: lo lleva otro agente (C3). Antes de publicar nada: revisión humana de procedencia, `revisor-fidelidad` y capturas del visor real a 1440 px.

## Estado de publicación y subida (11-12-2026)
Cada réplica lleva `estado_publicacion` (`interno`, `preview`, `publico`) y `revision_humana` en el manifiesto; hoy tres (AKM, Carabina AR corta con RIS y 1911) son `preview` y dos (AK-105 y pistola tipo Glock) `interno`, todas con `publishable: false`. `publico` exige `publishable: true` y una revisión humana registrada (revisor, fecha, nota). Se sirven desde R2 con `pnpm --filter @taller6mm/web replicas:r2` (imprime los comandos de subida al bucket de preview; no ejecuta nada). Regenerar el JSON del Worker tras tocar el manifiesto: `pnpm --filter @taller6mm/web replicas:manifiesto` (un test lo comprueba).
