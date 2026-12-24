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
  ['handguard', 'gua-m4-302'],
  ['grip', 'pis-m4-goma'],
  ['rail.top', 'tubo-tapas'],
  ['sight.rear', 'abatible-fina-tras-plegada'],
  ['sight.front', 'abatible-fina-del-plegada'],
  ['muzzle', 'boc-freno'],
  ['magazine', 'car05'],
  ['rail.bottom', 'emp-vertical-ergonomica'],
  ['rail.side.r', 'lin01'],
];
/** nombre: [réplica, piezas que se ponen, ranura que se deja abierta, vista, más luz] */
const TOMAS = {
  '01-m4-de-serie': ['M4', []],
  '02-m4-montada': ['M4', M4],
  '03-m4-montada-derecha': ['M4', M4, null, 'Derecha'],
  '04-m4-silenciador': ['M4', [['muzzle', 'sil-ref-01']], 'muzzle'],
  '05-m4-guardamanos': ['M4', [['handguard', 'gua-m4-quad-262']], 'handguard'],
  '06-m4-corta': [
    'M4',
    [
      ['rail.bottom', 'emp-angulada-cuna'],
      ['rail.side.r', 'lin13'],
      ['handguard', 'gua-m4-178'],
      ['muzzle', 'tra-largo'],
      ['stock', 'cul-ref-precision'],
      ['magazine', 'car02'],
    ],
  ],
  '07-m4-bipode-y-visor': [
    'M4',
    [
      ['handguard', 'gua-m4-342'],
      ['sight.rear', 'abatible-fina-tras-plegada'],
      ['rail.top', 'visor-1-6x24'],
      ['rail.bipod', 'bip01'],
      ['stock', 'cul-m4-precision'],
      ['muzzle', 'sil-liso-largo'],
    ],
  ],
  '08-m4-magnificador': [
    'M4',
    [
      ['sight.rear', 'abatible-fina-tras-plegada'],
      ['rail.top', 'holo-compacta'],
      ['rail.magni', 'magni-micro'],
    ],
    'rail.magni',
  ],
  '09-m4-cargador': ['M4', [['magazine', 'car13']], 'magazine'],
  '10-m4-cuatro-railes': [
    'M4',
    [
      ['rail.bottom', 'emp-vertical-estriada'],
      ['rail.side.r', 'lin05'],
      ['rail.side.l', 'las09'],
      ['handguard', 'gua-m4-quad-262'],
      ['superior', 'rs-556-mecanizado'],
      ['inferior', 'ri-556-mecanizado'],
      ['charging_handle', 'pal-m4-ambi'],
    ],
  ],
  '11-ak-de-serie': ['AK', []],
  '12-ak-montada': [
    'AK',
    [
      ['handguard', 'akm-guardamanos-rail'],
      ['rail.top', 'tubo-micro-bajo'],
      ['stock', 'akm-culata-telescopica'],
      ['grip', 'akm-empunadura-ergonomica'],
      ['magazine', 'akm-cargador-polimero'],
      ['muzzle', 'akm-bocacha-freno'],
    ],
  ],
  '13-ak-cuatro-railes': [
    'AK',
    [
      ['handguard', 'ak-gua-quad'],
      ['rail.top', 'holo-clasica'],
      ['rail.bottom', 'emp-vertical-estriada'],
      ['rail.side.r', 'lin05'],
      ['stock', 'ak-cul-plegable-calada'],
    ],
  ],
  '14-ak-culata': ['AK', [['stock', 'akm-culata-plegable']], 'stock'],
  '15-hi-capa': [
    'Hi-Capa',
    [
      ['rail.top', 'pistola-abierta-compacta'],
      ['muzzle', 'silp-redondo'],
      ['rail.bottom', 'lin15'],
    ],
  ],
  '16-hi-capa-compensador': ['Hi-Capa', [['muzzle', 'comp-ventana']], 'muzzle'],
  '17-glock': [
    'Glock',
    [
      ['rail.top', 'pistola-cerrada-compacta'],
      ['muzzle', 'tra-corto'],
      ['rail.bottom', 'lin08'],
    ],
  ],
  '18-glock-linternas': ['Glock', [['rail.bottom', 'lin15']], 'rail.bottom'],
  '19-m4-laterales': ['M4', [['rail.side.r', 'lin01']], 'rail.side.r'],
  '21-m4-zona-guardamanos': ['M4', M4, null, 'Zona Guardamanos'],
  '22-m4-zona-miras': ['M4', M4, null, 'Zona Miras'],
  '23-m4-zona-cuerpo': ['M4', M4, null, 'Zona Cuerpo'],
  '24-ak-zona-guardamanos': ['AK', [['handguard', 'ak-gua-quad']], null, 'Zona Guardamanos'],
  '25-glock-silenciador': ['Glock', [['muzzle', 'silp-redondo']], 'muzzle'],
  '26-hi-capa-bocacha': ['Hi-Capa', [['muzzle', 'boc-pistola-freno']], 'muzzle'],
  '20-m4-mas-luz': ['M4', M4, null, null, true],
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
    // Las partes de los rifles se reparten por zonas: se busca la suya.
    for (const z of await pagina.locator('[data-zonas] button').all()) {
      if (await marca.count()) break;
      await z.click();
    }
    if ((await marca.getAttribute('aria-pressed')) !== 'true') await marca.dispatchEvent('click');
    const carta = pagina.locator(`[data-foco="pieza:${pieza}"]`);
    for (const g of await pagina.locator('[data-foco^="grupo:"]').all()) {
      if (await carta.count()) break;
      await g.click();
    }
    await carta.click();
    await pagina.waitForTimeout(400);
    if (abierta !== ranura) await pagina.keyboard.press('Escape');
  }
  const enZona = vista?.startsWith('Zona ');
  if (!abierta) {
    await pagina.keyboard.press('Escape');
    const nombre = vista?.replace('Zona ', '') ?? 'Tres cuartos';
    await pagina
      .locator(enZona ? '[data-zonas]' : '[data-barra]')
      .getByRole('button', { name: nombre, exact: true })
      .click();
  }
  if (luz) await pagina.locator('[data-foco="luz"]').click();
  await pagina.evaluate(() => document.activeElement?.blur());
  await pagina.mouse.move(2, 450);
  await pagina.waitForTimeout(abierta ? 3500 : 1100);
  await pagina.screenshot({ path: path.join(salida, `${nombre}.png`) });
  console.log(nombre);
  if (luz) await pagina.locator('[data-foco="luz"]').click();
}
await navegador.close();
