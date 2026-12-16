#!/usr/bin/env node
// La web como servidor Node (ADR-0013, M2), multiplataforma y sin shell. Por defecto los datos viven en .datos/web
// (ignorado por git): core.sqlite, mercado.sqlite, busqueda.sqlite y objetos/.
//   node scripts/web-node.mjs build              build de Astro para Node (apps/web/dist-node) y compilación del servidor
//   node scripts/web-node.mjs preparar [--semilla] [--objetos]   migra las tres bases; con --semilla, el catálogo is_demo;
//                                                con --objetos, vuelca vistas y modelos (si están los binarios).
//                                                Repetible: lo ya aplicado no se toca y la semilla sustituye solo lo is_demo.
//   node scripts/web-node.mjs objetos            solo vuelca a <datos>/objetos las vistas de La Armería y los modelos de réplica
//                                                (`pnpm web:node:objetos`); idempotente, solo lectura del repo y sin red
//   node scripts/web-node.mjs servir [puerto]    arranca el servidor ya compilado (ENVIRONMENT=local salvo que se fije otro)
//   node scripts/web-node.mjs todo [puerto]      build + preparar --semilla --objetos + servir  (`pnpm web:node`)
//   node scripts/web-node.mjs e2e [puerto]      preparar --semilla --objetos + servir, sin compilar (lo usa Playwright con E2E_TARGET=node)
//   node scripts/web-node.mjs contenedor [puerto]  lo mismo pero en Docker: imagen apps/web/Dockerfile (`pnpm web:contenedor`)
// Solo local: no toca nada remoto.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrarCarpeta } from '../packages/platform/src/node/migraciones.ts';
import { BaseDeDatosNode } from '../packages/platform/src/node/sqlite.ts';
import { generateSeeds } from './db-seed.mjs';
import { sembrarCuentasNode } from './e2e-trastienda.mjs';
import { bin, node, quietEnv, root } from './run.mjs';

const webDir = path.join(root, 'apps', 'web');
export const BASES = { core: 'core.sqlite', mercado: 'mercado.sqlite', busqueda: 'busqueda.sqlite' };
export const datosPorDefecto = path.join(root, '.datos', 'web');
const dist = path.join(webDir, 'dist-node');

