// Captura con Edge sin interfaz (un solo proceso a la vez). Uso: node capturar.mjs a/index.html a-principal [alto]
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const raiz = dirname(fileURLToPath(import.meta.url));
const [, , pagina, nombre, alto = '900'] = process.argv;
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const salida = join(raiz, 'capturas', `${nombre}.png`);
const r = spawnSync(
  edge,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--user-data-dir=${join(tmpdir(), 'edge-banco-capturas')}`,
    `--window-size=1440,${alto}`,
    '--virtual-time-budget=4000',
    `--screenshot=${salida}`,
    pathToFileURL(resolve(raiz, pagina)).href,
  ],
  { stdio: 'ignore', timeout: 60000 },
);
console.log(nombre, r.status);
