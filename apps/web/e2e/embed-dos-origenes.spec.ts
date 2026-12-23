// Validación que exige el ADR-0015: el Banco dentro de la página de una tienda servida desde OTRO origen. La tienda es un
// servidor mínimo en el puerto que la lista del socio de demostración permite (4400) y en otro que no está en ella.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
test.skip(
  ({ viewport }) => (viewport?.width ?? 0) < 1000,
  'Solo escritorio: es la misma página y el puerto 4400 es único',
);

// Sin las cabeceras de IP simulada del proyecto: en una petición CORS obligarían a un preflight que una tienda real no hace.
test.use({ extraHTTPHeaders: {} });

const PERMITIDO = 4400;
const servidores: Server[] = [];
let ajeno = 0;

/** Página de tienda: el fragmento de docs/banco/embebido.md y un registro de los eventos del cargador. */
const tienda =
  (banco: string, csp: string | null, integridad = '') =>
  (puerto: number) =>
    new Promise<number>((listo, fallo) => {
      const s = createServer((_req, res) => {
        res.setHeader('content-type', 'text/html; charset=utf-8');
        if (csp) res.setHeader('content-security-policy', csp);
        res.end(`<!doctype html><title>Tienda</title><h1>Tienda ficticia</h1>
<div id="banco" data-taller6mm-banco data-socio="tienda-demo" data-plataforma="m4a1"></div>
<script nonce="t">window.eventos=[];for(const t of ['ready','build-changed','error'])
document.getElementById('banco').addEventListener('taller6mm:'+t,e=>eventos.push([t,e.detail]));</script>
<script src="${banco}/embed/loader.js" ${integridad} async></script>`);
      });
      servidores.push(s);
      s.once('error', fallo);
      s.listen(puerto, '127.0.0.1', () => listo((s.address() as AddressInfo).port));
    });

const eventos = (page: Page) =>
  page.evaluate(() => (window as unknown as { eventos: [string, unknown][] }).eventos.map((e) => e[0]));

test.beforeAll(async ({ baseURL }, info) => {
  if (info.project.name !== 'escritorio-1440') return; // el 4400 solo lo puede abrir un proyecto
  const banco = new URL(baseURL ?? '').origin;
  // CSP estricta de tienda con lo MÍNIMO que hay que añadir para el Banco: script-src y frame-src.
  await tienda(banco, `default-src 'self'; script-src 'nonce-t' ${banco}; frame-src ${banco}`)(PERMITIDO);
  ajeno = await tienda(banco, null)(0);
});
test.afterAll(() => {
  for (const s of servidores) s.close();
});

test('desde un origen permitido carga, se saluda y avisa de los cambios, también con CSP estricta en la tienda', async ({
  page,
}) => {
  const errores: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.goto(`http://127.0.0.1:${PERMITIDO}/`);
  await expect.poll(() => eventos(page)).toContain('ready');
  const banco = page.frameLocator('iframe');
  await expect(banco.getByRole('button', { name: 'Sacarla de la caja' })).toBeVisible();
  await banco.getByRole('button', { name: 'Sacarla de la caja' }).click();
  await expect.poll(() => eventos(page)).toContain('build-changed');
  expect(errores).toEqual([]);
});

test('un montaje restaurado antes de `ready` llega al Banco', async ({ page }) => {
  await page.goto(`http://127.0.0.1:${PERMITIDO}/`);
  await expect.poll(() => eventos(page)).toContain('ready');
  const banco = page.frameLocator('iframe');
  await expect(banco.getByRole('button', { name: 'Sacarla de la caja' })).toBeVisible();
  await banco.getByRole('button', { name: 'Sacarla de la caja' }).click();
  await expect.poll(() => eventos(page)).toContain('build-changed');
  await page.evaluate(() => {
    const w = window as unknown as {
      eventos: [string, { build: unknown }][];
      Taller6mmBanco: { mount(el: Element, o: object): { setBuild(b: unknown): void } };
    };
    const build = w.eventos.filter((e) => e[0] === 'build-changed').at(-1)?.[1].build;
    const otro = document.createElement('div');
    otro.id = 'segundo';
    document.body.insertBefore(otro, document.body.firstChild);
    // Lo que hace una tienda que guarda el montaje: montar y restaurar en la misma línea.
    w.Taller6mmBanco.mount(otro, { socio: 'tienda-demo', plataforma: 'm4a1' }).setBuild(build);
  });
  await expect(page.frameLocator('#segundo iframe').locator('[data-titulo]')).toContainText('SOPMOD M4');
});

