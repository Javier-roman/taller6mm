#!/usr/bin/env node
// Medidas de rendimiento de La Armeria (S3) sobre la build de produccion servida en local.
// Uso (desde la raiz del repo, con la build servida: node scripts/serve-web.mjs 4399):
//   node docs/informes/auditoria-rendimiento-s3/medir.mjs http://127.0.0.1:4399 [--software]
// Edge lanzado desde Node (no el MCP de Playwright). Imprime un JSON. Solo lectura sobre la web.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { chromium } = createRequire(path.join(raiz, 'apps', 'web', 'package.json'))('@playwright/test');
const base = process.argv[2] ?? 'http://127.0.0.1:4399';
const software = process.argv.includes('--software');
const args = software
  ? ['--disable-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: 'msedge', args });

const OBSERVADORES = () => {
  const m = { lcp: 0, cls: 0, largas: [], inp: 0 };
  window.__m = m;
  const obs = (type, fn, extra = {}) => {
    try {
      new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra });
    } catch {
      // Tipo no soportado.
    }
  };
  obs('largest-contentful-paint', (e) => {
    m.lcp = e.startTime;
  });
  obs('layout-shift', (e) => {
    if (!e.hadRecentInput) m.cls += e.value;
  });
  obs('longtask', (e) => {
    m.largas.push([Math.round(e.startTime), Math.round(e.duration)]);
  });
  obs(
    'event',
    (e) => {
      if (e.interactionId) m.inp = Math.max(m.inp, e.duration);
    },
    { durationThreshold: 16 },
  );
};

async function contexto({ movil, almacen = {} }) {
  const ctx = await browser.newContext({
    viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: movil ? 2 : 1,
    hasTouch: !!movil,
    isMobile: !!movil,
    colorScheme: 'dark',
  });
  await ctx.addInitScript(OBSERVADORES);
  if (Object.keys(almacen).length)
    await ctx.addInitScript((d) => {
      for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v);
    }, almacen);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  if (movil) {
    // 4G lenta de Lighthouse: 1,6 Mbit/s, 150 ms; CPU 4x.
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  const recursos = [];
  const tam = new Map();
  cdp.on('Network.responseReceived', (e) => tam.set(e.requestId, { url: e.response.url, tipo: e.type }));
  cdp.on('Network.loadingFinished', (e) => {
    const r = tam.get(e.requestId);
    if (r) recursos.push({ ...r, bytes: e.encodedDataLength });
  });
  return { ctx, page, recursos };
}

const resumen = (recursos) => {
  const por = {};
  for (const r of recursos) {
    const k = r.url.includes('/assets/armeria/')
      ? 'vistas-b'
      : /\.js/.test(r.url)
        ? 'js'
        : /\.css/.test(r.url)
          ? 'css'
          : /woff2?/.test(r.url)
            ? 'fuentes'
            : r.tipo;
    por[k] = por[k] ?? { n: 0, kb: 0 };
    por[k].n++;
    por[k].kb += r.bytes / 1024;
  }
  for (const v of Object.values(por)) v.kb = Math.round(v.kb * 10) / 10;
  return por;
};

const metricas = (page) =>
  page.evaluate(() => {
    const m = window.__m;
    return {
      lcp_ms: Math.round(m.lcp),
      cls: Math.round(m.cls * 1000) / 1000,
      inp_ms: Math.round(m.inp),
      tareasLargas_gt50ms: m.largas.length,
      tareaMasLarga_ms: Math.max(0, ...m.largas.map((l) => l[1])),
      largas: m.largas.slice(0, 12),
    };
  });

const fps = (page, ms) =>
  page.evaluate(
    (d) =>
      new Promise((r) => {
        const t0 = performance.now();
        const marcas = [];
        const f = (t) => {
          marcas.push(t);
          if (t - t0 < d) requestAnimationFrame(f);
          else {
            const dd = marcas
              .slice(1)
              .map((x, i) => x - marcas[i])
              .sort((a, b) => a - b);
            r({
              fps: Math.round(((marcas.length - 1) / ((t - t0) / 1000)) * 10) / 10,
              p95_ms: Math.round(dd[Math.floor(dd.length * 0.95)] * 10) / 10,
              max_ms: Math.round(dd[dd.length - 1] * 10) / 10,
            });
          }
        };
        requestAnimationFrame(f);
      }),
    ms,
  );
const dato = (page, a) => page.locator('.armeria').getAttribute(a);

