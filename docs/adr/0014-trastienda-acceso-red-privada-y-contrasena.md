# ADR-0014 · Acceso a la Trastienda: red privada y correo + contraseña propios

- **Estado**: Aceptada (15-12-2026). Decisión de Javi sobre el método de acceso; implementación en T1.
- **Fecha**: 2026-12-15
- **Decisores**: Javi (+ Claude Code)
- **Modifica**: `docs/07` §4 (Trastienda con passkey o 2FA y Cloudflare Access opcional) y el plan de la Trastienda mínima §3 y §5
  (Better Auth, enlace mágico y passkey). El resto del plan sigue vigente.

## Contexto
La Trastienda (edición del catálogo, auditoría) es la primera superficie con autenticación. El plan del 11-12 proponía Better Auth con enlace
mágico y passkey, opcionalmente tras Cloudflare Access. Desde entonces (ADR-0013) la web corre en el servidor propio de Javi y no hay dominio
ni correo transaccional. Javi quiere que la Trastienda no esté nunca expuesta a internet y que entre una sola persona, con una cuenta creada por él.

## Decisión
1. **Red privada.** `/trastienda` solo es alcanzable por Tailscale o la LAN; no se publica por el túnel ni por el dominio público. Lo hace cumplir Caddy (`TRASTIENDA_HOSTS`: 404 en `/trastienda*` para cualquier otro host) y la web: en Cloudflare (preview o producción) la Trastienda no existe, aunque se ponga el secreto. La
   protección de red es la primera capa; la autenticación de la aplicación sigue activa (defensa en profundidad), porque la red privada
   no sustituye a la identidad ni a la auditoría.
2. **Correo + contraseña**, con **una cuenta de administrador creada por un script** (`pnpm trastienda:crear-admin`). No hay registro abierto
   ni «he olvidado mi contraseña»: reiniciarla es volver a ejecutar el script en el servidor. Roles `staff` y `admin`.
3. **Sesiones y verificación propias mínimas** (scrypt de `node:crypto`, sesiones con hash en base, CSRF sin estado, límite de ritmo y bloqueo
   progresivo, auditoría de solo añadir), en el paquete `@taller6mm/auth`, sin dependencia nueva. Detalle y verificación en
   `docs/informes/diseno-trastienda-t1.md`.
4. Passkeys, enlace mágico y OAuth quedan **para más adelante**, cuando haya dominio y correo.

## Alternativas consideradas
| Opción | Pros | Contras | Por qué no (ahora) |
|---|---|---|---|
| Better Auth (correo + contraseña) | Librería conocida; passkeys y OAuth listos para el futuro | Sin adaptador documentado para `node:sqlite`; su esquema y sus migraciones compiten con las nuestras; arrastra plugins que no usamos | Plan B más pequeño y verificable en ambos entornos; se reabre con passkeys |
| Cloudflare Access (Zero Trust) | Segunda capa gestionada, gratuita hasta 50 usuarios | Exige que la Trastienda sea alcanzable desde internet y un dominio en Cloudflare; añade otro inicio de sesión; dependencia de un tercero para algo que la red privada ya resuelve | La Trastienda no va a estar en internet; sin dominio no hay política que aplicar |
| Solo red privada, sin login | Cero código | Sin identidad ni auditoría («quién cambió esto»); cualquiera en la red (o un dispositivo comprometido) edita el catálogo | La auditoría por persona es un requisito (plan §3) |
| Enlace mágico por correo | Sin contraseñas | Necesita un servicio de correo (Resend, de terceros) y dominio | Sin dominio ni correo; regla de no contratar servicios sin preguntar |

## Consecuencias
- **Positivas**: superficie mínima (red privada + login con freno + auditoría); 0 KB de JavaScript de cliente nuevo; mismo comportamiento en
  Node y en Cloudflare (workerd); sin servicios de terceros ni coste.
- **Negativas**: no hay recuperación de contraseña (se reinicia con el script en el servidor); un atacante con acceso a la red puede provocar
  un bloqueo temporal de la cuenta (el bloqueo progresivo llega a 15 min; el límite por correo es de 30 intentos cada 15 min, más holgado que el de IP, así que una sola IP no puede mantener fuera al admin indefinidamente); scrypt no cabe en el plan gratuito de Workers (10 ms de CPU), así que la Trastienda real vive
  en el servidor propio.
- **Trabajo**: T2-T5 se construyen sobre `Astro.locals.usuario` y `audit_log`; las escrituras del catálogo meterán su fila de auditoría en el mismo `batch`.
- **Riesgo abierto**: que la VM solo escuche en Tailscale/LAN y que `TRASTIENDA_HOSTS` apunte a esa IP se verifica en el despliegue (M4), no en esta rebanada.
  Con un solo factor, la red privada hace de segundo factor: si deja de existir, hay que añadir passkey o 2FA antes de exponerla (disparador de revisión).
- **Auditoría**: `audit_log` solo permite borrar filas de más de 400 días (retención RGPD).

## Validación
Pruebas de `@taller6mm/auth` en Node y en workerd; e2e de la Trastienda contra Cloudflare local y Node (acceso sin sesión, CSRF, bloqueo, límite de
ritmo, revocación al cerrar sesión, cabeceras, axe); revisión de seguridad de T1.

## Disparadores de revisión
Dominio y correo disponibles (passkeys, enlace mágico); más de una persona en el personal; necesidad de exponer la Trastienda fuera de la red
privada (entonces, Cloudflare Access o un proxy con identidad); una vulnerabilidad en el diseño de sesiones propias.
