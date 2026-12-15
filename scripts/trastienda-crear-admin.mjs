#!/usr/bin/env node
// Crea o actualiza (reinicia la contraseña de) la cuenta de administrador de la Trastienda en el servidor propio (SQLite).
//   pnpm trastienda:crear-admin                      pide el correo y la contraseña por consola (la contraseña, oculta)
//   TRASTIENDA_ADMIN_EMAIL=… TRASTIENDA_ADMIN_PASSWORD=… pnpm trastienda:crear-admin   (para automatizar; ver el runbook)
//   pnpm trastienda:crear-admin --revocar-sesiones    cierra todas las sesiones de la cuenta sin cambiar la contraseña (solo correo)
//   --datos <carpeta>                                 carpeta de datos (por defecto DATA_DIR o .datos/web)
// Reglas: no hay valores por defecto; el correo y la contraseña NUNCA se imprimen, ni se escriben en ficheros, ni van en la línea
// de comandos (no quedan en el historial del shell). La base debe estar migrada (`pnpm web:node:preparar`). Solo local: no toca nada remoto.
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { crearOReiniciarAdmin, ErrorDeAdmin, revocarSesionesDe } from '../packages/auth/src/index.ts';
import { BaseDeDatosNode } from '../packages/platform/src/node/sqlite.ts';
import { root } from './run.mjs';

/** Lee una línea de la consola; con `oculta` no hace eco de lo que se teclea (no queda en pantalla). */
function preguntar(texto, { oculta = false } = {}) {
  if (!process.stdin.isTTY)
    return Promise.reject(new Error('No hay consola interactiva: pasa los valores por variables de entorno.'));
  return new Promise((resolver, rechazar) => {
    process.stdout.write(texto);
    if (!oculta) {
      const rl = createInterface({ input: process.stdin });
      rl.once('line', (l) => {
        rl.close();
        resolver(l);
      });
      return;
    }
    let buffer = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const alDato = (trozo) => {
      for (const c of trozo) {
        if (c === '\r' || c === '\n') return terminar(() => resolver(buffer));
        if (c === '\u0003') return terminar(() => rechazar(new Error('Cancelado.')));
        if (c === '\u007f' || c === '\b') buffer = buffer.slice(0, -1);
        else if (c >= ' ') buffer += c;
      }
    };
    const terminar = (siguiente) => {
      process.stdin.off('data', alDato);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      siguiente();
    };
    process.stdin.on('data', alDato);
  });
}

export async function ejecutar({
  datos,
  revocar = false,
  env = process.env,
  preguntarFn = preguntar,
  salida = console.log,
} = {}) {
  const carpeta = path.resolve(datos ?? env.DATA_DIR ?? path.join(root, '.datos', 'web'));
  const correo = env.TRASTIENDA_ADMIN_EMAIL || (await preguntarFn('Correo del administrador: '));
  let contrasena = '';
  if (!revocar) {
    contrasena = env.TRASTIENDA_ADMIN_PASSWORD || '';
    if (!contrasena) {
      contrasena = await preguntarFn('Contraseña (no se ve al escribir): ', { oculta: true });
      const repetida = await preguntarFn('Repite la contraseña: ', { oculta: true });
      if (contrasena !== repetida) throw new ErrorDeAdmin('Las contraseñas no coinciden.');
    }
  }
  const db = new BaseDeDatosNode(path.join(carpeta, 'core.sqlite'));
  try {
    const tabla = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'staff_users'")
      .first();
    if (!tabla) throw new Error('La base core no está migrada: ejecuta antes `pnpm web:node:preparar`.');
    const contexto = { ipAgrupada: null, requestId: `script-${randomUUID()}` };
    const ahora = Date.now();
    // El secreto solo se usa para hashes de IP y correo, que aquí no existen (sin IP): no hace falta pedirlo.
    if (revocar) {
      const hecho = await revocarSesionesDe(db, '', correo, contexto, ahora);
      salida(hecho ? 'Sesiones cerradas.' : 'No existe esa cuenta.');
      return hecho ? 0 : 1;
    }
    const r = await crearOReiniciarAdmin(db, '', { correo, contrasena }, contexto, ahora);
    salida(r.creado ? 'Administrador creado.' : 'Contraseña del administrador reiniciada y sesiones cerradas.');
    return 0;
  } finally {
    db.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--datos');
  try {
    process.exit(
      await ejecutar({ datos: i >= 0 ? args[i + 1] : undefined, revocar: args.includes('--revocar-sesiones') }),
    );
  } catch (error) {
    if (error instanceof ErrorDeAdmin) {
      console.error(error.message);
      for (const m of error.motivos) console.error(`  - ${m}`);
    } else {
      console.error(error instanceof Error ? error.message : 'Error desconocido.');
    }
    process.exit(1);
  }
}
