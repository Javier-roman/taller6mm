// Demo de la vista 2D del Banco: escribe SVG (y PNG con Edge sin interfaz) de tres builds de ejemplo en
// docs/informes/capturas/b7-vista-2d/. Uso: node scripts/vista2d-demo.mjs [--sin-png]
// El PNG se hace con `msedge --headless=new --screenshot` y un perfil aislado en el directorio temporal del sistema
// (sin él, Edge se engancha a la instancia abierta del usuario y no saca la captura).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const raiz = resolve(import.meta.dirname, '..');
const salida = join(raiz, 'docs', 'informes', 'capturas', 'b7-vista-2d');
const { renderVista2D } = await import(pathToFileURL(join(raiz, 'packages/banco-2d/src/index.ts')).href);
const fx = await import(pathToFileURL(join(raiz, 'packages/banco-2d/src/fixtures.ts')).href);

const casos = [
  ['m4-basica', fx.snapshotM4, fx.buildM4Basica],
  ['m4-optica-guardamanos', fx.snapshotM4, fx.buildM4Optica],
  ['ak-basica', fx.snapshotAk, fx.buildAkBasica],
];

const candidatos = [
  process.env.MSEDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);
const edge = candidatos.find((p) => existsSync(p));
const conPng = !process.argv.includes('--sin-png') && edge !== undefined;
if (!process.argv.includes('--sin-png') && !edge) console.warn('Edge no encontrado: solo se escriben los SVG.');

mkdirSync(salida, { recursive: true });
const perfil = conPng ? mkdtempSync(join(tmpdir(), 'taller6mm-edge-')) : null;

try {
  for (const [nombre, snapshot, build] of casos) {
    const t0 = performance.now();
    const { svg, pieces, avisos } = renderVista2D(snapshot, build, fx.resolverEjemplo);
    const ms = (performance.now() - t0).toFixed(1);
    const rutaSvg = join(salida, `${nombre}.svg`);
    writeFileSync(rutaSvg, svg);
    console.log(
      `${nombre}: ${pieces.length} capas, ${(svg.length / 1024).toFixed(1)} KB, ${ms} ms, ${avisos.length} avisos`,
    );
    if (!conPng) continue;
    const alto = Number(/viewBox="0 0 1200 ([\d.]+)"/.exec(svg)?.[1] ?? 700);
    const html = join(perfil, `${nombre}.html`);
    writeFileSync(
      html,
      `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#D7D4CC}svg{display:block}</style>${svg}`,
    );
    const png = join(salida, `${nombre}.png`);
    const r = spawnSync(
      edge,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=0.75',
        '--no-first-run',
        `--user-data-dir=${join(perfil, 'perfil')}`,
        `--window-size=900,${Math.ceil(alto * 0.75)}`,
        `--screenshot=${png}`,
        pathToFileURL(html).href,
      ],
      { timeout: 60_000, stdio: 'ignore' },
    );
    if (r.error || r.status !== 0)
      console.warn(`PNG de ${nombre}: fallo (${r.error?.message ?? `código ${r.status}`})`);
  }
} finally {
  if (perfil) rmSync(perfil, { recursive: true, force: true });
}
