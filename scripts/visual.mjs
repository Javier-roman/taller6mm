#!/usr/bin/env node
// Regresión visual (S4, docs/08 §2): arranca la build en workerd en el anfitrión y pasa las pruebas de
// apps/web/e2e-visual dentro de la imagen oficial de Playwright (Linux, misma versión que el repo y fijada por
// digest). Así las líneas base valen igual en el equipo de Javi (Windows) y en el CI (ubuntu).
//   node scripts/visual.mjs             compara con las líneas base (falla si el aspecto cambió)
//   node scripts/visual.mjs --update    regenera las líneas base (revisa el diff de los PNG antes del commit)
// Requiere Docker en marcha y `pnpm build` hecho.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { quietEnv, root } from './run.mjs';

// Al subir @playwright/test, cambia el tag y el digest (docker buildx imagetools inspect <tag>).
const IMAGEN =
  'mcr.microsoft.com/playwright:v1.64.1-noble@sha256:2f05f8a734509a7b3f26a912639488ee08f58a7b292d14d62271bcff9038768f';

const webDir = path.join(root, 'apps', 'web');
const visualDir = path.join(webDir, 'e2e-visual');
const resultados = path.join(webDir, 'vr-resultados');
const actualizar = process.argv.includes('--update');
const fallar = (mensaje) => {
  console.error(`vr: ${mensaje}`);
  process.exit(1);
};

// 1. La versión de la imagen tiene que ser la del repo (los navegadores van dentro de la imagen).
const require = createRequire(path.join(webDir, 'package.json'));
const paqueteTest = path.dirname(realpathSync(require.resolve('@playwright/test/package.json')));
const version = JSON.parse(readFileSync(path.join(paqueteTest, 'package.json'), 'utf8')).version;
if (!IMAGEN.includes(`:v${version}-`)) {
  fallar(`@playwright/test es ${version} y la imagen fijada es otra: actualiza IMAGEN en scripts/visual.mjs.`);
}
if (!existsSync(path.join(webDir, 'dist'))) fallar('falta la build: ejecuta `pnpm build` antes.');
if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0)
  fallar('Docker no responde: arranca Docker Desktop.');

// Los paquetes de Playwright son JS puro: se montan de solo lectura desde el almacén de pnpm (ya verificados por
// el lockfile) en vez de instalar nada en el contenedor. En Windows hay que resolver los enlaces antes de montar.
const real = (nombre, desde) =>
  path.dirname(realpathSync(createRequire(path.join(desde, 'x.js')).resolve(`${nombre}/package.json`)));
const playwright = real('playwright', paqueteTest);
const core = real('playwright-core', playwright);

// 2. Servidor en un puerto libre (Playwright reutilizaría uno abierto y compararíamos otra build).
const puerto = await new Promise((resolve, reject) => {
  const s = createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});
const servidor = spawn(process.execPath, [path.join(root, 'scripts', 'serve-web.mjs'), String(puerto)], {
  cwd: root,
  stdio: ['ignore', 'ignore', 'inherit'],
  env: quietEnv,
  detached: process.platform !== 'win32',
});
const parar = () => {
  if (servidor.exitCode !== null || !servidor.pid) return;
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-servidor.pid, 'SIGTERM');
    } catch {
      // Ya terminó.
    }
  }
};
process.on('exit', parar);
for (const señal of ['SIGINT', 'SIGTERM']) process.on(señal, () => process.exit(130));

const listo = async () => {
  const limite = Date.now() + 120_000;
  while (Date.now() < limite) {
    try {
      if ((await fetch(`http://127.0.0.1:${puerto}/`)).ok) return;
    } catch {
      // Aún arrancando.
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  fallar('el servidor no arrancó en 120 s.');
};
await listo();

// 3. Pruebas en la imagen. En Linux (CI) el contenedor comparte la red para llegar al 127.0.0.1 del anfitrión;
// en Docker Desktop se llega por host.docker.internal.
mkdirSync(resultados, { recursive: true });
const enLinux = process.platform === 'linux';
const montar = (origen, destino, ro) => [
  '--mount',
  `type=bind,source=${origen},target=${destino}${ro ? ',readonly' : ''}`,
];
const args = [
  'run',
  '--rm',
  '--init',
  '--ipc=host',
  ...(enLinux ? ['--network=host'] : ['--add-host=host.docker.internal:host-gateway']),
  '-e',
  `VR_BASE_URL=http://${enLinux ? '127.0.0.1' : 'host.docker.internal'}:${puerto}`,
  '-e',
  'VR_OUT=/w/resultados',
  '-e',
  'CI=1',
  ...montar(paqueteTest, '/w/node_modules/@playwright/test', true),
  ...montar(playwright, '/w/node_modules/playwright', true),
  ...montar(core, '/w/node_modules/playwright-core', true),
  ...montar(visualDir, '/w/e2e-visual', false),
  ...montar(resultados, '/w/resultados', false),
  '-w',
  '/w/e2e-visual',
  IMAGEN,
  'node',
  '/w/node_modules/@playwright/test/cli.js',
  'test',
  '-c',
  'playwright.config.ts',
  ...(actualizar ? ['--update-snapshots'] : []),
];
const r = spawnSync('docker', args, { stdio: 'inherit', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
parar();
if ((r.status ?? 1) !== 0 && !actualizar) {
  console.error(
    `\nvr: el aspecto cambió. Informe: pnpm --filter @taller6mm/web exec playwright show-report vr-resultados/informe`,
  );
  console.error('vr: si el cambio es intencionado, `pnpm vr:actualizar` y revisa los PNG nuevos antes del commit.');
}
process.exit(r.status ?? 1);
