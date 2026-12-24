# Demo de integración para tiendas (`/demo/socio`)

Página para **enseñar a una tienda real** cómo se integra el configurador: una tienda de airsoft **ficticia** («Tienda Ejemplo», nombre y marca inventados, sin logos ni material de terceros) que incrusta el Banco con el cargador del socio ([ADR-0015](../adr/0015-configurador-embebible-iframe-con-cargador.md), [embebido.md](embebido.md)). El configurador de dentro es el [entorno del Banco](entorno.md) con el motor y el catálogo reales. Hoy se monta una réplica: la Tokyo Marui SOPMOD M4 (Next Generation).

## 1. Dónde está y quién la ve
- Ruta `/demo/socio` (SSR). **Solo existe en local y en preview**: en producción responde 404, igual que los socios de `socios/demo/`. Siempre `noindex` y sin caché.
- La preview donde se enseña irá tras Cloudflare Access (lo configura Javi; nada de eso vive en el repositorio). Hasta entonces es pública, aunque ficticia y `noindex`.
- **Falla cerrado**: la demo solo se sirve si `ENVIRONMENT` es exactamente `local` o `preview`; ausente, `production` o cualquier otro valor da 404. En `infra/servidor-web/compose.yaml`, `WEB_ENVIRONMENT` es obligatorio (sin él, `docker compose` no arranca con un mensaje claro): ya no hay valor por defecto `preview`.
- Al desplegar, comprobar que `/demo/socio` da 404 en producción (el entorno debe ser `production` de forma explícita).
- El socio de la demo es `tienda-demo` (`apps/web/src/socios/demo/tienda-demo.json`): orígenes **solo locales** (`localhost` y `127.0.0.1`, puerto 4400). Como la tienda ficticia y el configurador salen de la misma web, `/embed/banco` añade **un único origen exacto**, el de la propia petición, y solo para socios de demostración y si cumple el contrato (`conOrigenPropio`, `lib/demo-socio.ts`). Sin comodines. La lista real de socios en producción está **vacía**.

## 2. Qué se ve
- **Tienda ficticia** (izquierda): una ficha de producto marcada como inventada, con el hueco de la foto y del precio de la tienda («Aquí va tu precio»), y el botón «Configurar esta réplica», que baja al configurador incrustado. Encima del iframe, un aviso «En construcción» dice qué no funciona todavía.
- **Panel «Para la tienda: qué recibes»** (derecha, con la identidad de Taller6mm): los avisos que llegan a su web, en directo y en palabras normales; **qué funciona hoy, qué no y qué le pediríamos**; y el botón de tema. El código está plegado, para quien lo pida.
- Las tres listas salen de `ESTADO_DEMO` (`apps/web/src/lib/demo-socio.ts`). Un e2e monta una pieza en la SOPMOD y comprueba que la lista lo dice.

## 3. Antes de la reunión (10 minutos)
En un checkout limpio **no hay imágenes**: La Armería sale vacía y las réplicas con modelo, con la imagen rota.
1. Ten los renders propios en `assets-src/vistas/armeria` y `assets-src/web/replicas` (no están en git) y ejecuta `pnpm --filter @taller6mm/web vistas:local` y `pnpm --filter @taller6mm/web replicas:local`.
2. Compila y sirve la web (§9).
3. Abre, en este orden: `/demo/socio` (pulsa *Sacarla de la caja* con la SOPMOD elegida), `/buscar?tipo=replica` (tres filas con miniatura, ninguna rota), la ficha «Tokyo Marui M4A1 Carbine (Standard Type)» y `/replicas/akm-lamoot` (gira el 3D una vez).
4. Enséñalo en un ordenador, a 1440 px o más. El móvil no está revisado.

## 4. Guion de 5 minutos (solo lo que funciona hoy)
1. **(0:00) El problema.** «¿Cuántas veces a la semana os preguntan si una pieza le vale a su réplica? ¿Cuántas devoluciones salen de ahí?». Escucha: la respuesta vale más que la demo.
2. **(0:45) Dónde iría.** `/demo/socio`: «Esta tienda es inventada. Esto sería vuestra ficha y esto, nuestro configurador dentro». Pulsa «Configurar esta réplica», deja la SOPMOD M4 y pulsa *Sacarla de la caja*.
3. **(1:30) Qué recibís.** En el panel aparece el aviso: «Vuestra web se entera de cada cambio del montaje». Cambia el tema: los colores son los de la tienda.
4. **(2:00) Una que encaja y otra que no.** Raíl superior → MTD: «Encaja», con su motivo y la ficha del fabricante. Boca → Tactical Silencer: «No encaja», porque es de 16 mm y la boca de 14. Cargador → Twin Drum: pide su adaptador y lo monta con él. Holosun en el raíl: «No sé», y explica por qué. Dilo tú: «Hoy funciona con esta M4; las demás, según tengamos sus datos».
5. **(2:30) En qué se apoya.** Ficha de la Tokyo Marui M4A1: datos publicados, con enlace al fabricante y fecha. «Lo que no sabemos, lo decimos».
6. **(3:30) Hacia dónde va lo visual.** `/replicas/akm-lamoot`: gira el modelo. «Es ilustrativo y lo pone: orienta, no es una copia exacta».
7. **(4:15) Cierre.** Pide una cosa concreta: las 20 preguntas de compatibilidad que más reciben, o permiso para volver cuando se pueda montar.

