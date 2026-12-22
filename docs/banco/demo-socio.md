# Demo de integración para tiendas (`/demo/socio`)

Página para **enseñar a una tienda real** cómo se integra el configurador: una tienda de airsoft **ficticia** («Tienda Ejemplo», nombre y marca inventados, sin logos ni material de terceros) que incrusta el Banco con el cargador del socio ([ADR-0015](../adr/0015-configurador-embebible-iframe-con-cargador.md), [embebido.md](embebido.md)). Estado: **andamio**. El configurador de dentro es todavía el panel de depuración de B3/B4; la interfaz definitiva llega con el diseño de `arquitecto-ux`.

## 1. Dónde está y quién la ve
- Ruta `/demo/socio` (SSR). **Solo existe en local y en preview**: en producción responde 404, igual que los socios de `socios/demo/`. Siempre `noindex` y sin caché.
- La preview donde se enseña irá tras Cloudflare Access (lo configura Javi; nada de eso vive en el repositorio). Hasta entonces es pública, aunque ficticia y `noindex`.
- **Falla cerrado**: la demo solo se sirve si `ENVIRONMENT` es exactamente `local` o `preview`; ausente, `production` o cualquier otro valor da 404. En `infra/servidor-web/compose.yaml`, `WEB_ENVIRONMENT` es obligatorio (sin él, `docker compose` no arranca con un mensaje claro): ya no hay valor por defecto `preview`.
- Al desplegar, comprobar que `/demo/socio` da 404 en producción (el entorno debe ser `production` de forma explícita).
- El socio de la demo es `tienda-demo` (`apps/web/src/socios/demo/tienda-demo.json`): orígenes **solo locales** (`localhost` y `127.0.0.1`, puerto 4400). Como la tienda ficticia y el configurador salen de la misma web, `/embed/banco` añade **un único origen exacto**, el de la propia petición, y solo para socios de demostración y si cumple el contrato (`conOrigenPropio`, `lib/demo-socio.ts`). Sin comodines. La lista real de socios en producción está **vacía**.

## 2. Qué se ve
- **Tienda ficticia** (izquierda): cabecera, migas, ficha de una réplica inventada (ilustración esquemática genérica, sin precio ni stock reales) y el bloque «Configura tu réplica» con el iframe del configurador. Tiene paleta propia, distinta de la de Taller6mm, para que se note que el configurador es algo incrustado.
- **Panel «Lo que ve el desarrollador de la tienda»** (derecha, con la identidad de Taller6mm): el fragmento de 3 líneas, botones de **tema claro/oscuro** (envía `set-theme` al configurador con `setTheme`) e **idioma** (`setLocale`, recarga el iframe), y la lista **en vivo** de eventos `postMessage` (`ready`, `build-changed` con el veredicto global, `go-to-shop`, `add-to-cart`) con el último mensaje acotado.

## 3. Guion de 5 minutos
1. **(0:00)** «Esta tienda no existe; es un ejemplo». Enseña la ficha: una página normal de comercio.
2. **(0:45)** Baja a «Configura tu réplica». «Esto es nuestro configurador, dentro de vuestra página con un iframe». Elige la réplica y pulsa *Empezar*.
3. **(1:30)** Mira el panel: «Esto lo veis vosotros». El fragmento de 3 líneas es **toda** la integración. Peso del cargador: ~2 KB.
4. **(2:15)** Añade una pieza. En el panel aparece `build-changed` con el veredicto global: vuestra web sabe en cada momento qué lleva montado el cliente y si encaja.
5. **(3:15)** Pulsa «Tema oscuro»: el tema es vuestro, con una lista cerrada de colores (contraste AA comprobado). Cambia el idioma.
6. **(4:00)** Seguridad: solo se puede enmarcar desde **vuestro** origen exacto (`frame-ancestors`), el configurador valida lo que recibe (y tú valida lo que te llega), sin cookies ni datos vuestros.
7. **(4:30)** Cierre: qué necesitamos de vosotros (un origen `https`, el mapa pieza → SKU/URL si queréis botón «Comprar»), qué os damos (cargador y soporte) y qué viene (alta de socios, ADR propio).

## 4. Qué se muestra y qué no (v1)
- **Sí**: compatibilidad explicada (veredicto, motivo, fuente, confianza), vistas 2D/3D con su nivel de fidelidad visible, el montaje como evento para vuestra web.
- **No, en v1**: precios ni stock (cuando existan irán con la fecha de comprobación); estadísticas de videojuego; cuentas de usuario, pagos ni pedidos (la demo ni siquiera tiene cesta). `go-to-shop` y `add-to-cart` solo se disparan si el socio declara un SKU para la pieza; la demo no declara ninguno.
- La interfaz del configurador está solo en español y es provisional; la demo lo dice.

## 5. Cómo se integra (resumen; el detalle está en [embebido.md](embebido.md))
```html
<div data-taller6mm-banco data-socio="mi-tienda" data-plataforma="m4a1"></div>
<script src="https://<dominio-del-banco>/embed/loader.js" async></script>
```
Para reaccionar: `elemento.addEventListener('taller6mm:build-changed', (e) => …)` o `Taller6mmBanco.mount(...)` por código (`onBuildChanged`, `setBuild`, `setTheme`, `setLocale`, `destroy`). El cargador añade `setTheme` en B6.

## 6. Lista de comprobación de seguridad para el socio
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

## 7. Qué datos de la tienda recibimos
**Ninguno.** El Banco no recibe cookies, sesión, carrito ni datos de clientes de la tienda: el iframe va con `referrerpolicy="no-referrer"`, sin cookies y sin analítica. Lo único que nos llega de tu web es el origen del mensaje (para comprobar que está en tu lista) y, si tú lo envías con `set-build`, un montaje de slugs. Del archivo del socio guardamos lo que tú nos das: id, nombre, orígenes, tema, textos y mapa de SKUs (público en el repositorio, sin secretos).

## 8. Cómo probarla
`pnpm --filter @taller6mm/web build` y `node scripts/serve-web.mjs 4391`, luego `http://127.0.0.1:4391/demo/socio`. E2E: `pnpm --filter @taller6mm/web exec playwright test e2e/demo-socio.spec.ts --project=escritorio-1440 --workers=1`.
