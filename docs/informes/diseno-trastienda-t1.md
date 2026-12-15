# Diseño de la rebanada T1 de la Trastienda (entrada y auditoría)

15-12-2026 · Paso 0 de T1. Decisión con evidencia; alcance en `plan-trastienda-minima.md` §4.

## 1. Qué se pidió y qué cambió desde el plan

El plan del 11-12 proponía Better Auth con enlace mágico y passkey. Javi decidió después: **red privada** (solo Tailscale o LAN, nunca
expuesta a internet) y **correo + contraseña con una única cuenta de administrador creada por script**. Sin dominio ni correo
transaccional, el enlace mágico no es posible; passkeys y OAuth quedan para más adelante. No hay registro abierto en ningún caso.

## 2. Verificación (documentación oficial, 15-12-2026)

| Hecho | Fuente | Consecuencia |
|---|---|---|
| Better Auth en D1 se configura con el binding directo (`database: env.DB`); `migrate` por CLI no llega a D1; con el adaptador Drizzle hay que generar el esquema con su CLI y aplicarlo con el ORM. | better-auth.com/docs/concepts/database | Su esquema y sus migraciones competirían con las nuestras (`packages/db/migrations`, aditivas y con test). |
| La página de base de datos no documenta `node:sqlite`; los adaptadores son Kysely (SQLite/D1, PG, MySQL, MSSQL), Drizzle y Prisma. | idem | Nuestro servidor usa `BaseDeDatosNode` (`node:sqlite` detrás de `AlmacenDatos`, con forma de D1). Habría que escribir y mantener un adaptador Kysely o Drizzle propio sobre `AlmacenDatos`: más código que el que se evita. |
| Hash por defecto: **scrypt**, mínimo 8 caracteres; `emailAndPassword.password.hash/verify` es personalizable. | better-auth.com/docs/authentication/email-password | La política de 12 y de contraseñas triviales la pondríamos nosotros igualmente. |
| `node:crypto.scrypt` funciona en workerd con `nodejs_compat` (la web ya lo activa). | Comprobado con un test efímero en `@cloudflare/vitest-pool-workers` (scrypt N=16384 r=8 p=1, 42 ms), no incluido en el repo. | Un único hash para Node y Cloudflare, sin dependencias nuevas. |

## 3. Decisión: sesiones y verificación propias mínimas (plan B), sin dependencia nueva

Motivos, por orden de peso:

1. **No encaja limpio en ambos entornos.** El repo abstrae los datos con `AlmacenDatos` (ADR-0013). Better Auth necesitaría un adaptador a
   medida para esa interfaz en D1 y en Node, y su esquema autogenerado sale de nuestras migraciones.
2. **Superficie y cadena de suministro.** T1 solo necesita: una cuenta, correo + contraseña, sesiones y revocación. Better Auth trae
   plugins, OAuth, passkeys, etc. que no se usan y hay que vigilar. La política de `pnpm-workspace.yaml` (3 días, procedencia) se aplicaría
   a un paquete grande y a su árbol.
3. **Control del contrato de seguridad** (respuestas uniformes, bloqueo progresivo, auditoría en el mismo lote, `ip_hash` con sal diaria)
   con pruebas propias en Node y en workerd.
4. **Reversible:** las tablas son un subconjunto de lo que Better Auth espera (`user`, `session`); cuando lleguen passkeys y enlace mágico
   (con dominio y correo) se puede migrar con una migración aditiva y reabrir la decisión (disparador en el ADR-0014).

Lo que **no** hacemos a mano: criptografía propia. Solo primitivas estándar (`scrypt`, `HMAC-SHA-256`, `timingSafeEqual`, `SHA-256`, `getRandomValues`).

## 4. Diseño

**Paquete nuevo `@taller6mm/auth`** (TS puro sobre los contratos de `@taller6mm/platform`; solo `node:crypto`, que existe en Node y en
workerd con `nodejs_compat`; sin dependencias de terceros). Los archivos se importan con extensión `.ts` para que los scripts de Node
los ejecuten sin compilar, como `packages/platform`.

- `password.ts`: `scrypt$N$r$p$sal$hash` (sal de 16 bytes, clave de 32). Parámetros por defecto N=2^15, r=8, p=3 (32 MiB: alternativa
  equivalente de OWASP a N=2^17 que no revienta los 128 MiB de un isolate). Los parámetros van en el hash: se pueden subir sin romper
  las cuentas. Comparación con `timingSafeEqual`; si el usuario no existe se verifica contra un hash señuelo (mismo coste, misma respuesta).
