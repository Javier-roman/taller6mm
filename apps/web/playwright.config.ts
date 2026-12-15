// E2E de la web contra la build servida en workerd (scripts/serve-web.mjs) con D1 local.
// Modos alternativos (ADR-0013, M2): E2E_TARGET=node prueba el servidor Node (requiere `pnpm --filter @taller6mm/web
// build:node` antes; el script prepara SQLite en .datos/web); E2E_BASE_URL=http://host:puerto prueba un servidor ya en
// marcha (p. ej. el contenedor) sin lanzar ninguno.
// Móvil (390 px) y escritorio (1440 px), como pide CLAUDE.md.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Trastienda (T1): credenciales y secreto GENERADOS en cada ejecución (nada fijo en el repo). El proceso principal evalúa esta
// configuración antes de lanzar el servidor y los trabajadores, que heredan el entorno. Con E2E_BASE_URL (servidor ya en marcha)
// no se conocen las cuentas del servidor: las pruebas de la Trastienda se saltan salvo que se pasen E2E_ADMIN_EMAIL/PASSWORD.
const entornoE2E = process.env;
entornoE2E['E2E_TRASTIENDA_EXTERNA'] = entornoE2E['E2E_BASE_URL'] && !entornoE2E['E2E_ADMIN_PASSWORD'] ? '1' : '';
entornoE2E['E2E_ADMIN_EMAIL'] ??= `admin-${randomBytes(4).toString('hex')}@ejemplo.test`;
entornoE2E['E2E_ADMIN_PASSWORD'] ??= `Tx-${randomBytes(18).toString('base64url')}`;
entornoE2E['TRASTIENDA_SECRET'] ??= randomBytes(32).toString('base64url');
// Node: el servidor confía en el proxy local para leer la IP simulada de cada prueba (X-Forwarded-For).
entornoE2E['E2E_TRUSTED_PROXIES'] ??= '127.0.0.1';

// E2E_PORT permite varias copias del repo (worktrees) sin que una reutilice el servidor de otra.
const { CI, CLAUDE_CODE_REMOTE, E2E_BASE_URL, E2E_PORT, E2E_TARGET, PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } = process.env;
const PORT = Number(E2E_PORT ?? 4321);
// En la nube de Claude Code hay un Chromium preinstalado (otra revisión que la de @playwright/test).
const cloudChromium =
  CLAUDE_CODE_REMOTE === 'true' && existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const executablePath = PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? cloudChromium;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    {
      name: 'movil-390',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: false,
        // IP propia por proyecto: el límite de ritmo de /buscar cuenta por cliente (en Cloudflare la fija el borde).
        extraHTTPHeaders: { 'cf-connecting-ip': '198.51.100.1', 'x-forwarded-for': '198.51.100.1' },
      },
    },
    {
      name: 'escritorio-1440',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'cf-connecting-ip': '198.51.100.2', 'x-forwarded-for': '198.51.100.2' },
      },
    },
  ],
  // Con E2E_BASE_URL no se lanza nada: el servidor ya está en marcha.
  ...(E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command:
            E2E_TARGET === 'node'
              ? `node ../../scripts/web-node.mjs e2e ${PORT}`
              : `node ../../scripts/serve-web.mjs ${PORT}`,
          url: `http://127.0.0.1:${PORT}/`,
          reuseExistingServer: !CI,
          timeout: 120_000,
          stdout: 'ignore' as const,
          stderr: 'pipe' as const,
        },
      }),
});
