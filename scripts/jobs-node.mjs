#!/usr/bin/env node
// El proceso `jobs` (cron, cola e API interna de ingesta) como servidor Node (ADR-0013, M3c), multiplataforma y sin shell.
// Los datos viven en .datos/web (ignorado por git), junto a las bases de la web: jobs.sqlite.
//   node scripts/jobs-node.mjs servir [puerto]      arranca el proceso desde el código fuente (Node 26 ejecuta TypeScript); `pnpm jobs:node`
//   node scripts/jobs-node.mjs build                compila a apps/jobs/dist-node/node.mjs (lo que lleva la imagen)
//   node scripts/jobs-node.mjs contenedor [puerto]  construye la imagen apps/jobs/Dockerfile y la arranca en local (`pnpm jobs:contenedor`)
// La clave HMAC de la API interna se toma de INGEST_SECRET (≥ 32 caracteres); sin ella, /internal/ingest responde 503.
// Con ENVIRONMENT=local se admite JOBS_RELOJ_FACTOR para acelerar el reloj de la cola y del cron. Solo local: no toca nada remoto.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bin, node, quietEnv, root } from './run.mjs';

const jobsDir = path.join(root, 'apps', 'jobs');
export const datosPorDefecto = path.join(root, '.datos', 'web');

function build() {
  return node(bin('vite', 'bin/vite.js', jobsDir), ['build', '-c', 'vite.node.config.ts'], {
    cwd: jobsDir,
    env: quietEnv,
  });
}

function servir(puerto, datos) {
  mkdirSync(datos, { recursive: true });
  const hijo = spawn(process.execPath, [path.join(jobsDir, 'src', 'servidor', 'node.ts')], {
    cwd: jobsDir,
    stdio: 'inherit',
    env: {
      ...quietEnv,
      PORT: String(puerto),
      HOST: '127.0.0.1',
      DATA_DIR: datos,
      ENVIRONMENT: process.env.ENVIRONMENT ?? 'local',
    },
  });
  hijo.on('exit', (code) => process.exit(code ?? 0));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill('SIGTERM'));
}

function contenedor(puerto, datos) {
  const docker = (args) => spawnSync('docker', args, { cwd: root, stdio: 'inherit' });
  const r = docker(['build', '-f', 'apps/jobs/Dockerfile', '-t', 'taller6mm-jobs:local', '.']);
  if (r.status !== 0) return r.status ?? 1;
  mkdirSync(datos, { recursive: true });
  return (
    docker([
      'run',
      '--rm',
      '--name',
      'taller6mm-jobs-local',
      '--read-only',
      '--tmpfs',
      '/tmp',
      '--cap-drop',
      'ALL',
      '--security-opt',
      'no-new-privileges:true',
      '-p',
      `127.0.0.1:${puerto}:8081`,
      '-v',
      `${datos}:/datos`,
      '-e',
      `ENVIRONMENT=${process.env.ENVIRONMENT ?? 'local'}`,
      '-e',
      'INGEST_SECRET', // sin valor: Docker lo hereda del entorno, no aparece en la línea de órdenes
      'taller6mm-jobs:local',
    ]).status ?? 1
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [orden, ...resto] = process.argv.slice(2);
  const datos = path.resolve(process.env.DATA_DIR ?? datosPorDefecto);
  const puerto = Number(resto.find((a) => /^\d+$/.test(a)) ?? process.env.PORT ?? 8081);
  const comandos = { build, servir: () => servir(puerto, datos), contenedor: () => contenedor(puerto, datos) };
  if (!comandos[orden]) {
    console.error('Uso: node scripts/jobs-node.mjs <servir|build|contenedor> [puerto]');
    process.exit(2);
  }
  const codigo = comandos[orden]();
  if (codigo !== undefined) process.exit(codigo);
}
