# Segunda revisión: ADR-0015 (embebido) y ADR-0016 (vistas y plataformas)

Fecha: 22-12-2026. Autor: Claude Opus 5.6, por encargo. **No cambia el estado de ninguna ADR**: las dos siguen en «Propuesta» y decide Javi. No es asesoramiento jurídico.

## 1. Veredicto

| ADR | Juicio | Antes de aceptarla |
|---|---|---|
| **0015** iframe + cargador | **La dirección es buena; el texto no está listo para una tienda real.** El iframe aísla de verdad y está comprobado con dos orígenes. Faltan el ciclo de vida (versionar, apagar, dar de baja), los datos personales y el encaje con el catálogo de la tienda | Los cinco cambios de §2 |
| **0016** vistas y plataformas | **Aceptable con un cambio de prioridad.** La política de «no sé» es lo más valioso del producto, pero hoy la base no puede guardar parte de los hechos que el motor necesita: la demo puede salir casi entera en «No lo sé» | Los tres cambios de §4 |

Si solo se hace una cosa antes de la primera reunión: **medir con el catálogo real qué porcentaje de veredictos sale «No lo sé»** en los diez montajes que se van a enseñar. Eso decide la venta más que nada de lo técnico.

## 2. ADR-0015: cinco cambios que pediría antes de aceptarla

1. **Cargador versionado.** Ruta por versión mayor (`/embed/v1/loader.js`, con arreglos compatibles) y otra inmutable con huella para quien quiera SRI. Compromiso escrito de cuánto tiempo funciona la versión anterior (propongo 12 meses).
2. **Apagado y baja.** Interruptor por socio que no exija desplegar, y qué ve la tienda mientras tanto.
3. **Socios fuera del repositorio público.** La lista de tiendas, sus SKU y sus URL no deben quedar en el historial de git.
4. **RGPD por escrito.** La ADR dice que «el socio solo ve» datos no personales, pero no menciona lo que recibimos nosotros: la IP del visitante.
5. **El catálogo de la tienda.** Decidir qué pasa con las piezas que la tienda no vende y cómo se enlaza la réplica (§3.1).

## 3. ADR-0015, supuesto a supuesto

Gravedad: **A** = lo veo fallar con la primera tienda; **B** = fallará en meses; **C** = conviene saberlo.

### 3.1 Producto: el supuesto más frágil no es técnico (A)
- **Supone** que basta un mapa pieza → SKU que «aporta el socio». Una tienda con miles de referencias verá unas decenas de piezas nuestras, tendrá que casarlas a mano y verá en **su** web piezas que no vende: enviaría al cliente a comprar a otro sitio.
- **Cambio**: opción por socio «mostrar solo lo que vendo» o «mostrar todo, lo mío primero»; emparejado inicial hecho por nosotros con EAN o referencia del fabricante; y un SKU para la **réplica**, que es lo más caro que vende (el contrato habla solo de piezas).
- También pedirá stock. Un SKU agotado enseña hoy el botón igual. Decirlo en la reunión y no improvisar.

### 3.2 CSP de la tienda (A)
- La ADR afirma «la tienda no toca su CSP». **Es falso si tiene una**: necesita `script-src` y `frame-src` con nuestro dominio. Comprobado en navegador con una CSP estricta: con esas dos directivas basta y no hay errores. Excepción: con `'strict-dynamic'` el navegador ignora los dominios de `script-src`, y la etiqueta del cargador necesita además el `nonce` de la tienda.
- `frame-ancestors` exige que **todos** los ancestros estén permitidos, no solo el inmediato ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)). Si el editor visual de la plataforma de la tienda enseña la página dentro de otro marco, el Banco sale bloqueado justo cuando el responsable lo está probando.
- «Un origen» nunca es uno: con y sin `www`, pruebas, idiomas, dominio de la plataforma. El tope de 10 vale, pero hay que **pedir la lista** en el alta.
- Si la tienda usa `Cross-Origin-Embedder-Policy: require-corp`, el Banco **no llega a responder** (comprobado). Nuestro `CORP: cross-origin` no basta; lo esperable es que `/embed/banco` deba enviar su propio COEP, pero ese arreglo no está probado. Es raro en tiendas (C) y puede afectar a la carga de *workers* del visor 3D, así que no lo he añadido.

