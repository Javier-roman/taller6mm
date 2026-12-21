# Plan de la Trastienda mínima (Fase 2): CRUD del catálogo con auditoría

11-12-2026 · Actualizado el 15-12-2026: **T1 hecha** (rama `feat/t1-trastienda-entrada`). El método de acceso cambió: ver §3 y [ADR-0014](../adr/0014-trastienda-acceso-red-privada-y-contrasena.md). T2-T5, pendientes del OK de Javi.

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

**Autenticación y roles (decidido el 15-12-2026, ADR-0014).** Red privada (Tailscale o LAN) y **correo + contraseña** con una cuenta admin creada por
script (`pnpm trastienda:crear-admin`); sesiones propias mínimas sobre `core` (Node y D1) en vez de Better Auth (diseño en `diseno-trastienda-t1.md`).
Nunca registro abierto. Passkeys, enlace mágico y OAuth, más adelante con dominio y correo. Antes se planeaba enlace mágico y passkey; roles `staff` (edita) y `admin` (además cambia estados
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
| T1 ✅ | Entrada y auditoría | Correo + contraseña propios (scrypt), cuenta admin por script, roles, `audit_log` con disparadores, cascarón `/trastienda` con «quién soy» y cierre de sesión | `revisor-seguridad` |
| T2 ✅ | Lectura | Listas y fichas de lectura de las seis entidades, con historial | `critico-diseno` |
| T3a ✅ | Edición: interfaces y cotas | Crear, editar, dar de baja y restaurar interfaces; crear y editar cotas con fuente obligatoria | `revisor-seguridad`, `revisor-fidelidad` |
| T3b ✅ | Edición: plataformas y piezas | Crear y editar plataformas y piezas (reutiliza la infraestructura de T3a) | `revisor-seguridad`, `revisor-fidelidad` |
| T3 (original) | Edición del catálogo | Crear y editar plataformas, piezas e interfaces; cotas con fuente obligatoria; baja lógica | `revisor-seguridad`, `revisor-fidelidad` |
| T4 | Réplicas y assets | Alta de réplicas, estado «solo preview» o «pública», lista de procedencia, atribución CC | `revisor-fidelidad` |
| T5 | Visor de auditoría y reindexado | Búsqueda en `audit_log`, reconstrucción del índice, exportación | `auditor-rendimiento` |

**T2 (16-12-2026):** listas y fichas de solo lectura de las seis entidades (las «relaciones» son la unión de las cuatro tablas puente). Decisiones: no se audita la lectura (denegaciones ya se auditan, y una fila por visita gasta la cuota de escrituras sin ganar seguridad); freno de lectura de 120 por minuto y cuenta; la «publicación» de réplicas y piezas se deriva del mejor estado de sus activos y se muestra aparte del estado de la fuente; el historial solo expone quién, cuándo y acción. Contrato con T3: `audit_log.entidad` = `plataforma|replica|pieza|interfaz|relacion|cota` (`ENTIDAD_AUDITORIA`); el id de una relación en la auditoría es `tipo~origen~destino~rol`. Lista de contraseñas comunes de T1: no ampliada (sin fuente con licencia verificada por registro; queda para cuando haya más personal).

**T3a (16-12-2026):** infraestructura de escritura segura (`exigirEscritura`, CSRF y origen del middleware de T1, freno de 30 escrituras por minuto y cuenta que falla cerrado, Zod estricto con NFC y campos desconocidos rechazados, formularios que funcionan sin JS con PRG, concurrencia optimista por `version`) y su primer uso: interfaces (alta, edición, baja lógica, restauración) y cotas (alta, edición, «marcar sin dato»). Cada cambio y su fila de `audit_log` (antes/después) van en el mismo lote, condicionados a la misma versión. La búsqueda se reindexa con una marca `reindex_pending` escrita en la misma transacción y reintentable. Migración `core` 0007. Decisiones: la baja se bloquea mientras la interfaz tenga usos; el formulario de edición de cotas no admite `pending` (se usa «Marcar sin dato», que exige motivo); `CUERPO_MAX` sube a 32 KB. **Queda para T3b:** plataformas y piezas (alta, edición, baja); reutilizar `procesar`, `Escritor` y los formularios. Cotas de otras entidades, relaciones, réplicas y estados de publicación siguen en T4; visor de auditoría y reindexado total en T5.

**T3b (21-12-2026):** plataformas y piezas (la tabla `parts`; `part_families` no se abre) con alta, edición, baja lógica con «Deshacer» y restauración, reutilizando `procesar`, `Escritor` y la auditoría de T3a. Migración `core` 0008 (aditiva: `version`, `updated_at`, `deleted_at` en `platforms` y `parts`). Integridad en la misma transacción: no se da de baja una plataforma con réplicas o relaciones vivas ni una pieza con relaciones, poses o modelos; el aviso enlaza a la lista filtrada (`relaciones?plataforma=`, `relaciones?pieza=`, `replicas?plataforma=`, `piezas?pose=`). `packages/db/src/trastienda-integridad.ts` (`extremoVivo`, `comprobarExtremos`) queda como función reutilizable y con test para que **T3c** compruebe los extremos de las relaciones nuevas. Restaurar vuelve a validar familia, pozo, marca y familia de pieza. Las consultas públicas ignoran lo dado de baja. Se corrige un fallo de T3a: el filtro `baja` de las listas se ignoraba en silencio. **Queda para T3c:** relaciones editables (interfaces de plataforma, marcas de plataforma, interfaces de pieza). **T4:** réplicas, modelos, publicación y procedencia. **T5:** visor global de auditoría y reindexado total.

Orden recomendado: T1 → T2 → T3 → T4 → T5. Al acabar, informe de la Fase 2.

## 5. Decisiones que necesito de Javi

1. ~~**Método de acceso del personal**~~ **Decidido (15-12-2026):** red privada + correo/contraseña; sin Cloudflare Access ahora (ADR-0014).
2. ~~**Quién entra al principio**~~ **Decidido:** solo la cuenta admin que crea Javi con el script.
3. ~~**Secretos**~~ **Cambiado:** `TRASTIENDA_SECRET` (variable del servicio; runbook `docs/runbooks/trastienda-acceso.md`); sin servicio de correo.
4. **Migraciones remotas (siguen pendientes):** cada migración aditiva a la base de preview requiere tu permiso explícito, como siempre.

## 6. Riesgos

- **Superficie de ataque nueva** (la primera con autenticación): por eso T1 va sola y con revisión de seguridad antes de añadir nada.
- **Fiabilidad del correo** para los enlaces mágicos en preview: mitigado con passkey y, en local, un inicio de sesión de desarrollo que no existe en producción.
- **Límites gratuitos de D1** (5 M filas leídas al día): el visor de auditoría pagina siempre en SQL.
- **Tiempo de CI:** unas 40 minutos por PR; conviene agrupar y no abrir PR diminutos.

## 7. Estimación

Unas cinco rebanadas de 1-2 días de agente cada una, con revisiones. La T1 es la que decide el ritmo, porque estrena la autenticación.
