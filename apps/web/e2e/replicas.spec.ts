// Fichas de réplica con visor 3D (MVP, solo preview): estado de publicación, atribución CC, visor accesible por teclado,
// alternativa 2D (sin WebGL2, carga fallida o a elección), rutas de los modelos y 404. El 3D necesita los binarios en el R2 local
// (`pnpm --filter @taller6mm/web replicas:local`): sin ellos (CI) esas pruebas se saltan con motivo, y las del HTML, las rutas
// y el 2D siguen corriendo. El comportamiento de PRODUCCIÓN (no servir nada que no sea «publico») se prueba con los tests de
// Vitest de `lib/replicas-web` y de las consultas, y a mano con `wrangler dev --var ENVIRONMENT:production` (ver el informe).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const datos = JSON.parse(
  readFileSync(path.join(import.meta.dirname, '..', 'src', 'components', 'replicas', 'replicas-web.json'), 'utf8'),
) as { replicas: Record<string, { lod0: { archivo: string; sha12: string } }> };
const ruta = (slug: string, archivo: string, sha12: string) => `/assets/replicas/${sha12}/${slug}/${archivo}`;
const glb = (slug: string) => {
  const r = datos.replicas[slug];
  if (!r) throw new Error(slug);
  return ruta(slug, r.lod0.archivo, r.lod0.sha12);
};
const CINCO = ['ak105-lamoot', 'akm-lamoot', 'glock-locarem', 'mk18-mrm0lten', 'pistola-1911-solid3ddd'];
// Revisión de fidelidad (ADR-0011): AK-105 y la pistola tipo Glock están «interno» hasta corregirlas; en preview se ven tres.
const VISIBLES = ['akm-lamoot', 'mk18-mrm0lten', 'pistola-1911-solid3ddd'];
const RETIRADAS = ['ak105-lamoot', 'glock-locarem'];

function vigilar(page: Page) {
  const errores: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || /Content Security Policy|Refused to/i.test(m.text())) errores.push(m.text());
  });
  page.on('pageerror', (e) => errores.push(e.message));
  return errores;
}

async function sinInfracciones(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(r.violations).toEqual([]);
}

async function hayBinarios(request: Page['request']) {
  return (await request.get(glb('akm-lamoot'))).status() === 200;
}