test('una sola réplica arranca puesta y la tienda no recibe ningún montaje hasta que se cambia algo', async ({
  page,
}) => {
  await page.goto(`http://127.0.0.1:${PERMITIDO}/`);
  await page.evaluate(() => {
    const w = window as unknown as {
      eventos: [string, unknown][];
      Taller6mmBanco: { mount(el: Element, o: object): unknown };
    };
    const otro = document.createElement('div');
    otro.id = 'unica';
    for (const t of ['ready', 'build-changed'])
      otro.addEventListener(`taller6mm:${t}`, () => w.eventos.push([`unica:${t}`, null]));
    document.body.insertBefore(otro, document.body.firstChild);
    w.Taller6mmBanco.mount(otro, { socio: 'tienda-demo', plataforma: 'm4-ejemplo' });
  });
  const banco = page.frameLocator('#unica iframe');
  await expect(banco.locator('[data-nivel]').first()).toContainText('sin piezas');
  await expect.poll(() => eventos(page)).toContain('unica:ready');
  expect(await eventos(page)).not.toContain('unica:build-changed');
  await banco.locator('[data-foco="ranura:optic"]').click();
  await banco.locator('[data-foco="pieza:reflex-abierto"]').click();
  await expect.poll(() => eventos(page)).toContain('unica:build-changed');
});

test('desde un origen que no está en la lista, el navegador bloquea el marco y la tienda recibe `error`', async ({
  page,
}) => {
  await page.goto(`http://127.0.0.1:${ajeno}/`);
  await expect.poll(() => eventos(page), { timeout: 15_000 }).toEqual(['error']);
  await expect(page.frameLocator('iframe').locator('#contenido')).toHaveCount(0);
});

test('el resto del sitio sigue sin poder enmarcarse desde el origen permitido', async ({ page, baseURL }) => {
  await page.goto(`http://127.0.0.1:${PERMITIDO}/`);
  await page.evaluate((src) => {
    const f = document.createElement('iframe');
    f.id = 'portada';
    f.src = src;
    document.body.appendChild(f);
  }, `${baseURL}/catalogo`);
  await expect(page.locator('#portada')).toBeAttached();
  await expect(page.frameLocator('#portada').locator('main')).toHaveCount(0);
});

test('el cargador admite `integrity` (SRI) desde otro origen', async ({ page, request }) => {
  const { createHash } = await import('node:crypto');
  const r = await request.get('/embed/loader.js');
  expect(r.headers()['access-control-allow-origin']).toBe('*');
  const huella = `sha384-${createHash('sha384')
    .update(await r.body())
    .digest('base64')}`;
  await page.goto(`http://127.0.0.1:${ajeno}/`);
  const carga = (integrity: string) =>
    page.evaluate(
      ({ src, integrity }) =>
        new Promise<boolean>((ok) => {
          const s = document.createElement('script');
          Object.assign(s, {
            src,
            integrity,
            crossOrigin: 'anonymous',
            onload: () => ok(true),
            onerror: () => ok(false),
          });
          document.head.appendChild(s);
        }),
      { src: r.url(), integrity },
    );
  expect(await carga(huella)).toBe(true);
  expect(await carga(`sha384-${'A'.repeat(64)}`)).toBe(false);
});
