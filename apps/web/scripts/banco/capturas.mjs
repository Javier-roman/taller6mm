#!/usr/bin/env node
// Capturas del entorno del Banco a 1440 px con la web ya en marcha (y la tienda ficticia en 4400 para «tienda»).
// Uso: node scripts/banco/capturas.mjs <carpeta> [estado,estado…] [--reducido]
//   estados: principal, luz, ranura, no-encaja, no-se, adaptador, lista, vacio, cargando, error, 3d, 3d-girada, 3d-ranura, tienda,
//   socio (/demo/socio con la SOPMOD) y los `real-*` de estados-real.mjs. `real` = todos los de la SOPMOD.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { abrirReal, ESTADOS_REAL } from './estados-real.mjs';

const [salida = 'capturas-banco', lista, ...resto] = process.argv.slice(2);
const todos = [
  'principal',
  'luz',
  'ranura',
  'no-encaja',
  'no-se',
  'adaptador',
  'lista',
  'vacio',
  'cargando',
  'error',
  '3d',
  '3d-girada',
  '3d-ranura',
  'tienda',
];
const estados = lista === 'real' ? [...ESTADOS_REAL, 'socio'] : lista && lista !== 'todos' ? lista.split(',') : todos;
const base = process.env.TALLER6MM_WEB ?? 'http://127.0.0.1:4321';
mkdirSync(salida, { recursive: true });

const navegador = await chromium.launch({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--enable-gpu', '--ignore-gpu-blocklist'],
});
const pagina = await navegador.newPage({
  viewport: { width: Number(process.env.ANCHO ?? 1440), height: Number(process.env.ALTO ?? 900) },
  reducedMotion: resto.includes('--reducido') ? 'reduce' : 'no-preference',
});
pagina.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}] ${m.text()}`));
pagina.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));

for (const estado of estados) {
  if (estado === 'tienda') {
    await pagina.goto('http://localhost:4400', { waitUntil: 'load' });
    await pagina.waitForTimeout(5000);
  } else if (estado.startsWith('real-')) await abrirReal(pagina, base, estado);
  else if (estado === 'socio') {
    await pagina.setViewportSize({ width: 1440, height: 1340 }); // la página entera, sin que la captura cambie el tamaño
    await pagina.goto(`${base}/demo/socio`, { waitUntil: 'load' });
    const dentro = pagina.frameLocator('#demo-banco iframe');
    await pagina.locator('#demo-banco').scrollIntoViewIfNeeded();
    await dentro.getByRole('button', { name: 'Sacarla de la caja' }).click();
    await dentro.locator('[data-foco="ranura:rail.top"]').click();
    await dentro.locator('[data-foco="pieza:tokyo-marui-mtd-dot-sight"]').click();
    await pagina.waitForTimeout(1500);
  } else {
    const simple = ['principal', 'luz', '3d', '3d-girada'].includes(estado);
    await pagina.goto('about:blank');
    await pagina.goto(`${base}/demo/banco${simple ? '' : `?estado=${estado}`}`, { waitUntil: 'load' });
    await pagina.waitForTimeout(2600);
    if (estado === 'luz') await pagina.getByRole('button', { name: 'Más luz' }).click();
    if (estado.startsWith('3d')) {
      await pagina.getByRole('button', { name: 'Vista 3D' }).click();
      await pagina.locator('[data-3d] canvas').waitFor({ timeout: 60_000 });
      await pagina.waitForTimeout(2500);
    }
    if (estado === '3d-girada') {
      await pagina.mouse.move(700, 480);
      await pagina.mouse.down();
      await pagina.mouse.move(560, 300, { steps: 12 });
      await pagina.mouse.up();
    }
    if (estado === '3d-ranura') await pagina.locator('[data-foco="ranura:optic"]').click();
    await pagina.waitForTimeout(1200);
  }
  // Solo en `pnpm dev` hay barra de Astro; en la build, la CSP bloquearía el estilo y ensuciaría la consola.
  if (await pagina.locator('astro-dev-toolbar').count())
    await pagina.addStyleTag({ content: 'astro-dev-toolbar{display:none}' }).catch(() => undefined);
  await pagina.screenshot({
    path: path.join(salida, `${estado}.png`),
    fullPage: estado === 'tienda',
  });
  console.log(`${estado}: ok`);
}
await navegador.close();