### 3.3 Versionado y SRI del cargador (A)
- El cargador corre **con todos los permisos** en la página de la tienda, quizá la misma donde se paga. Es la mayor confianza que pedimos y la ADR no la menciona. Si alguien compromete nuestro despliegue, llega a todas las tiendas. Recomendar que no se ponga en las páginas de pago.
- SRI era imposible: faltaba CORS. **Corregido.** Pero la URL sigue siendo mutable, así que hoy fijar una huella rompe la tienda en cuanto cambie el cargador. No hay que recomendarlo hasta tener la ruta inmutable.
- `v: 1` es literal en los dos lados. El día que exista `v: 2`, un cargador en caché y un Banco nuevo **se ignorarán en silencio**. El cargador debe anunciar qué versiones entiende y el Banco responder con la mayor común.
- Alternativa sin JavaScript nuestro en su página: iframe a mano con altura fija. Conviene ofrecerla a quien audite scripts de terceros.
- Los montajes que la tienda guarde llevan `schemaVersion: 1`. `set-build` no pasa por `migrateBuild`: cuando exista la 2, los guardados se ignorarán sin aviso. Hay que migrar también en esa entrada y responder con un error.

### 3.4 Baja de un socio y caídas (A)
- La baja es borrar un archivo y desplegar. Desde ese momento la tienda enseña un hueco de 640 px. **Mitigado**: el cargador emite ahora `taller6mm:error` si no hay respuesta en 10 s. Falta que la tienda lo use, o que el cargador pliegue el hueco solo (decisión de producto).
- Con el alojamiento propio (ADR-0013), un corte de luz en el servidor se ve en la web de un cliente. **Antes de cobrar**, el embebido debería servirse desde Cloudflare y dejar el servidor propio para el resto.
- El contrato debe decir plazo de aviso, disponibilidad ofrecida y qué se borra al terminar.

### 3.5 Cookies y almacenamiento (C)
- Bien resuelto: el Banco no usa cookies ni almacenamiento, así que el bloqueo de terceros no le afecta. La ADR (§8) todavía habla de degradar a memoria con un aviso; ya no hay nada que degradar.
- Consecuencia que hay que contar: al recargar la página de la tienda **se pierde el montaje**, salvo que ella lo guarde con `onBuildChanged` y lo restaure con `setBuild`. Restaurarlo nada más montar no funcionaba; **corregido**.

### 3.6 RGPD (A)
- La IP del visitante llega a nuestro servidor y a Cloudflare, y se usa (con hash) para el límite de ritmo. Es un dato personal aunque no se guarde en claro.
- Falta decidir, con abogado, si somos encargados de la tienda o responsables propios, el contrato que corresponda, el texto para **su** política de privacidad y la parte de transferencias internacionales.