- `politica.ts`: mínimo 12 y máximo 128 caracteres; rechaza contraseñas comunes, repeticiones y secuencias, el nombre del proyecto y la
  parte local del correo.
- `sesion.ts`: token de 32 bytes aleatorios; en la base solo se guarda su SHA-256. Caducidad absoluta 12 h e inactividad 2 h. Cookie
  `__Host-t6_sesion` (`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, sin `Domain`); solo en `http://localhost`/`127.0.0.1` se usa `t6_sesion` sin
  `Secure`. Cierre de sesión = borrado de la fila. Reiniciar la contraseña revoca todas las sesiones de la cuenta.
- `csrf.ts`: token = HMAC(secreto, enlace) donde el enlace es el hash de la sesión (o, antes de iniciar sesión, una cookie aleatoria
  `__Host-t6_csrf`). Se exige en toda mutación, además de la comprobación de `Origin`/`Sec-Fetch-Site` del middleware.
- `acceso.ts`: inicio de sesión. Límite por IP (el limitador de `platform`: SQLite en Node, memoria del isolate en Cloudflare) y bloqueo
  progresivo por cuenta (5 fallos seguidos → 1 min, doblando hasta 15 min). Siempre la misma respuesta y el mismo coste.
- `auditoria.ts`: escribe en `audit_log` (ULID, `ip_hash` = HMAC(secreto, día UTC | IP agrupada), `request_id`). En el inicio de sesión
  fallido se guarda el HMAC del correo intentado, nunca el correo ni la contraseña. La escritura de la sesión y la de la auditoría van
  en el mismo `batch`.
- `admin.ts`: crear o reiniciar el administrador (lo usa el script y las pruebas).

**Base `core`, migración `0006_trastienda_auth.sql` (aditiva):** `staff_users`, `staff_sessions` y `audit_log`, con disparadores
`BEFORE UPDATE` y `BEFORE DELETE` que abortan en `audit_log`. El test de cadena de suministro prohibía las palabras `UPDATE` y `DELETE`
en cualquier migración: se afina para admitir **solo** los disparadores de bloqueo (`CREATE TRIGGER … BEFORE UPDATE|DELETE ON … BEGIN SELECT RAISE(ABORT, …); END`),
que son protectores; cualquier otro uso sigue prohibido (con su propio test).

**Web (`apps/web`):** middleware con prefijo `/trastienda`: resuelve la sesión, deja `Astro.locals.usuario`, y a quien no tiene sesión le
responde igual en todas las rutas desconocidas o protegidas (redirección 303 a `/trastienda/entrar` para páginas y 404 uniforme para
`/trastienda/api/*` y rutas inexistentes, para no filtrar qué existe). Páginas: `/trastienda/entrar`, `/trastienda` («quién soy»),
`POST /trastienda/salir`, `GET /trastienda/api/yo`. Respuestas con `Cache-Control: no-store` y `X-Robots-Tag: noindex, nofollow` también
en producción; sin enlaces desde la web pública. Formularios HTML sin JavaScript de cliente (0 KB nuevos) y la CSP no cambia.

**Secreto:** `TRASTIENDA_SECRET` (≥ 32 caracteres), solo por variable de entorno (`wrangler secret` o variable del contenedor). Sin él o
con menos de 32 caracteres la trastienda **no arranca** (404 uniforme y aviso en el log). En local lo genera el arranque de las pruebas.
**Rotación:** cambiar el secreto invalida de golpe los tokens CSRF y los límites; las sesiones (hash SHA-256 aleatorio, no derivado del
secreto) siguen vigentes, así que para cortar sesiones se ejecuta el script con `--revocar-sesiones` o se reinicia la contraseña.

## 5. Límites conocidos

- `scrypt` en el plan gratuito de Workers (10 ms de CPU) no cabe: Cloudflare se usa solo para previews y pruebas (ADR-0013); la
  trastienda real corre en el servidor propio. Si se desplegase en Workers de pago bastaría con bajar N (los parámetros viajan en el hash).
- El bloqueo por cuenta permite que alguien con acceso a la red provoque un bloqueo temporal del administrador (máximo 15 min); es el
  precio de no confiar solo en la IP. Mitigación: acceso solo por red privada y aviso en la auditoría.
