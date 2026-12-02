# Fase 1 · S3 «Interacción»: estado (02-12-2026)

Rama `feat/armeria-s3-interaccion`, creada desde `origin/feat/armeria-s2-modulos`. La rama está **lista para que la revisen `critico-diseno` y
`auditor-rendimiento`**. Todavía no tiene el OK visual de Javi. Solo escritorio a 1440 px (el móvil está aparcado).

## Decisión de alcance
En esta rama solo el póster estaba vivo en la web. Los niveles B y A existían únicamente para hornear.

La S3 pone en marcha el **nivel B** en escritorio (`EscenaB.tsx`: 2,5D, WebGL2 sin three.js, cargado con `import()`).
Va encima del póster y vuelve a él solo si:
- no hay WebGL2;
- faltan las vistas;
- se pierde el contexto;
- la escena va a menos de 30 FPS.

Fuera de escritorio (menos de 64 rem o sin puntero fino) y con ahorro de datos se queda el póster. El nivel A sigue sin estar vivo.
La lógica es común (`intro.ts`, `linterna.ts`, `apertura.ts`, `director.ts`, `vigia.ts`), así que A podrá usarla tal cual.

No hacen falta GSAP ni nanostores. Hay una sola isla, y los viajes de cámara usan la curva «pesada» y la duración «escena» de los tokens.

## Qué hace cada parte
- **Intro**:
  - Un guion en línea, con su hash en la CSP mediante `Astro.csp.insertScriptHash`, pone el telón antes del primer pintado. Lo genera `guionTelon()` y un test comprueba que decide igual que `quiereIntro`.
  - En B, los tubos se encienden fila a fila, los rótulos retroiluminados se encienden con el primer tubo y la cámara se retira desde un plano cercano. Dura 2,9 s.
  - En el póster, el telón se levanta por cuerpos (`@property`) y la lámina se retira.
  - Se salta con cualquier tecla, clic, toque o rueda, sin cancelar el evento, o con «Saltar intro» en la cabecera. Solo se reproduce una vez por visitante.
  - No hay intro con movimiento reducido ni sin almacenamiento. Si la isla no hidrata, el telón se retira solo a los 4 s.
- **Linterna** (una abstracción para ratón, lápiz, dedo y teclado):
  - En B es luz sobre normales y profundidad (`LINTERNA` en `nivel-b/compositor.ts`).
  - En el póster es un degradado cálido con fusión «overlay», sin descargas.
  - Hay un botón «Linterna» (`aria-pressed`, `aria-keyshortcuts="L"`) y la tecla L. Con el teclado alumbra la zona enfocada. La preferencia se recuerda.
- **Apertura**:
  - La cámara avanza hacia la zona abierta y la deja en el hueco libre que dejan la hoja, la cabecera y la barra. Se acerca como mucho ×1,6 y tarda 700 ms.
  - En el póster es una transformación CSS de toda la lámina, así que zonas y sockets se mueven con ella.
  - Con movimiento reducido no hay viaje de cámara.
- **CSP**: las variables CSS se ponen por CSSOM. Los atributos `style` del HTML los bloqueaba la CSP de la portada.

## Comprobado
- **`pnpm verify`**: en verde. Unit tests de web: 101, entre ellos 29 de la S3 en `interaccion.test.ts`.
- **e2e completo**: 126 superados y 18 omitidos (las pruebas de la S3 en 390 px). `armeria-s3.spec.ts` (19 pruebas a 1440 px) cubre:
  - telón antes de hidratar bajo la CSP;
  - saltar la intro con tecla, botón o clic;
  - Tab durante la intro;
  - final solo en 3 s o menos;
  - movimiento reducido;
  - almacenamiento bloqueado;
  - linterna con puntero, teclado y L, y su persistencia;
  - apertura por teclado con vuelta del foco;
  - zonas y sockets intactos al acercarse;
  - nivel B con clic sobre una zona.
- **axe** (WCAG 2.2 AA): sin infracciones durante la intro, con la sala acercada y con el nivel B y una hoja abierta.
- Las pruebas de la S1 y la S2 fijan `?nivel=poster&intro=0`, porque en el navegador de pruebas B pinta por software.
- **Rendimiento** (build en workerd, Edge desde Node con la Intel Arc):

  | Medida | Nivel B | Póster |
  |---|---|---|
  | Linterna (FPS, p95) | 60 · 16,8 ms | 60 |
  | Apertura (FPS, p95) | 59 · 16,7 ms | 59 |
  | Peso de las vistas | 1.133 KB (presupuesto: 4 MB) | 178 KB |

  JS de todas las islas: 99 KB gz (presupuesto: 120). Lighthouse móvil de `/`: rendimiento 99, LCP 1,8 s, CLS 0, accesibilidad 100 y buenas prácticas 100.
- **Capturas** a 1440 px en `docs/informes/capturas/fase-1-s3/`:
  - `b-*`: nivel B;
  - `poster-*`: póster;
  - intro a 250, 900, 1.700 y 2.500 ms;
  - linterna, apertura (viaje y final) y movimiento reducido.

## Pendiente o abierto
- **Presupuesto de CSS** (`pnpm size`, que no está en `verify`): 16,33 KB gz frente a 15 KB. **Ya fallaba en la S2** (15,66 KB medido hoy); la S3 añade 0,67 KB. Hay que decidir con `auditor-rendimiento` si se separa el CSS global del de la portada en el presupuesto o si se recorta.
- **Botón «Saltar intro»**: está en el hueco de la cabecera y queda a unos 15 px de la nota «Réplicas reales: próximamente». Se lee, pero va justo.
- **Linterna del póster sobre zonas oscuras** (maletines negros): es sutil. La de B se lee mucho mejor.
- **Raíles del compactus**: que los cuerpos rueden solo será posible en el nivel A.
- **Intro de B en un equipo lento**: si B no está listo en 1,2 s, la intro la hace el póster y B entra después, sin intro.
- **Revisión**: faltan `critico-diseno` y `auditor-rendimiento` (no los lanza este agente) y el OK visual de Javi.

## Para retomar
1. `pnpm --filter @taller6mm/web vistas:local`. El conjunto `7a608ca82ff0` coincide con el manifiesto.
2. Construye con `pnpm --filter @taller6mm/web build` y sirve con `node scripts/serve-web.mjs <puerto>`.
3. Haz las capturas con `node apps/web/scripts/armeria/capturas-s3.mjs http://127.0.0.1:<puerto> reposo,linterna,apertura,intro,reducido,linterna-teclado,fps [--nivel poster]`.