/** Migra (y, si se pide, siembra) las tres bases en `datos`. Lo usa también el contenedor `preparar`. */
export function preparar(datos, { semilla = false } = {}) {
  mkdirSync(path.join(datos, 'objetos'), { recursive: true });
  let seeds = {};
  if (semilla) {
    generateSeeds();
    seeds = Object.fromEntries(
      ['core', 'busqueda'].map((base) => {
        const dir = path.join(root, 'packages', 'db', 'seeds', base);
        return [
          base,
          readdirSync(dir)
            .filter((f) => f.endsWith('.sql'))
            .sort()
            .map((f) => path.join(dir, f)),
        ];
      }),
    );
  }
  for (const [base, archivo] of Object.entries(BASES)) {
    const bd = new BaseDeDatosNode(path.join(datos, archivo));
    try {
      bd.exec('PRAGMA journal_mode = WAL');
      const r = migrarCarpeta(bd, path.join(root, 'packages', 'db', 'migrations', base));
      console.log(`${base}: ${r.aplicadas.length} migraciones aplicadas, ${r.yaAplicadas} ya estaban`);
      // Cada semilla en una transacción: si falla a medias, la base queda como estaba (nada de catálogo a medio borrar).
      for (const f of seeds[base] ?? []) {
        bd.exec('BEGIN');
        try {
          bd.exec(readFileSync(f, 'utf8'));
          bd.exec('COMMIT');
        } catch (error) {
          bd.exec('ROLLBACK');
          throw new Error(
            `Semilla ${base}/${path.basename(f)} fallida: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
        console.log(`${base}: semilla ${path.basename(f)}`);
      }
      const roto = [...bd.consultar('PRAGMA integrity_check'), ...bd.consultar('PRAGMA foreign_key_check')].filter(
        (f) => (f.integrity_check !== undefined ? f.integrity_check !== 'ok' : true),
      );
      if (roto.length > 0) throw new Error(`${base}: la comprobación de integridad falló (${JSON.stringify(roto[0])})`);
    } finally {
      bd.close();
    }
  }
}

function build() {
  const env = { ...quietEnv, TALLER6MM_TARGET: 'node' };
  const astro = node(bin('astro', 'bin/astro.mjs', webDir), ['build'], { cwd: webDir, env });
  if (astro !== 0) return astro;
  return node(bin('vite', 'bin/vite.js', webDir), ['build', '-c', 'vite.servidor-node.config.ts'], {
    cwd: webDir,
    env,
  });
}

/** Vuelca a `<datos>/objetos` las vistas de La Armería y los modelos de réplica. Los binarios viven fuera del repo
 * (assets-src, ignorado): sin ellos la web sigue funcionando con la alternativa 2D. Devuelve true si copió todo. */
function objetos(datos) {
  const tareas = [
    ['vistas de La Armería', path.join(webDir, 'scripts', 'armeria', 'vistas.mjs'), ['node', '--datos', datos]],
    ['modelos de réplica', path.join(webDir, 'scripts', 'replicas', 'replicas.mjs'), ['node', '--datos', datos]],
  ];
  let todo = true;
  for (const [nombre, script, args] of tareas) {
    const r = spawnSync(process.execPath, [script, ...args], { cwd: webDir, stdio: 'inherit', env: quietEnv });
    if (r.status !== 0) {
      console.warn(`Sin ${nombre} (faltan los binarios o no coinciden con el manifiesto): la web sigue sin ellos.`);
      todo = false;
    }
  }
  return todo;
}

function servir(puerto, datos) {
  const entrada = path.join(dist, 'servidor-node', 'node.mjs');
  if (!existsSync(entrada))
    throw new Error('Falta la build de Node: ejecuta `pnpm web:node` (o `node scripts/web-node.mjs build`).');
  const hijo = spawn(process.execPath, [entrada], {
    cwd: webDir,
    stdio: 'inherit',
    env: {
      ...quietEnv,
      PORT: String(puerto),
      HOST: '127.0.0.1',
      DATA_DIR: datos,
      ENVIRONMENT: process.env.ENVIRONMENT ?? 'local',
      // Solo en los e2e: el servidor confía en el proxy local para leer la IP simulada de cada prueba (X-Forwarded-For).
      ...(process.env.E2E_TRUSTED_PROXIES ? { TRUSTED_PROXIES: process.env.E2E_TRUSTED_PROXIES } : {}),
    },
  });
  hijo.on('exit', (code) => process.exit(code ?? 0));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill('SIGTERM'));
}

function contenedor(puerto, datos) {
  const docker = (args, opts = {}) => spawnSync('docker', args, { cwd: root, stdio: 'inherit', ...opts });
  for (const objetivo of ['preparar', 'web']) {
    const r = docker([
      'build',
      '-f',
      'apps/web/Dockerfile',
      '--target',
      objetivo,
      '-t',
      `taller6mm-web-${objetivo}:local`,
      '.',
    ]);
    if (r.status !== 0) return r.status ?? 1;
  }
  mkdirSync(path.join(datos, 'objetos'), { recursive: true });
  const volumen = `${datos}:/datos`;
  const r = docker(['run', '--rm', '-v', volumen, 'taller6mm-web-preparar:local', '--semilla']);
  if (r.status !== 0) return r.status ?? 1;
  return (
    docker([
      'run',
      '--rm',
      '--name',
      'taller6mm-web-local',
      '-p',
      `127.0.0.1:${puerto}:8080`,
      '-v',
      volumen,
      '-e',
      `ENVIRONMENT=${process.env.ENVIRONMENT ?? 'local'}`,
      'taller6mm-web:local',
    ]).status ?? 1
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [orden, ...resto] = process.argv.slice(2);
  const datos = path.resolve(process.env.DATA_DIR ?? datosPorDefecto);
  const puerto = Number(resto.find((a) => /^\d+$/.test(a)) ?? process.env.PORT ?? 4322);
  const comandos = {
    build,
    preparar: () => {
      preparar(datos, { semilla: resto.includes('--semilla') });
      if (resto.includes('--objetos')) objetos(datos);
      return 0;
    },
    objetos: () => {
      mkdirSync(path.join(datos, 'objetos'), { recursive: true });
      return objetos(datos) ? 0 : 1;
    },
    servir: () => {
      servir(puerto, datos);
    },
    todo: () => {
      const c = build();
      if (c !== 0) return c;
      preparar(datos, { semilla: true });
      objetos(datos);
      servir(puerto, datos);
    },
    e2e: () => {
      // Un arranque limpio del límite de ritmo: su estado vive en disco y no debe pasar de una ejecución de pruebas a otra.
      for (const f of ['ritmo.sqlite', 'ritmo.sqlite-wal', 'ritmo.sqlite-shm'])
        rmSync(path.join(datos, f), { force: true });
      preparar(datos, { semilla: true });
      objetos(datos);
      // E2E de la Trastienda: cuentas con las credenciales generadas por Playwright (nunca fijas en el repo).
      if (process.env.E2E_ADMIN_EMAIL && process.env.E2E_ADMIN_PASSWORD)
        return sembrarCuentasNode(datos, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD).then(() =>
          servir(puerto, datos),
        );
      servir(puerto, datos);
    },
    contenedor: () => contenedor(puerto, datos),
  };
  if (!comandos[orden]) {
    console.error(
      'Uso: node scripts/web-node.mjs <build|preparar|objetos|servir|todo|e2e|contenedor> [puerto] [--semilla] [--objetos]',
    );
    process.exit(2);
  }
  const codigo = await comandos[orden]();
  if (codigo !== undefined) process.exit(codigo);
}
