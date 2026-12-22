# Integrar el Banco en la web de un socio

[ADR-0015](../adr/0015-configurador-embebible-iframe-con-cargador.md). El configurador se incrusta con un iframe que crea un cargador de ~1,9 KB gz (tope: 2 KB). La interfaz es el [entorno del Banco](entorno.md); los datos y el protocolo son los definitivos (v1).

## 1. Uso
```html
<div data-taller6mm-banco data-socio="mi-tienda" data-plataforma="m4"></div>
<script src="https://<dominio-del-banco>/embed/loader.js" async></script>
```
Atributos: `data-socio` (obligatorio, id de tu archivo de socio), `data-plataforma` (slug, opcional si tu archivo limita a una), `data-lang` (`es`|`en`; la interfaz solo está en español por ahora) y `data-title` (título accesible del iframe).

Por código: `Taller6mmBanco.mount(elemento, { socio, plataforma, lang })` devuelve `{ iframe, onBuildChanged(cb), setLocale(lang), setBuild(build), destroy() }` (también en `elemento.taller6mmBanco`). `onBuildChanged` devuelve la función para darse de baja. `setLocale` recarga el iframe y reenvía el último build. `setBuild` se puede llamar nada más montar: lo enviado antes de `ready` se guarda y sale al estar listo.

Eventos sobre el elemento (`CustomEvent`, datos en `detail`): `taller6mm:ready`, `taller6mm:build-changed`, `taller6mm:go-to-shop`, `taller6mm:add-to-cart` y `taller6mm:error` (`{reason:'no-ready'}`: el Banco no ha respondido 10 s después de cargar el iframe; causas: caída, socio dado de baja u origen no autorizado. La tienda debería ocultar el hueco. Si es la CSP de la tienda la que bloquea el iframe, algunos navegadores no avisan).

## 2. El iframe
Atributos que pone el cargador: `sandbox="allow-scripts allow-same-origin"` (sin `allow-popups` ni `allow-forms`: los enlaces de compra los abre la página del socio), `referrerpolicy="no-referrer"`, `loading="lazy"`, `title` accesible, sin permisos (`allow`) y altura inicial 640 px que ajusta el mensaje `resize` (0-20000). Solo se carga por `https`; `http` únicamente si la página anfitriona es ella misma local (desarrollo), nunca en producción.

## 3. Mensajes (`postMessage` v1)
Esquemas Zod en `packages/compat/src/contract/embed-message.ts` (tabla en [contrato.md](contrato.md) §4). Todos llevan `{origen:'taller6mm-banco', v:1, type}`.
- **Saludo**: el cargador envía `hello` al terminar de cargar el iframe (y una vez más si no llega `ready`). El Banco **no envía nada** hasta recibir un `hello` o mensaje válido de un origen de la lista del socio, y entonces responde `ready` solo a ese origen. El `targetOrigin` es siempre un origen concreto, nunca `*`.
- **Recepción en el Banco**: se ignoran (sin respuesta ni error) los mensajes que no vienen de `window.parent`, de un origen exacto de `allowedOrigins`, o que no cumplen el esquema.
- **Recepción en el cargador**: solo `event.origin` igual al del script y `event.source` igual al iframe, con la envoltura correcta. El contenido del build lo valida el Banco antes de enviarlo (el cargador no lleva Zod: pesaría 40 KB).
- **Antes del saludo**: el primer montaje y la primera altura se guardan y salen justo después de `ready`.
- `build-changed` lleva el JSON del build (slugs) y los veredictos con su motivo, confianza y fuentes: nada personal. Quien lo reciba debe volver a validarlo si lo guarda. Se envía una vez por cambio real.
- **Eco**: un `set-build` idéntico al último `build-changed` se ignora (no hay bucle si guardas y devuelves). Aun así, no llames a `setBuild` desde `onBuildChanged`: con respuestas lentas puedes pisar lo que el usuario acaba de hacer.
- **Tema**: los `set-theme` se suman entre sí. El contraste AA se comprueba sobre el tema **resultante**; si no llega, el mensaje se ignora. Envía el tema completo al cambiar de claro a oscuro.
- `go-to-shop` / `add-to-cart` entregan `{partSlug, sku, url}` del mapa `skus` de tu archivo; sin SKU, no hay botón.

## 4. Configuración del socio
Un archivo `apps/web/src/socios/<id>.json` (contrato `PartnerConfigSchema`, ver [contrato.md](contrato.md) §3), público y **sin secretos**. `allowedOrigins`: lista cerrada de orígenes exactos (1-10), sin comodines ni rutas; en producción solo `https`. `socios/demo/` contiene socios de **demostración**, que solo se cargan fuera de producción. Un socio desconocido o inválido da 404 en `/embed/banco`. Hasta que haya un socio real, producción responde 404 en esa ruta. El alta de socios, las claves y la analítica quedan fuera (ADR-0015 §7).

## 5. Cabeceras de `/embed/banco`
- `Content-Security-Policy: …; frame-ancestors <orígenes del socio>`: la lista sale del archivo del socio, se valida otra vez (`OriginSchema`) y, si algo no cuadra, queda `frame-ancestors 'none'`. La página deja la lista en una cabecera interna (`x-t6m-frame-ancestors`) que `lib/security-headers.ts` valida, convierte y **retira**.
- Sin `X-Frame-Options` en esta ruta (no admite listas; `ALLOW-FROM` está obsoleto): manda `frame-ancestors`. En el resto del sitio siguen `DENY` y `frame-ancestors 'none'`; la futura ruta pública `/banco` no se enmarca desde fuera.
- `X-Robots-Tag: noindex, nofollow` (también en producción), `Cache-Control: no-store`, `Permissions-Policy` sin ninguna capacidad, `Referrer-Policy` mínima, sin cookies ni scripts de terceros.
- `/embed/loader.js` es el único estático que otro origen puede cargar: `Cross-Origin-Resource-Policy: cross-origin` y `Access-Control-Allow-Origin: *` (necesario para `integrity`; hoy la URL **no** está versionada, así que fijar una huella rompería la tienda en el siguiente despliegue: ver la [revisión de las ADR](../informes/revision-adr-0015-0016.md)) (en `_headers` se retira primero la de `/*` con `!`, porque Cloudflare suma cabeceras de reglas que coinciden; el servidor Node hace lo mismo).

## 6. Límites conocidos
- Almacenamiento: el Banco no guarda nada en el navegador; el build vive en la URL del iframe (`#b=…`, ver [estado-y-url.md](estado-y-url.md)) y en memoria. Si el socio quiere persistir, usa `onBuildChanged` y `setBuild`.
- El tema de la tienda cambia el acento, el botón principal y su texto; el banco sigue siendo el banco. Un acento que no se lea sobre el tapete se aclara hasta 4,5:1.
- El iframe pide un alto que depende solo de su ancho (16:10, entre 640 y 960 px). Por debajo de 896 px de ancho se ve la réplica arriba y la lista debajo.
- Con 0 piezas el estado global es `sin_piezas`, no un veredicto: enséñalo como «sin piezas» o no enseñes nada.
- La isla solo se descarga en `/embed/banco` y la vista 3D solo al pedirla. Presupuestos propios en `apps/web/.size-limit.json`.
- Una tienda con `Cross-Origin-Embedder-Policy: require-corp` no puede cargar hoy el iframe.
- La traducción a inglés no existe todavía: `lang` solo marca el idioma del documento.
