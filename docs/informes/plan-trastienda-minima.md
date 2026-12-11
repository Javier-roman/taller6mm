# Plan de la Trastienda mínima (Fase 2): CRUD del catálogo con auditoría

11-12-2026 · **Borrador para el OK de Javi.** Nada de esto está aprobado ni empezado.

## 1. Objetivo y alcance

Que Javi (y luego otras personas de confianza) pueda **crear y corregir el catálogo sin tocar JSON ni SQL**, con cada cambio auditado.
Es lo último que pide la Fase 2 (docs/10). Solo catálogo: nada de mercado, comunidad ni moderación todavía.

**Dentro:** plataformas, réplicas, piezas, interfaces y relaciones, cotas (con fuente, confianza y fecha), metadatos de assets y su
estado de publicación, y un visor del registro de auditoría. **Fuera:** subida de ficheros pesados (siguen por pipeline), colas de
revisión de mercado, roles finos más allá de `staff` y `admin`.

## 2. Qué dicen ya los documentos

- `docs/07` §4: `/trastienda/*` con rol `staff` y **passkey o 2FA**; opcionalmente detrás de Cloudflare Access como segunda capa.
- `docs/07` §3.1: tabla `audit_log` prevista en `core`. Stack de autenticación: Better Auth (enlace mágico, Google, Discord, passkeys).
- ADR-0012: slugs estables como identificadores del catálogo; ADR-0011: nada de cotas sin fuente; el estado `publishable` de un asset
  exige revisión humana (docs/05 §5).
- La base `core` ya impone en SQL que toda cota lleve fuente o sea `NULL` con bandera: la trastienda **no debe poder saltarse eso**.

## 3. Diseño

**Autenticación y roles.** Better Auth sobre D1 (`core`), con migraciones aditivas. Alta de personal **solo por lista de permitidos**
(correo), nunca registro abierto. Inicio de sesión por enlace mágico y passkey; roles `staff` (edita) y `admin` (además cambia estados
de publicación y gestiona personal). Cookies `Secure`, `HttpOnly`, `SameSite=Lax`; CSRF en cada mutación; límite de ritmo en el inicio de sesión.

**Auditoría.** Tabla `audit_log` de solo añadir: `id` (ULID), `actor_id`, `accion`, `entidad`, `entidad_id`, `antes_json`, `despues_json`,
`cuando` (UTC), `ip_hash` (con sal diaria) y `request_id`. Cada escritura del catálogo y su fila de auditoría van en **el mismo lote de D1**,
y un disparador impide `UPDATE` y `DELETE` sobre la tabla. Sin borrados reales en el catálogo: `deleted_at` y restauración.

**Reglas que la interfaz y el servidor imponen a la vez** (Zod en el borde, CHECK en la base):
- una cota se guarda con fuente `https`, confianza y fecha de comprobación, o queda en `NULL` con su bandera;
- pasar un asset a «solo preview» o «pública» muestra la lista de procedencia (autor, licencia, atribución) y la pública exige rol `admin`;
- un slug publicado no se renombra (se crea alias y redirección);
- toda escritura reindexa la búsqueda de ese registro (FTS5).

**Interfaz.** Rutas `/trastienda/*` con `noindex`, sin caché pública y las cabeceras de seguridad de siempre; componentes de `/sistema`
(tablas, formularios, avisos); teclado completo y axe. Listas con filtro, ficha de edición, historial por registro y vista global de auditoría.

## 4. Rebanadas (cada una en su PR pequeño, con OK de Javi si es visual)

| # | Rebanada | Contenido | Revisión |
|---|---|---|---|
| T1 | Entrada y auditoría | Better Auth, lista de permitidos, roles, `audit_log` con disparador, cascarón `/trastienda` vacío con «quién soy» | `revisor-seguridad` |
| T2 | Lectura | Listas y fichas de lectura de las seis entidades, con historial | `critico-diseno` |
| T3 | Edición del catálogo | Crear y editar plataformas, piezas e interfaces; cotas con fuente obligatoria; baja lógica | `revisor-seguridad`, `revisor-fidelidad` |
| T4 | Réplicas y assets | Alta de réplicas, estado «solo preview» o «pública», lista de procedencia, atribución CC | `revisor-fidelidad` |
| T5 | Visor de auditoría y reindexado | Búsqueda en `audit_log`, reconstrucción del índice, exportación | `auditor-rendimiento` |

Orden recomendado: T1 → T2 → T3 → T4 → T5. Al acabar, informe de la Fase 2.

## 5. Decisiones que necesito de Javi

1. **Método de acceso del personal:** ¿enlace mágico + passkey con Better Auth (recomendado), o además **Cloudflare Access** como segunda capa
   (gratuito hasta 50 usuarios, añade un segundo inicio de sesión)?
2. **Quién entra al principio:** ¿solo tu correo, y se añade a más gente cuando haga falta?
3. **Secretos:** `BETTER_AUTH_SECRET` y el remitente de correo para los enlaces mágicos se crean con `wrangler secret`, y los ejecutas tú.
   El envío de correo necesita un servicio (Resend tiene plan gratuito): ¿lo damos de alta? (no cuesta, pero es un servicio nuevo.)
4. **Migraciones remotas:** cada migración aditiva a la base de preview requiere tu permiso explícito, como siempre.

## 6. Riesgos

- **Superficie de ataque nueva** (la primera con autenticación): por eso T1 va sola y con revisión de seguridad antes de añadir nada.
- **Fiabilidad del correo** para los enlaces mágicos en preview: mitigado con passkey y, en local, un inicio de sesión de desarrollo que no existe en producción.
- **Límites gratuitos de D1** (5 M filas leídas al día): el visor de auditoría pagina siempre en SQL.
- **Tiempo de CI:** unas 40 minutos por PR; conviene agrupar y no abrir PR diminutos.

## 7. Estimación

Unas cinco rebanadas de 1-2 días de agente cada una, con revisiones. La T1 es la que decide el ritmo, porque estrena la autenticación.