test.describe('ficha de réplica (HTML del servidor)', () => {
  test('las tres visibles responden 200 con T0 visible, aviso de modelo ilustrativo y sin cotas ni marca inventadas', async ({
    page,
  }) => {
    for (const slug of VISIBLES) {
      const res = await page.goto(`/replicas/${slug}`);
      expect(res?.status(), slug).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('[data-nivel="T0"]').first()).toBeVisible();
      await expect(page.locator('[data-aviso-ilustrativo]')).toContainText('Proporciones aproximadas, sin medidas');
      await expect(page.locator('[data-seccion-modelo]')).toContainText('no la réplica exacta');
      await expect(page.locator('[data-cota="conocida"]'), `${slug}: sin cotas conocidas`).toHaveCount(0);
      const html = await page.content();
      expect(html).not.toContain('sin-marca');
      expect(await page.locator('body').innerText()).not.toMatch(/(^|[^A-Za-z\d])\d+(?:[.,]\d+)?\s?mm\b/); // ninguna medida en mm sin fuente
      await expect(page.locator('[data-estado-publicacion="preview"]')).toContainText('Solo en pruebas');
    }
  });

  test('la CC BY lleva la atribución exacta (título, autor, enlaces, licencia, «Modificado») y «derivada de»', async ({
    page,
  }) => {
    await page.goto('/replicas/mk18-mrm0lten');
    const atr = page.locator('[data-atribucion]');
    await expect(atr).toContainText('«M4A1 Carbine» de MrM0lten');
    await expect(atr).toContainText('CC BY 4.0');
    await expect(atr).toContainText('Modificado: retexturizado');
    await expect(atr.locator('a[href="https://creativecommons.org/licenses/by/4.0/"]')).toHaveCount(1);
    await expect(atr.locator('a[href^="https://sketchfab.com/3d-models/m4a1-carbine"]')).toHaveCount(1);
    await expect(atr.locator('a').first()).toHaveAttribute('rel', /noopener/);
    await expect(page.locator('[data-derivada]')).toContainText('Derivada de «M4A1 Carbine» de MrM0lten');
    // Nada de procedencia interna en la respuesta (motivos de «no publicable», ramas, URLs de descarga, verificación).
    const html = (await page.content()).toLowerCase();
    for (const interno of [
      'huggingface',
      'objaverse',
      'worktree',
      'revisión humana de procedencia que exige',
      'publishable',
    ])
      expect(html, interno).not.toContain(interno);
  });

  test('la CC0 muestra su licencia', async ({ page }) => {
    await page.goto('/replicas/akm-lamoot');
    await expect(page.locator('[data-origen-modelo]')).toContainText('CC0 1.0');
    await expect(page.locator('[data-derivada]')).toContainText('Derivada de «High-poly AK-47» de Lamoot');
  });

  test('sin JS el 2D sale ya en el HTML (imagen con dimensiones y texto alternativo)', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/replicas/pistola-1911-solid3ddd');
    const img = page.locator('img[data-vista2d]');
    await expect(img).toHaveAttribute('width', '1200');
    await expect(img).toHaveAttribute('height', '800');
    await expect(img).toHaveAttribute('alt', /imagen ilustrativa sin medidas/);
    await ctx.close();
  });

  test('la ficha de plataforma lista sus réplicas con su nivel y la búsqueda y el sitemap las incluyen', async ({
    page,
    request,
  }) => {
    await page.goto('/plataformas/m4a1');
    const enlace = page.getByRole('main').getByRole('link', { name: 'Carabina AR corta con RIS', exact: true });
    await expect(enlace).toHaveAttribute('href', '/replicas/mk18-mrm0lten');
    await expect(
      page
        .locator('main li', { has: page.getByRole('link', { name: 'Carabina AR corta con RIS', exact: true }) })
        .locator('[data-nivel="T0"]'),
    ).toBeVisible();
    await page.goto('/buscar?tipo=replica');
    await expect(page.getByRole('status')).toContainText('69 resultados');
    await page.goto('/buscar?q=carabina');
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Carabina AR corta con RIS', exact: true }),
    ).toBeVisible();
    // La pistola tipo Glock está «interno»: ni aparece en la búsqueda (las Glock del catálogo sí) ni tiene ficha.
    await page.goto('/buscar?tipo=replica&q=glock');
    await expect(page.getByRole('status')).toContainText('resultado');
    for (const slug of RETIRADAS) await expect(page.locator(`main a[href="/replicas/${slug}"]`)).toHaveCount(0);
    const xml = await (await request.get('/sitemap.xml')).text();
    for (const slug of VISIBLES) expect(xml).toContain(`/replicas/${slug}`);
    for (const slug of RETIRADAS) expect(xml).not.toContain(`/replicas/${slug}`);
  });

  test('las retiradas («interno») dan 404 y su modelo no se sirve', async ({ page, request }) => {
    for (const slug of RETIRADAS) {
      expect((await page.goto(`/replicas/${slug}`))?.status(), slug).toBe(404);
      expect((await request.get(glb(slug))).status(), `${slug} (modelo)`).toBe(404);
    }
  });

  test('una réplica inexistente o con slug hostil da 404 con el marco del catálogo', async ({ page }) => {
    for (const slug of ['no-existe', '..%2Fx', "x'--", 'A']) {
      const res = await page.goto(`/replicas/${slug}`);
      expect(res?.status(), slug).toBe(404);
    }
  });

  test("'wasm-unsafe-eval' solo está en la CSP de la ficha de réplica, no en el resto del sitio", async ({
    request,
  }) => {
    const scriptSrc = async (url: string) => {
      const r = await request.get(url);
      const csp = r.headers()['content-security-policy'] ?? '';
      return csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
    };
    expect(await scriptSrc('/replicas/akm-lamoot')).toContain("'wasm-unsafe-eval'");
    expect(await scriptSrc('/replicas/akm-lamoot')).toContain("'self'");
    for (const otra of ['/', '/buscar', '/plataformas/m4a1', '/sistema']) {
      expect(await scriptSrc(otra), otra).not.toContain('wasm-unsafe-eval');
    }
  });

  test('accesibilidad WCAG 2.2 AA de la ficha en su estado inicial', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('t6-visor-modo', '2d'));
    await page.goto('/replicas/pistola-1911-solid3ddd');
    await expect(page.locator('[data-visor="2d"]')).toBeVisible();
    await sinInfracciones(page);
  });
});

