#!/usr/bin/env node
// Capturas del prototipo local a 1440 px, de una en una. Uso: node capturas.mjs <banco-3d.html> <carpeta ignorada por git> [nombres]
// Las imágenes enseñan modelos sin revisar: tampoco salen del equipo.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const [html, carpeta, solo] = process.argv.slice(2);
const salida = path.resolve(carpeta);
mkdirSync(salida, { recursive: true });
execFileSync('git', ['check-ignore', '-q', path.join(salida, 'x.png')], { cwd: salida });

const M4 = [
  ['rail.top', 'tubo-tapas'],
  ['sight.rear', 'abatible-fina-tras-plegada'],
  ['sight.front', 'abatible-fina-del-plegada'],
  ['muzzle', 'trazador'],
  ['rail.bottom', 'empunadura'],
  ['rail.side.r', 'linterna'],
];
/** nombre: [réplica, piezas que se ponen, ranura que se deja abierta, vista, más luz] */
const TOMAS = {
  '01-m4-de-serie': ['M4', []],
  '02-m4-elegir-optica': ['M4', [['rail.top', 'tubo-tapas']], 'rail.top'],
  '03-m4-montada': ['M4', M4],
  '04-m4-montada-tres-cuartos': ['M4', M4, null, 'Tres cuartos'],
  '05-m4-culata-y-visor': [
    'M4',
    [
      ['stock', 'cul-m4-precision'],
      ['sight.rear', 'abatible-fina-tras-plegada'],
      ['rail.top', 'visor-1-6x24'],
      ['rail.bottom', 'emp-angulada-cuna'],
    ],
  ],
  '06-m4-se-cruza': ['M4', [['rail.top', 'visor-1-6x24']], 'rail.top'],
  '07-m4-lateral': ['M4', [['rail.side.r', 'linterna']], 'rail.side.r'],
  '08-m4-culata': ['M4', [['stock', 'cul-m4-esqueleto']], 'stock'],
  '09-ak': [
    'AK',
    [
      ['rail.top', 'holo-clasica'],
      ['muzzle', 'trazador'],
    ],
  ],
  '10-ak-optica': ['AK', [['rail.top', 'prisma-3x']], 'rail.top'],
  '11-hi-capa': [
    'Hi-Capa',
    [
      ['rail.top', 'pistola-abierta-compacta'],
      ['muzzle', 'trazador'],
      ['rail.bottom', 'linterna'],
    ],
  ],
  '12-hi-capa-optica': ['Hi-Capa', [['rail.top', 'micro-arco']], 'rail.top'],
  '13-glock': [
    'Glock',
    [
      ['rail.top', 'pistola-cerrada-compacta'],
      ['muzzle', 'trazador'],
      ['rail.bottom', 'linterna'],
    ],
  ],
  '14-m4-boca': ['M4', [['muzzle', 'trazador']], 'muzzle'],
  '15-m4-abajo': ['M4', [['rail.bottom', 'empunadura']], 'rail.bottom'],
  '17-ak-izquierda': ['AK', [['rail.top', 'prisma-3x']], null, 'Izquierda'],
  '16-m4-mas-luz': ['M4', M4, null, null, true],
};

const navegador = await chromium.launch({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--enable-gpu', '--ignore-gpu-blocklist'],
});
const pagina = await navegador.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
pagina.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}] ${m.text()}`));
pagina.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
await pagina.goto(pathToFileURL(path.resolve(html)).href);
await pagina.waitForSelector('body[data-listo]', { timeout: 60_000 });

for (const [nombre, [replica, piezas, abierta, vista, luz]] of Object.entries(TOMAS)) {
  if (solo && !solo.split(',').some((s) => nombre.startsWith(s))) continue;
  await pagina.keyboard.press('Escape');
  await pagina.locator('[data-replicas]').getByRole('button', { name: replica, exact: true }).click();
  await pagina.waitForSelector('body[data-listo]');
  const serie = pagina.locator('[data-foco="serie"]');
  if (await serie.isEnabled()) await serie.click();
  for (const [ranura, pieza] of piezas) {
    const marca = pagina.locator(`[data-ranura="${ranura}"]`);
    await marca.dispatchEvent('click');
    const carta = pagina.locator(`[data-foco="pieza:${pieza}"]`);
    for (const g of await pagina.locator('[data-foco^="grupo:"]').all()) {
      if (await carta.count()) break;
      await g.click();
    }
    await carta.click();
    await pagina.waitForTimeout(400);
    if (abierta !== ranura) await pagina.keyboard.press('Escape');
  }
  if (!abierta) await pagina.getByRole('button', { name: vista ?? 'Tres cuartos' }).click();
  if (luz) await pagina.locator('[data-foco="luz"]').click();
  await pagina.evaluate(() => document.activeElement?.blur());
  await pagina.mouse.move(2, 450);
  await pagina.waitForTimeout(abierta ? 3500 : 900);
  await pagina.screenshot({ path: path.join(salida, `${nombre}.png`) });
  console.log(nombre);
  if (luz) await pagina.locator('[data-foco="luz"]').click();
}
await navegador.close();
