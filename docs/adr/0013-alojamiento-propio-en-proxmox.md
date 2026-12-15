# ADR-0013 · Alojamiento propio en el servidor Proxmox de Javi

- **Estado:** Propuesta (11-12-2026). Pendiente del OK de Javi sobre los puntos de la sección «Decisiones abiertas».
- **Modifica:** ADR-0001 (stack de plataforma) y ADR-0008 (entornos). Los demás apartados de ambos siguen vigentes.

## Estado de M1 (capa de plataforma, 15-12-2026)

La decisión sigue en **Propuesta**; M1 no depende de ella porque no cambia el despliegue actual. Hecho en la rama `feat/m1-capa-plataforma`:
paquete `@taller6mm/platform` con las interfaces `AlmacenDatos` (forma de D1), `AlmacenObjetos`, `Cola` y `Reloj`; implementación de
Cloudflare (D1 tal cual, R2 y Queues por adaptador) y de Node (`node:sqlite`, sistema de ficheros, cola en tabla); una misma batería
de pruebas contra ambas, y las consultas del catálogo (43 pruebas) ejecutadas también sobre SQLite con las migraciones y semillas reales.
Detalle y pendientes en `docs/informes/plan-migracion-servidor.md` (sección «Estado de M1»).

## Estado de M2 (adaptador Node y contenedor, 15-12-2026)

Hecho en `feat/m2-adaptador-node` (apilada sobre M1, sin desplegar): la web se compila para Node con `TALLER6MM_TARGET=node`, hay `apps/web/Dockerfile`,
un servicio `web` en `infra/servidor-web/compose.yaml` y el e2e corre contra el servidor Node y el contenedor. Cloudflare sigue siendo el destino por
defecto y no cambia. Detalle, resultados y riesgos en `docs/informes/plan-migracion-servidor.md` (sección «Estado de M2»).

## Contexto

Javi dispone de un servidor Proxmox propio, potente, con capacidad de sobra para una web exigente y para servir al público. La idea es
**alojar todo ahí y pagar solo el dominio**. El stack actual (ADR-0001) usa Cloudflare Workers, D1, R2, Queues, Cron, Durable Objects y
Turnstile en planes gratuitos: también cuesta ~0 €, pero ata el producto a un proveedor y a sus límites (5 M de filas leídas al día en D1,
10 ms de CPU por invocación, 3 MiB por Worker). Además, el servidor da algo que Cloudflare no da: **GPU y CPU para el pipeline de assets,
la ingesta y los renders en el mismo sitio**, y control total de los datos (RGPD).

## Decisión

Alojar la aplicación completa en una máquina virtual del Proxmox de Javi, **manteniendo Cloudflare solo como entrada gratuita**:
DNS, proxy/CDN, Tunnel y Turnstile. Eso no rompe «pagar solo el dominio» y resuelve lo que más preocupa de autoalojar: no se abren puertos,
no se expone la IP, hay TLS y mitigación de ataques sin coste.

Arquitectura objetivo (una VM de producción, otra de preview/desarrollo, separadas por el cortafuegos de Proxmox):

| Hoy (Cloudflare) | En el servidor |
|---|---|
| Workers (Astro con adaptador de Cloudflare) | Astro con adaptador **Node** detrás de Caddy, en contenedor |
| D1 (SQLite gestionado), FTS5 | **SQLite** (mismo dialecto, mismo Drizzle y mismo FTS5) con copia continua (Litestream) a almacenamiento externo; Postgres solo si SQLite se queda corto |
| R2 | Sistema de ficheros o **MinIO** servido por Caddy, con la misma lista de rutas permitidas y caché inmutable; Cloudflare lo cachea en el borde |
| Queues y Cron | Cola en base de datos o Redis (BullMQ) y temporizadores de systemd |
| Durable Objects (contadores, límites) | Redis o tabla SQLite |
| Turnstile, Better Auth, Resend | Sin cambios (funcionan en cualquier servidor) |
| Previews por PR | Contenedores efímeros en subdominios detrás de Cloudflare Access |

Se conserva la regla de «datos y red separados por entorno» del ADR-0008: producción en su propia VM y con sus propios secretos.

## Consecuencias

**A favor:** sin límites de plan, sin preocuparnos por la cuota diaria de D1; mismo sitio para web, ingesta, pipeline y GPU; datos bajo control
propio; el configurador embebible para tiendas (visión de producto) no depende de un proveedor.

**En contra, y cómo se mitiga:**
- **Disponibilidad:** un corte de luz o de internet tumba la web. Mitigación: SAI, VM con arranque automático, página de estado externa y,
  mientras no madure, **mantener el despliegue de Cloudflare como respaldo** hasta que el autoalojado lleve semanas estable.
- **Seguridad:** el parcheo y la defensa pasan a ser nuestros. Mitigación: sin puertos abiertos (Tunnel), actualizaciones automáticas,
  cortafuegos de Proxmox por VM, SSH solo con clave, secretos fuera del repositorio, revisión del `revisor-seguridad` antes de abrir al público.
- **Operación:** copias de seguridad probadas, monitorización y runbooks. Mitigación: Uptime Kuma, restic o Litestream a un destino externo gratuito
  y un runbook de restauración ensayado.
- **Coste oculto:** electricidad y tu tiempo; no es 0 € real, pero no hay factura recurrente.

## Alternativas consideradas
1. **Quedarse en Cloudflare** (estado actual): sin operación, pero con límites y dependencia.
2. **Hosting en la nube de pago:** descartado por el criterio de coste.
3. **Mixto** (web en Cloudflare, ingesta y GPU en el servidor): sigue siendo el plan de transición y el respaldo.

## Decisiones abiertas (necesito el OK de Javi)
1. ¿Se mantiene **Cloudflare delante** (gratis) o quieres exponer el servidor directamente? Recomendado: Cloudflare delante con Tunnel.
2. ¿SAI y conexión estable en el sitio donde está el servidor? ¿Subida de la línea?
3. Destino **externo** de las copias (por ejemplo R2 gratuito de 10 GB o un disco aparte en otra ubicación).
4. Quién crea la VM (Ubuntu Server 24.04 LTS, 4 vCPU, 8 GB, 100 GB) y cómo me das acceso por SSH (clave dedicada, usuario sin privilegios, con permiso expreso por uso).