### 3.7 Coste y capacidad (B)
- Cada carga hace **2 peticiones dinámicas** (página y catálogo). Con 100 000 al día en el plan gratuito de Workers ([límites](https://developers.cloudflare.com/workers/platform/limits/)) son como mucho **50 000 cargas diarias entre todas las tiendas y nuestra propia web**. Alcanza para empezar; al superarlo fallan todas a la vez.
- El límite que veo antes es otro: **10 ms de CPU por petición**. Validar un catálogo sintético de 400 piezas (370 KB) y calcular su huella ha costado unos 9 ms en este PC (4 y 5; con 70 piezas, 2,4), sin contar la construcción. Es una medida en Node, no en Workers, pero va justo. Solución: generar el catálogo al publicarlo y servirlo como archivo. `contrato.md` ya lo apunta; yo lo haría **antes** de la primera tienda.
- No hay contador por socio: si una tienda agota el cupo, no se sabría cuál.

### 3.8 Accesibilidad entre marcos (B)
- `lang="en"` marca el contenido como inglés con los textos en español: un lector de pantalla lo leerá con la voz equivocada. Mientras no haya traducción debe seguir siendo `es`.
- El iframe trae su propio `<h1>` y `<main>`. No es un fallo, pero la tienda ya tiene los suyos: `<h2>` y una región con nombre encajan mejor.
- Con altura automática no hay desplazamiento interno. Un diálogo centrado en un iframe muy alto puede quedar **fuera de la pantalla**, y el foco también. Los diálogos del Banco deben abrirse junto a lo que los activa.
- Falta probar con lector de pantalla el paso de la tienda al marco y la vuelta.
- Dos mensajes de tema válidos por separado podían dejar texto invisible. **Corregido** en el puente (se valida el resultado); falta conectar el tema de la configuración (§6).

### 3.9 Aislamiento (B)
- El embebido comparte origen con toda la web pública. La Trastienda real va solo por red privada, así que no queda expuesta por esto, pero cuando haya cuentas de usuario un fallo en el embebido las alcanzaría. **Un host propio** (`banco.<dominio>`) cuesta poco ahora y mucho cuando haya fragmentos pegados en tiendas.
- `sandbox` con `allow-scripts allow-same-origin` protege porque el origen es distinto. La demo de b6 usa **el mismo origen**, así que no prueba ni el aislamiento ni `frame-ancestors`; la ADR §11 pide un segundo origen.

### 3.10 El texto y el código ya no coinciden (C)
- La ADR dice `banco-embed.js`; el archivo es `/embed/loader.js`.
- Dice `allow-popups`; el código no lo pone, y es mejor así.
- «El socio solo ve slugs y veredictos»: ahora también motivo, confianza y fuentes. Son públicos y cumplen el principio 3.

## 4. ADR-0016

**Tres cambios antes de aceptarla:**
1. **Tablas para los hechos que el motor ya sabe usar (A).** Equivalencias, exclusiones entre interfaces y ámbito de réplica existen en el contrato, pero **no en la base**. Sin ellos, los cruces entre normas distintas sin adaptador dan «No lo sé», y las reglas que más interesan (rosca CW o CCW, cargador GBBR o AEG) solo caben como excepciones pieza a pieza.
2. **Un umbral de utilidad, no solo de cantidad (A).** La tabla cuenta fichas (≥ 45) y casos (≥ 4 por veredicto). Se puede cumplir entera y que casi todo lo que pruebe una tienda sea «No lo sé». Propongo medir **sobre los pares pieza-ranura que la interfaz ofrece** y no enseñar una plataforma por debajo de un porcentaje que fije Javi (como punto de partida, 60 %).
3. **Una plataforma primero (B).** M4 y AK duplican el mayor riesgo del plan. Si AK va detrás, «próximamente» es una respuesta honrada. Javi ya eligió las dos; queda dicho.

**Otros supuestos:**
- **3D «todo o nada» (B).** Es honesto, pero a quien está en 3D y añade una pieza sin modelo se le cae la vista. La interfaz debe avisar **antes** de añadirla.
- **Montaje vacío = `compatible` (C, corregido).** Ahora el estado global es `sin_piezas`, o `desconocido` si la réplica no está en el catálogo. La interfaz debe pintarlo como «sin piezas todavía», no como un acierto.
- **Límite del raíl (B).** La base no guarda cuántas ranuras tiene un raíl, así que una mira en la posición 999 puede salir `compatible`. Hasta tener el dato, la interfaz no debe dejar elegir posiciones que no dibuja y debería decir que el largo no se ha comprobado.
- **«Con fuente» no es «verdad» (B).** Un `compatible` en la web de una tienda acabará en una devolución. Hace falta una frase visible y una cláusula, y enseñar siempre la confianza.
- **Activos `preview` ante tiendas (C).** La ADR los admite con atribución. Confirmar pieza a pieza que la licencia permite uso comercial: enseñar para vender puede contar como tal.

## 5. Qué se ha corregido en esta rama

Cada fallo de las tablas tiene un test que fallaba antes (`packages/compat/src/engine/revision.test.ts`, `packages/compat/src/contract/contract.test.ts`, `packages/banco/src/revision.test.ts`, `apps/web/src/lib/loader-embed.test.ts` y `security-headers.test.ts`).

**Motor (1.0.0 → 1.1.0)**

| Fallo | Efecto |
|---|---|
| Dos fuentes que se contradicen (equivalencia y exclusión) | Salía `compatible` |
| Se proponía un adaptador que el catálogo descarta en esa réplica | Recomendaba una compra que sabemos mala |
| Dos piezas en una ranura sin describir o con datos que discrepan | Las dos `compatible` |
| Cota rota (mínimo mayor que su valor) | Podía dar `compatible` |
| Réplica inexistente y sin piezas | `compatible` |
| El mismo hecho con dos confianzas, o dos exclusiones | La confianza subía o dependía del orden |
| Ranura llamada `constructor` en un enlace | El motivo enseñaba código interno |

**Estado, URL y puente**

| Fallo | Efecto |
|---|---|
| Tope de 8192 caracteres, menor que lo que admite el contrato (hasta 28 985) | Enlaces que el propio Banco se negaba a abrir |
| Enlace con la huella actual del catálogo y piezas inventadas | Entraba sin aviso |
| La tienda devuelve lo que recibe | Bucle que borra el historial |
| Primer montaje o altura antes del saludo | Se perdían |
| Dos temas parciales | Texto invisible |
| `https:tienda.example` sin barras | Se aceptaba y luego el cargador lo tiraba sin avisar |
| `01.` como versión, ranuras de otra réplica, un mensaje por repintado, veredicto sin motivo | Menores |

**Cargador y cabeceras**

| Fallo | Efecto |
|---|---|
| `setBuild` antes de `ready` | El montaje guardado se perdía |
| El Banco no responde | La tienda no se enteraba (nuevo evento `error`) |
| `<img name="currentScript">` en el HTML de la tienda | El iframe se cargaba del origen del atacante |
| Sin CORS | SRI imposible |
| Darse de baja dentro del aviso | Se saltaba al siguiente oyente |

Nuevo e2e con **dos orígenes** (`apps/web/e2e/embed-dos-origenes.spec.ts`), que la ADR exigía y no existía: origen permitido con CSP estricta, montaje restaurado, origen no permitido bloqueado, resto del sitio sin enmarcar y SRI.

**Revisado y sin fallos:** inyección en `frame-ancestors` por la cabecera interna, comodines y rutas en orígenes, mensajes de otro origen o de otra ventana, `__proto__` en socio y SKU, JSON no canónico en la URL y HTML en la configuración de la isla.

## 6. Para los agentes de b8 y b6 (no se han tocado sus ramas)

**`feat/b8-banco-entorno`** (líneas de `embed-cliente.ts` en la rama remota, a 22-12)
- L62: sigue con `unknownEvaluator`. Hay que pasar `evaluate` de `@taller6mm/compat`; hasta entonces todo es «No lo sé».
- L70-72: añadir `baseTheme: socio.theme` a `createEmbedBridge`. Sin eso, el contraste no se mide contra el tema de la configuración.
- L74: `onSetBuild` puede llegar **antes** que el catálogo, y con una plataforma distinta de la cargada. Entonces L196 diría «la réplica ya no está en el catálogo», que no es verdad.
- L80: `ready` sale con la huella `0000000000000000` si el catálogo no ha llegado.
- L97: sin `data-plataforma` se rinde aunque la tienda vaya a mandar un montaje que ya la dice.
- `embed/banco.astro` L27: `lang` en inglés con textos en español (§3.8). L62: quitar el panel de depuración antes de enseñarlo.
- El color del texto secundario debe derivar del `text` del socio si no fija `textMuted`: el nuestro sobre su fondo puede no verse.
- El estado global puede ser `sin_piezas`: falta su texto en `VEREDICTO` (L22; el archivo también lo modifica b6). Mientras no se añada, el panel enseña `sin_piezas` tal cual.
- `reconcile` avisa ahora también con la misma huella: `retired` puede venir lleno con `epochChanged: false`.

**`feat/b6-demo-socio`**
- Su cambio en `loader.js` se fusiona sin conflicto, y `setTheme` gana el reenvío tras `setLocale`.
- `demo-socio.ts`: `VEREDICTOS` no conoce `sin_piezas`, así que `resumirEvento` descarta el aviso de un montaje vacío. Hay que comprobar «cero piezas» **antes** de `if (!v) return null` (también en `feat/recorrido-tienda`, PR #119). Su e2e espera «Veredicto global» y puede fallar al fusionar si no se adapta.
- Servir la demo desde un segundo origen (§3.9) y enseñar el evento `error` en el panel.
- `docs/banco/demo-socio.md`: corregir lo de COEP en §6 (§3.2 de aquí) y el «Ninguno» de §7 (§3.6: recibimos la IP).

## 7. Sin comprobar
- Solo Chromium. Firefox y Safari pueden comportarse distinto cuando la CSP de la tienda bloquea el iframe (puede no llegar ni `error`).
- El servidor Node (`servidor/node.ts`) usa las mismas constantes de cabeceras, pero no se ha repetido el e2e contra él.
- Ninguna plataforma de tienda real ni su editor visual.
- La CPU en Workers está estimada desde Node.
- No se ha ejecutado `pnpm verify` completo (falta de memoria): sí tests y tipos de `compat`, `banco`, `db` y `web`, Biome en cada commit, tamaño del cliente y los e2e de embebido y seguridad en escritorio.