**No enseñes** «Monta tu réplica» en La Armería (abre un avance, no el configurador) ni sus hojas de Tiendas y Mercado (cifras de ejemplo).

**No prometas** fechas, precio, número de réplicas, integración con su plataforma de comercio ni que «dos líneas es todo»: hay que dar de alta su origen, revisar su CSP y, para el botón de compra, relacionar sus referencias con nuestras piezas.

## 5. Qué se muestra y qué no
| | Hoy | Previsto en v1 |
|---|---|---|
| Elegir réplica base (M4) | Sí | Sí |
| Aviso `build-changed` a la web de la tienda | Sí | Sí |
| Tema de la tienda | Sí | Sí |
| Montar piezas | En la demo, **solo en la SOPMOD M4**, una por ranura. Con sus plataformas, también en la AK Storm, la Hi-Capa 4.3 D.O.R y la Glock 17 Gen4 | Sí |
| Veredicto con motivo, fuente y confianza | Sí, en la SOPMOD M4. Sin piezas no hay veredicto | Sí |
| Vista dentro del configurador | Esquema de la familia (T0); **sin 3D** para réplicas reales | 2D y 3D, con su nivel visible |
| AK en la demo | **No**: solo M4 | Por decidir |
| Botón de compra | **No**: la demo no declara ningún SKU | Si el socio da su mapa |
| Precio, stock, cuentas, pagos y pedidos | No | No |
| Otros idiomas | No: solo español | Por decidir |

## 6. Cómo se integra (resumen; el detalle está en [embebido.md](embebido.md))
```html
<div data-taller6mm-banco data-socio="mi-tienda" data-plataforma="m4a1"></div>
<script src="https://<dominio-del-banco>/embed/loader.js" async></script>
```
Para reaccionar: `elemento.addEventListener('taller6mm:build-changed', (e) => …)` o `Taller6mmBanco.mount(...)` por código (`onBuildChanged`, `setBuild`, `setTheme`, `setLocale`, `destroy`). El cargador añade `setTheme` en B6.

## 7. Lista de comprobación de seguridad para el socio
- [ ] Tu web sirve por **https** (el cargador no arranca por `http` salvo en desarrollo local).
- [ ] Nos das **orígenes exactos** (esquema + dominio + puerto), sin comodines ni rutas; cada uno acaba literalmente en `frame-ancestors`.
- [ ] Tu CSP permite `script-src` y `frame-src` hacia el dominio del Banco (y nada más).
- [ ] El cargador y el iframe ya sirven `Cross-Origin-Resource-Policy: cross-origin`; no hace falta tocar tu COEP.
- [ ] El cargador se ejecuta con todos los privilegios en tu página: es una dependencia de terceros. Fíjalo a una versión y pide una URL versionada con `integrity` (SRI) cuando esté disponible (pendiente).
- [ ] Al recibir `go-to-shop`/`add-to-cart`, comprueba que el host de `url` es el de tu tienda (o usa solo tu mapa SKU → URL) y ábrela con `noopener`.
- [ ] Si creas el iframe a mano: sin `allow-top-navigation*` ni atributos `allow=`; envía con `targetOrigin` exacto (nunca `'*'`) y comprueba `event.source === iframe.contentWindow` además de `event.origin`.
- [ ] Al recibir `build-changed`, **vuelve a validar** el JSON si lo guardas o lo envías a tu servidor (son slugs y veredictos, nunca HTML; píntalo con `textContent`).
- [ ] No pongas en el iframe `allow-popups` ni `allow-forms`: los enlaces de compra los abres tú al recibir `go-to-shop`.
- [ ] Mapa pieza → SKU/URL: solo URLs `https` de tu tienda.

## 8. Qué datos recibimos
- **Del visitante**: la **IP** y los datos técnicos de la petición, como cualquier servidor web. El límite de ritmo no usa la IP tal cual, sino una clave derivada de ella que cambia cada día. La IP puede ser un dato personal, así que **no digas «ninguno»**. Qué papel tiene cada parte y qué debe contar la política de privacidad de la tienda está por resolver con un abogado.
- **De la tienda**: ni cookies, ni sesión, ni cesta, ni datos de clientes. El iframe va con `referrerpolicy="no-referrer"` y sin analítica. De su web llega el origen del mensaje (para comprobar que está en su lista) y, si lo envía con `set-build`, un montaje de slugs.
- **Del archivo del socio**: id, nombre, orígenes, tema, textos y mapa de SKUs. Hoy ese archivo es **público** (vive en el repositorio): dilo antes de pedir el mapa.

## 9. Cómo probarla
`pnpm --filter @taller6mm/web build` y `node scripts/serve-web.mjs 4391`, luego `http://127.0.0.1:4391/demo/socio`. E2E: `pnpm --filter @taller6mm/web exec playwright test e2e/demo-socio.spec.ts --project=escritorio-1440 --workers=1`.