const VISTO = { 'taller6mm:armeria:intro-vista': '1' };
const out = { modo: software ? 'software (SwiftShader, sin GPU)' : 'GPU del equipo', navegador: browser.version() };

// 1. Carga fria del poster en movil 4G, CPU 4x (presupuesto LCP <= 2,5 s).
{
  const { ctx, page, recursos } = await contexto({ movil: true, almacen: VISTO });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  out.movil4G_cpu4x = { ...(await metricas(page)), nivel: await dato(page, 'data-nivel'), recursos: resumen(recursos) };
  await ctx.close();
}
// 2. Escritorio 1440: primera visita (con intro) y visita repetida.
for (const [nombre, almacen] of [
  ['escritorio_primeraVisita', {}],
  ['escritorio_visitaRepetida', VISTO],
]) {
  const { ctx, page, recursos } = await contexto({ movil: false, almacen });
  const t0 = Date.now();
  await page.goto(`${base}/`, { waitUntil: 'commit' });
  await page.waitForSelector('.armeria[data-hidratado="true"]');
  const hidratado_ms = Date.now() - t0;
  let escenaVisible_ms = null;
  try {
    await page.waitForSelector('.armeria-b[data-visible="true"]', { timeout: 15000 });
    escenaVisible_ms = Date.now() - t0;
  } catch {
    // La escena B no llego a verse (cae al poster).
  }
  await page.waitForTimeout(6000);
  out[nombre] = {
    ...(await metricas(page)),
    hidratado_ms,
    escenaVisible_ms,
    nivelFinal: await dato(page, 'data-nivel'),
    intro: await dato(page, 'data-intro'),
    recursos: resumen(recursos),
    hayChunkThree: recursos.some((r) => /three/i.test(r.url)),
    chunks: recursos
      .filter((r) => /_astro\/.*\.js/.test(r.url))
      .map((r) => [r.url.split('/').pop(), Math.round(r.bytes)]),
  };
  await ctx.close();
}
// 3. FPS con la escena B forzada (?nivel=b no vigila FPS): linterna, apertura e intro.
{
  const { ctx, page } = await contexto({ movil: false, almacen: VISTO });
  await page.goto(`${base}/?nivel=b&intro=0`, { waitUntil: 'networkidle' });
  const ok = await page.waitForSelector('.armeria-b[data-visible="true"]', { timeout: 15000 }).then(
    () => true,
    () => false,
  );
  out.fps = { escenaBViva: ok };
  if (ok) {
    await page.mouse.move(200, 300);
    const mover = (async () => {
      for (let i = 0; i < 150; i++) {
        await page.mouse.move(200 + ((i * 9) % 1000), 300 + ((i * 5) % 400));
        await page.waitForTimeout(16);
      }
    })();
    out.fps.linterna = await fps(page, 3000);
    await mover;
    await page.mouse.move(1430, 4);
    await page.locator('.armeria__nav a[href="/replicas"]').click();
    out.fps.apertura = await fps(page, 1200);
    out.fps.inpTrasClic_ms = await page.evaluate(() => Math.round(window.__m.inp));
    out.fps.tareasLargasTotal = (await metricas(page)).tareasLargas_gt50ms;
  }
  await ctx.close();
}
{
  const { ctx, page } = await contexto({ movil: false });
  await page.goto(`${base}/?nivel=b&intro=1`, { waitUntil: 'commit' });
  await page.waitForSelector('.armeria[data-hidratado="true"]');
  out.fps.intro = await fps(page, 3000);
  out.fps.introTareasLargas = (await metricas(page)).tareasLargas_gt50ms;
  await ctx.close();
}
// 4. Vigia: sin forzar nivel, cae al poster? Mueve el puntero 12 s y anota los cambios de nivel.
{
  const { ctx, page } = await contexto({ movil: false, almacen: VISTO });
  const t0 = Date.now();
  await page.goto(`${base}/`, { waitUntil: 'commit' });
  await page.waitForSelector('.armeria[data-hidratado="true"]');
  const muestras = [];
  for (let i = 0; i < 12; i++) {
    await page.mouse.move(100 + i * 90, 200 + i * 30, { steps: 5 });
    await page.waitForTimeout(1000);
    muestras.push([Date.now() - t0, await dato(page, 'data-nivel')]);
  }
  out.vigia = muestras.filter((m, i, a) => i === 0 || m[1] !== a[i - 1][1]);
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
