#!/usr/bin/env node
// Ensaya en local el ciclo de copia y restauración de las bases del servidor (infra/servidor-web/copias) dentro de un contenedor
// Alpine desechable con restic y sqlite. Sin credenciales, sin red salvo la descarga de paquetes de Alpine, y sin tocar nada remoto.
//   pnpm infra:copias:probar
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = path.join(raiz, 'infra', 'servidor-web', 'copias');
// Dos barras iniciales: Git Bash en Windows no convierte /copias en una ruta de Windows.
const r = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '-v',
    `${carpeta}:/copias:ro`,
    'alpine:3.22',
    'sh',
    '-c',
    'apk add --no-cache -q bash sqlite restic coreutils >/dev/null && bash /copias/probar-restauracion.sh',
  ],
  { stdio: 'inherit', env: { ...process.env, MSYS_NO_PATHCONV: '1' } },
);
process.exit(r.status ?? 1);
