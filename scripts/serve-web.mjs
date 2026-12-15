#!/usr/bin/env node
// Sirve la build de apps/web en workerd para los e2e y Lighthouse: aplica las migraciones locales
// y arranca `wrangler dev` sobre la configuración que genera Astro (la misma que `wrangler deploy`).
// Requiere `pnpm build` antes. Uso: node scripts/serve-web.mjs [puerto]
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ejecutarArchivo, migrate, persistTo, seed } from './db.mjs';
import { sembrarCuentasD1 } from './e2e-trastienda.mjs';
import { bin, quietEnv, root } from './run.mjs';

const port = process.argv[2] ?? '4321';
const webDir = path.join(root, 'apps', 'web');

// Las fichas y la búsqueda (C3) necesitan el catálogo de demostración (is_demo): se siembra tras migrar.
// La semilla borra y reinserta solo lo is_demo, así que repetirla es inocuo.
if (migrate() !== 0 || seed() !== 0) process.exit(1);

// E2E de la Trastienda: las cuentas (con contraseñas generadas por Playwright) entran por un SQL temporal que se borra al acabar.
const { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, TRASTIENDA_SECRET } = process.env;
if (
  E2E_ADMIN_EMAIL &&
  E2E_ADMIN_PASSWORD &&
  (await sembrarCuentasD1(E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, ejecutarArchivo)) !== 0
)
  process.exit(1);

const child = spawn(
  process.execPath,
  [
    bin('wrangler', 'bin/wrangler.js', webDir),
    'dev',
    '--ip',
    '127.0.0.1',
    '--port',
    port,
    '--persist-to',
    persistTo,
    ...(TRASTIENDA_SECRET ? ['--var', `TRASTIENDA_SECRET:${TRASTIENDA_SECRET}`] : []),
  ],
  { cwd: webDir, stdio: 'inherit', env: quietEnv },
);
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    try {
      child.kill(process.platform === 'win32' ? 'SIGTERM' : signal);
    } catch {
      // El proceso ya terminó.
    }
  });
}
