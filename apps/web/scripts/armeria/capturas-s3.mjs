#!/usr/bin/env node
// Capturas y medidas de la S3 de La Armería (intro, linterna, apertura) a 1440 × 900 contra un servidor ya en marcha
// (`astro dev` o la build). Usa Edge lanzado desde Node (comun.mjs): el navegador del MCP de Playwright puede ir a
// ~2 FPS de requestAnimationFrame y no sirve para animaciones ni para medir (memoria «medir-escena-en-local»).
// Salida: docs/informes/capturas/fase-1-s3/.
//
// Uso: node scripts/armeria/capturas-s3.mjs <base-url> <escenario>[,<escenario>…] [--nivel b|poster] [--luz mas-luz]
// Escenarios: reposo, linterna, linterna-teclado, apertura, intro, reducido, fps.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { argumentos, navegador, raiz } from './comun.mjs';

const salida = path.join(raiz, 'docs', 'informes', 'capturas', 'fase-1-s3');
const [base, lista = 'reposo'] = process.argv.slice(2);
const args = argumentos({ nivel: 'b', luz: 'penumbra', ancho: '1440', alto: '900' });
const ancho = Number(args.ancho);
const alto = Number(args.alto);
const nivel = String(args.nivel);
mkdirSync(salida, { recursive: true });

const browser = await navegador();

async function pagina({ reducido = false, intro = false, almacen = {} } = {}) {
  const context = await browser.newContext({
    viewport: { width: ancho, height: alto },
    reducedMotion: reducido ? 'reduce' : 'no-preference',
    colorScheme: 'dark',
  });
  if (Object.keys(almacen).length)
    await context.addInitScript((datos) => {
      for (const [k, v] of Object.entries(datos)) localStorage.setItem(k, v);
    }, almacen);
  const page = await context.newPage();
  const errores = [];
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  const url = `${base}/?nivel=${nivel}&luz=${args.luz}&intro=${intro ? 1 : 0}`;
  await page.goto(url, { waitUntil: intro ? 'commit' : 'networkidle' });
  // Solo con `astro dev`: en la build, la CSP bloquearía el <style> en línea y ensuciaría la consola.
  if (await page.locator('astro-dev-toolbar').count())
    await page.addStyleTag({ content: 'astro-dev-toolbar { display: none !important; }' }).catch(() => undefined);
  return { page, context, errores };
}

