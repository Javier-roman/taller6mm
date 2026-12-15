# Plan de migración al servidor propio (ADR-0013)

11-12-2026 · **Borrador para el OK de Javi.** Complementa al ADR-0013. Nada de esto está empezado.

## Principio

**Sin salto al vacío:** primero se prepara el código para correr en los dos sitios, después se monta el servidor, y solo cuando el autoalojado
lleva semanas estable se corta el respaldo de Cloudflare. Todo lo que se puede hacer **sin acceso al servidor** se hace ya.

## Estado del acoplamiento a Cloudflare (medido el 11-12-2026)

Poco y localizado: `apps/web/src/worker.ts`, `pages/estado.astro`, `pages/index.astro`, `astro.config.mjs` (adaptador), los `wrangler.jsonc` de `web` y
`jobs`, y el esquema Drizzle (que es SQLite estándar). **C3 añade acceso a D1 en `consultas.ts`**: conviene que ese acceso pase por una interfaz propia
antes de que se extienda, y por eso este plan empieza por ahí.

## Fases

| Fase | Qué | Necesita servidor | Responsable |
|---|---|---|---|
| M1 | **Capa de plataforma**: interfaces `Almacén de datos`, `Almacén de objetos`, `Cola` y `Reloj`, con implementación de Cloudflare (la de hoy) y de Node (SQLite, sistema de ficheros, cola en base de datos). Pruebas contra las dos | No | Agente |
| M2 | **Adaptador Node** de Astro, `Dockerfile`, `compose.yaml` (web, jobs, Caddy) y arranque local idéntico a producción; las 126 pruebas e2e pasan contra el contenedor | No | Agente |
| M3 | **Migración de datos y assets**: exportar D1 a SQLite, ajustar FTS5 y rutas de R2, con comprobación de integridad | No (se ensaya en local) | Agente |
| M4 | **VM y red**: crear VM de preview, Tunnel, DNS, cortafuegos, SSH con clave, actualizaciones automáticas, copias (Litestream/restic) y monitorización (Uptime Kuma) | **Sí** | Javi crea la VM; Claude configura por SSH con permiso |
| M5 | **CI/CD**: despliegue desde GitHub Actions por SSH o por un ejecutor propio, con previews por PR en subdominios detrás de Cloudflare Access | Sí | Agente + Javi |
| M6 | **Preview en el servidor**, en paralelo a la de Cloudflare, durante semanas; ensayo de restauración de copias | Sí | Agente |
| M7 | **Producción**: VM aparte, revisión del `revisor-seguridad`, prueba de carga y corte con respaldo en Cloudflare | Sí | Javi decide la fecha |

## Lo que sigue funcionando igual

Better Auth, Turnstile, Resend, Zod, Drizzle, el sistema de diseño, el pipeline (que además pasa a correr en el mismo servidor con GPU) y las
reglas de ingesta respetuosa.

## Orden recomendado con el PR de C3 todavía abierto

1. Esperar a que C3 (#84) se fusione, para que la capa de plataforma cubra también sus consultas.
2. **M1 y M2 en una sola rama**, en dos PR pequeños.
3. M3 en cuanto M2 esté verde.
4. M4 cuando Javi tenga la VM; mientras tanto no se espera: se avanza con la trastienda y las réplicas.

## Seguridad: qué se acepta en pruebas y qué hay que cerrar antes de abrir al público

Decisión de Javi (11-12-2026): durante las pruebas se admite una postura de seguridad relajada, con la condición de que nada sea
alcanzable desde internet. **Antes de abrir al público, todo lo siguiente debe estar cerrado y comprobado** (con el `revisor-seguridad`):

| # | Pendiente | Estado el 11-12-2026 |
|---|---|---|
| 1 | Contraseña de root de Proxmox distinta, larga y en un gestor; 2FA del panel | **Pendiente (urgente, aunque sea en pruebas: servidor compartido)** |
| 2 | Acceso SSH solo por clave, contraseña desactivada, y usuario sin privilegios para el trabajo diario | Claves generadas; instalación y prueba pendientes |
| 3 | Conjunto `management` del cortafuegos de Proxmox con las IP mínimas | Hoy: la `.12` original y la puerta de Tailscale `.88` |
| 4 | ACL de Tailscale: quién llega a qué (solo el panel y SSH del Proxmox, solo a las personas de confianza) | Pendiente |
| 5 | Panel de Proxmox nunca publicado; la web pública sale por Cloudflare Tunnel desde una VM propia, no desde el host | Por hacer con la VM |
| 6 | Cortafuegos de la VM web, actualizaciones automáticas, secretos fuera del repositorio | Por hacer |
| 7 | Copias de seguridad externas y restauración ensayada | Por hacer |
| 8 | `RITMO_SECRET` y `SITE_ORIGIN` por entorno; límite de ritmo global en el borde de Cloudflare | Por hacer |
| 9 | Revisión de procedencia de las réplicas 3D antes de publicarlas (estado «pública») | Por hacer |
| 10 | Retirar la excepción de credenciales de `CLAUDE.md` si ya no hace falta | Revisar al lanzar |

## Riesgos

- **El servidor es un punto único de fallo.** Por eso el respaldo de Cloudflare se mantiene hasta M7 más unas semanas.
- **Subida de la línea:** si el servidor está tras una conexión doméstica, las imágenes pesadas salen por Cloudflare (caché inmutable) y no por la subida directa.
- **El CI actual sigue siendo de GitHub**, que es gratuito; el despliegue es lo único que se vuelve propio.
- **Tiempo de operación:** cada servicio nuevo es algo que mantener; no se añade nada que no se use.