test.describe('rutas de los modelos', () => {
  test('GLB y vistas: tipo, caché inmutable y 404 para lo que no está en el manifiesto', async ({ request }) => {
    test.skip(!(await hayBinarios(request)), 'Faltan los binarios en el R2 local (pnpm replicas:local)');
    const r = await request.get(glb('akm-lamoot'));
    expect(r.headers()['content-type']).toBe('model/gltf-binary');
    expect(r.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(r.headers()['etag']).toBeTruthy();
    const r304 = await request.get(glb('akm-lamoot'), { headers: { 'if-none-match': r.headers()['etag'] ?? '' } });
    expect(r304.status()).toBe(304);
    const buf = await r.body();
    expect(buf.subarray(0, 4).toString('latin1')).toBe('glTF');
  });

  test('rutas fuera de la lista blanca no llegan a R2: 404', async ({ request }) => {
    for (const p of [
      '/assets/replicas/000000000000/akm-lamoot/akm-lamoot.glb',
      '/assets/replicas/0123456789ab/../akm-lamoot.glb',
      '/assets/replicas/0123456789ab/akm-lamoot/%2e%2e%2fx.glb',
      '/assets/replicas/',
    ])
      expect((await request.get(p)).status(), p).toBe(404);
  });
});

test.describe('visor', () => {
  test('sin WebGL2 se queda en las vistas 2D y lo dice', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, ...resto: unknown[]) {
        if (tipo === 'webgl2') return null;
        return (original as (...a: unknown[]) => unknown).call(this, tipo, ...resto) as never;
      } as typeof original;
    });
    await page.goto('/replicas/akm-lamoot');
    await expect(page.locator('[data-visor-aviso]')).toContainText('WebGL2');
    await expect(page.locator('[data-visor="2d"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ver en 3D' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('canvas')).toHaveCount(0);
    await sinInfracciones(page);
  });

  test('si falla la carga del modelo vuelve a 2D con un aviso', async ({ page }) => {
    await page.route('**/assets/replicas/**/*.glb', (route) => route.abort());
    await page.goto('/replicas/akm-lamoot');
    await expect(page.locator('[data-visor-aviso]')).toContainText('No se ha podido cargar el modelo 3D', {
      timeout: 20_000,
    });
    await expect(page.locator('[data-visor="2d"]')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
  });

  test('con WebGL2 y binarios: 3D real, teclado, 2D a elección, movimiento reducido y sin errores de CSP', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(!(await hayBinarios(request)), 'Faltan los binarios en el R2 local (pnpm replicas:local)');
    test.setTimeout(90_000);
    const errores = vigilar(page);
    await page.goto('/replicas/akm-lamoot');
    const visor = page.locator('[data-visor="3d"]');
    await expect(visor).toBeVisible({ timeout: 40_000 });
    await expect(page.locator('canvas')).toHaveCount(1);
    // En 3D no hay imagen 2D visible (ADR-0009: nunca los dos a la vez).
    await expect(page.locator('img[data-vista2d]')).toBeHidden();

    const caja = page.locator('[data-visor-3d="listo"]');
    await expect(caja).toHaveAttribute('role', 'application');
    await expect(caja).toHaveAttribute('aria-label', /flechas giran/);
    await caja.focus();
    const estado = page.locator('p.t6-sr');
    await page.keyboard.press('ArrowRight');
    await expect(estado).toHaveText('Vista girada a la derecha.');
    await page.keyboard.press('ArrowUp');
    await expect(estado).toHaveText('Vista girada hacia arriba.');
    await page.keyboard.press('+');
    await expect(estado).toHaveText('Ampliación 120 %.');
    await page.keyboard.press('-');
    await page.keyboard.press('0');
    await expect(estado).toHaveText('Vista restablecida.');
    await page.getByRole('button', { name: 'Girar a la izquierda' }).click();
    await expect(estado).toHaveText('Vista girada a la izquierda.');

    // Gesto de ratón: arrastrar no rompe nada.
    const caja2 = await caja.boundingBox();
    if (caja2) {
      await page.mouse.move(caja2.x + caja2.width / 2, caja2.y + caja2.height / 2);
      await page.mouse.down();
      await page.mouse.move(caja2.x + caja2.width / 2 + 80, caja2.y + caja2.height / 2 + 20, { steps: 5 });
      await page.mouse.up();
    }
    await sinInfracciones(page);
    await page.screenshot({
      path: path.join(
        import.meta.dirname,
        '..',
        '..',
        '..',
        'docs',
        'informes',
        'capturas',
        'fase-2-replicas',
        `visor-3d-${testInfo.project.name}.png`,
      ),
      fullPage: false,
    });

    // A elección: 2D, con sus vistas.
    await page.getByRole('button', { name: 'Ver en 2D' }).click();
    await expect(page.locator('[data-visor="2d"]')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await page.getByRole('button', { name: 'Frontal' }).click();
    await expect(page.locator('img[data-vista2d="frontal"]')).toBeVisible();
    expect(errores).toEqual([]);

    // Recordar la preferencia: recarga y sigue en 2D sin cargar el modelo.
    await page.reload();
    await expect(page.locator('[data-visor="2d"]')).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.locator('canvas')).toHaveCount(0);
  });

  test('con prefers-reduced-motion no hay giro automático', async ({ page, request }) => {
    test.skip(!(await hayBinarios(request)), 'Faltan los binarios en el R2 local (pnpm replicas:local)');
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/replicas/pistola-1911-solid3ddd');
    await expect(page.locator('[data-visor="3d"]')).toBeVisible({ timeout: 40_000 });
    await expect(page.getByRole('switch', { name: /giro/i })).toHaveCount(0);
  });

  test('con el giro permitido, hay botón para detenerlo', async ({ page, request }) => {
    test.skip(!(await hayBinarios(request)), 'Faltan los binarios en el R2 local (pnpm replicas:local)');
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/replicas/pistola-1911-solid3ddd');
    await expect(page.locator('[data-visor="3d"]')).toBeVisible({ timeout: 40_000 });
    // Interruptor de etiqueta fija: cambia su estado, no su texto.
    const interruptor = page.getByRole('switch', { name: 'Giro automático' });
    await expect(interruptor).toHaveAttribute('aria-checked', 'true');
    await interruptor.click();
    await expect(interruptor).toHaveAttribute('aria-checked', 'false');
  });
});

// Producción (opcional): `E2E_PRODUCCION_URL=http://127.0.0.1:<puerto>` con un servidor arrancado con
// `wrangler dev --var ENVIRONMENT:production` sobre la misma build. Nada que no sea «publico» se sirve ni se lista.
test.describe('producción no sirve lo que está en preview', () => {
  const base = process.env['E2E_PRODUCCION_URL'];
  test.skip(!base, 'Define E2E_PRODUCCION_URL para ejecutar estas pruebas contra una instancia en modo producción');

  test('fichas, modelos, búsqueda, sitemap y listas de plataforma', async ({ request }) => {
    for (const slug of CINCO) {
      expect((await request.get(`${base}/replicas/${slug}`)).status(), slug).toBe(404);
      expect((await request.get(`${base}${glb(slug)}`)).status(), slug).toBe(404);
    }
    const xml = await (await request.get(`${base}/sitemap.xml`)).text();
    expect(xml).not.toContain('/replicas/');
    const api = await (await request.get(`${base}/api/buscar?tipo=replica`)).json();
    expect(api.total).toBe(0);
    const plat = await (await request.get(`${base}/plataformas/m4a1`)).text();
    expect(plat).not.toContain('mk18-mrm0lten');
  });
});