/** Espera a que la escena del nivel pedido esté pintando (o al póster hidratado). */
async function esperarEscena(page) {
  await page.waitForSelector('.armeria[data-hidratado="true"]');
  if (nivel === 'b') await page.waitForSelector('.armeria-b[data-visible="true"]', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
}

const guardar = async (page, nombre, errores) => {
  const archivo = path.join(salida, `${nivel}-${nombre}.png`);
  await page.screenshot({ path: archivo });
  console.log('%s %s', archivo, errores.length ? `ERRORES: ${errores.join(' | ')}` : 'sin errores de consola');
};

/** FPS de requestAnimationFrame durante `ms` mientras se ejecuta `accion`. */
const fps = (page, ms) =>
  page.evaluate(
    (duracion) =>
      new Promise((r) => {
        const t0 = performance.now();
        const marcas = [];
        const f = (t) => {
          marcas.push(t);
          if (t - t0 < duracion) requestAnimationFrame(f);
          else {
            const d = marcas
              .slice(1)
              .map((m, i) => m - (marcas[i] ?? m))
              .sort((a, b) => a - b);
            const p95 = d[Math.floor(d.length * 0.95)] ?? 0;
            r({ media: (marcas.length - 1) / ((t - t0) / 1000), p95ms: Math.round(p95 * 10) / 10 });
          }
        };
        requestAnimationFrame(f);
      }),
    ms,
  );

const escenarios = {
  async reposo() {
    const { page, context, errores } = await pagina();
    await esperarEscena(page);
    await page.mouse.move(ancho - 4, 4);
    await page.waitForTimeout(800);
    await guardar(page, `reposo-${args.luz}`, errores);
    await context.close();
  },
  async linterna() {
    const { page, context, errores } = await pagina();
    await esperarEscena(page);
    // Puntero real sobre el almacén de accesorios y luego sobre el panel de herramientas del banco.
    for (const [x, y, n] of [
      [330, 640, 'accesorios'],
      [700, 540, 'banco'],
      [1290, 420, 'tiendas'],
    ]) {
      await page.mouse.move(x, y, { steps: 8 });
      await page.waitForTimeout(900);
      await guardar(page, `linterna-${n}`, errores);
    }
    await context.close();
  },
  async 'linterna-teclado'() {
    const { page, context, errores } = await pagina();
    await esperarEscena(page);
    await page.mouse.move(ancho - 4, 4);
    await page.locator('.armeria__nav a[href="/replicas"]').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(900);
    await guardar(page, 'linterna-teclado-accesorios', errores);
    await page.keyboard.press('l');
    await page.waitForTimeout(900);
    await guardar(page, 'linterna-teclado-apagada', errores);
    await context.close();
  },
  async apertura() {
    const { page, context, errores } = await pagina();
    await esperarEscena(page);
    await page.mouse.move(ancho - 4, 4);
    for (const zona of ['replicas', 'accesorios', 'tiendas']) {
      await page.locator(`.armeria__nav a[href="/${zona}"]`).click();
      await page.waitForSelector('[role="dialog"]');
      await page.waitForTimeout(320);
      await guardar(page, `apertura-${zona}-viaje`, errores);
      await page.waitForTimeout(900);
      await guardar(page, `apertura-${zona}`, errores);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(1000);
    }
    await guardar(page, 'apertura-cerrada', errores);
    await context.close();
  },
  async intro() {
    const { page, context, errores } = await pagina({ intro: true });
    const inicio = Date.now();
    await page.waitForSelector('.armeria[data-hidratado="true"]');
    const fase = await page.locator('.armeria').getAttribute('data-intro');
    console.log('fase al hidratar: %s', fase);
    // Momento en que empieza la intro (escena: lienzo visible; póster: animación CSS).
    if (nivel === 'b') await page.waitForSelector('.armeria[data-intro="escena"]', { timeout: 5000 });
    const t0 = Date.now();
    for (const t of [250, 900, 1700, 2500]) {
      const espera = t0 + t - Date.now();
      if (espera > 0) await page.waitForTimeout(espera);
      await guardar(page, `intro-${String(t).padStart(4, '0')}ms`, errores);
    }
    await page.waitForSelector('.armeria[data-intro="hecha"]', { timeout: 6000 });
    console.log('intro: %d ms desde la navegación hasta empezar; fase final %s', t0 - inicio, 'hecha');
    await page.waitForTimeout(400);
    await guardar(page, 'intro-fin', errores);
    await context.close();
  },
  async reducido() {
    const { page, context, errores } = await pagina({ reducido: true, intro: true });
    await esperarEscena(page);
    console.log('fase con movimiento reducido: %s', await page.locator('.armeria').getAttribute('data-intro'));
    await page.mouse.move(330, 640, { steps: 4 });
    await page.waitForTimeout(500);
    await guardar(page, 'reducido-linterna', errores);
    await page.locator('.armeria__nav a[href="/replicas"]').click();
    await page.waitForTimeout(300);
    await guardar(page, 'reducido-apertura', errores);
    await context.close();
  },
  async fps() {
    const { page, context } = await pagina();
    await esperarEscena(page);
    await page.mouse.move(200, 300);
    const mover = (async () => {
      for (let i = 0; i < 120; i++) await page.mouse.move(200 + ((i * 9) % 1000), 300 + ((i * 5) % 400));
    })();
    const linterna = await fps(page, 3000);
    await mover;
    await page.locator('.armeria__nav a[href="/replicas"]').click();
    const apertura = await fps(page, 800);
    const recursos = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((r) => r.name.includes('/assets/armeria/'))
        .reduce((s, r) => s + (r.transferSize || r.encodedBodySize || 0), 0),
    );
    console.log(JSON.stringify({ nivel, linterna, apertura, vistasKB: Math.round(recursos / 1024) }));
    await context.close();
  },
};

for (const nombre of lista.split(',')) {
  const escenario = escenarios[nombre];
  if (!escenario) throw new Error(`Escenario desconocido: ${nombre}`);
  await escenario();
}
await browser.close();
