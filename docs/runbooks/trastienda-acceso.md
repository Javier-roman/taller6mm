# Runbook · Acceso a la Trastienda (crear el admin, cambiar la contraseña, rotar el secreto)

> Para Javi. La Trastienda (`/trastienda`) solo se alcanza por red privada (Tailscale o LAN). Decisión y motivos: [ADR-0014](../adr/0014-trastienda-acceso-red-privada-y-contrasena.md).
> Claude Code **no ejecuta** estos pasos con credenciales reales: los haces tú, en una terminal normal (no «Ejecutar como administrador»).

## 1. El secreto de la Trastienda (`TRASTIENDA_SECRET`)
Es una cadena aleatoria de al menos 32 caracteres que firma los tokens CSRF y calcula los hashes de IP y de correo de la auditoría. **Sin él, `/trastienda`
responde 404** (y el servidor avisa en el log). Vive solo como variable de entorno del servicio, nunca en el repositorio.

Generar uno (cópialo directo al gestor de secretos o al fichero de variables del compose, que está ignorado por git):
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```
- **Servidor propio (Node, compose):** variable `TRASTIENDA_SECRET` del servicio `web` (ver `infra/servidor-web/`).
- **Cloudflare:** la Trastienda **no existe** en preview ni producción de Cloudflare (solo en el entorno `local` de las pruebas): el limitador por isolate no frena la fuerza bruta y scrypt no cabe en la CPU del plan gratuito. No pongas el secreto allí.
- **Red privada:** además, en el compose pon `TRASTIENDA_HOSTS` con la IP de Tailscale o de la LAN desde la que entras; por el dominio público o el túnel, Caddy responde 404 a `/trastienda*`.
- **Local:** `TRASTIENDA_SECRET=… pnpm web:node` (el e2e genera uno por ejecución).

## 2. Crear el administrador (primera vez)
Con la base `core` migrada (`pnpm web:node:preparar`), en el equipo donde vive `DATA_DIR`:
```powershell
pnpm trastienda:crear-admin
```
Te pide el correo y la contraseña (esta, **sin eco**, dos veces). Reglas: mínimo 12 caracteres, máximo 128, no triviales (nada de «password1234», secuencias
ni tu propio correo). Un gestor de contraseñas con una frase larga aleatoria es lo ideal. El script **no imprime, guarda ni deja en el historial** ni el
correo ni la contraseña, y no tiene valores por defecto. Con otra carpeta de datos: `pnpm trastienda:crear-admin --datos <carpeta>`.

Para automatizarlo (p. ej. dentro del contenedor), pasa los valores por variables de entorno del proceso, no por argumentos:
`TRASTIENDA_ADMIN_EMAIL` y `TRASTIENDA_ADMIN_PASSWORD`. No las dejes en ningún fichero.

## 3. Cambiar la contraseña (o recuperarla si la pierdes)
Vuelve a ejecutar `pnpm trastienda:crear-admin` con el **mismo correo**: reinicia la contraseña, quita cualquier bloqueo y **cierra todas las sesiones** abiertas. Queda anotado en la auditoría (`admin.reiniciado`).

## 4. Cerrar todas las sesiones sin cambiar la contraseña
Si sospechas de una cookie robada: `pnpm trastienda:crear-admin --revocar-sesiones` (solo pide el correo). Queda anotado (`admin.sesiones_revocadas`).

## 5. Rotar `TRASTIENDA_SECRET`
Cuándo: cada año, o de inmediato si crees que se filtró. Pasos:
1. Genera un secreto nuevo (§1) y ponlo en el servicio; reinícialo.
2. Efecto: los formularios abiertos tendrán que recargarse (su token CSRF deja de valer) y cambia la «sal» de los hashes de IP y de correo de la auditoría. **Las sesiones abiertas siguen valiendo** (no dependen del secreto).
3. Si la rotación es por filtración, añade `pnpm trastienda:crear-admin --revocar-sesiones` y cambia también la contraseña (§3).
4. Los `ip_hash` y los hashes de correo de la auditoría anteriores ya no se pueden comparar con los nuevos: es lo esperado.

## 6. Si te bloqueas
Tras 5 fallos seguidos la cuenta se bloquea 1 minuto, y se duplica (2, 4, 8) hasta 15 minutos. Además hay un límite de 10 intentos por IP y 15 minutos.
Espera, o reinicia la contraseña con el script (§3), que quita el bloqueo.

## 7. Qué mirar en la auditoría
Tabla `audit_log` (solo añadir: ni `UPDATE`, ni `DELETE` de filas de menos de 400 días). Acciones de T1: `sesion.inicio`, `sesion.fallida` (con hash del correo, nunca el correo ni la contraseña),
`sesion.limite`, `sesion.cierre`, `admin.creado`, `admin.reiniciado`, `admin.sesiones_revocadas` y `acceso.denegado` (con tope por IP para que nadie la infle).
`ip_hash` lleva la sal del día (no se puede enlazar un cliente entre días). El visor llega en T5.
