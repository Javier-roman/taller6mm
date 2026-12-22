// B6: demo de integración para tiendas (/demo/socio). Tienda ficticia + cargador del socio + panel del desarrollador.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('demo de integración para tiendas (/demo/socio)', () => {
  test('carga el iframe del configurador y el panel recibe los mensajes en vivo, sin errores de consola', async ({
    page,
  }) => {
    const errores: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errores.push(m.text());
    });
    page.on('pageerror', (e) => errores.push(e.message));

    const respuesta = await page.goto('/demo/socio');
    expect(respuesta?.status()).toBe(200);
    expect(respuesta?.headers()['x-robots-tag']).toMatch(/noindex/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Réplica AEG');
    await expect(page.getByText('Esta tienda es ficticia')).toBeVisible();

    // El cargador monta el iframe con las salvaguardas de ADR-0015.
    const marco = page.locator('#demo-banco iframe');
    await marco.scrollIntoViewIfNeeded();
    await expect(marco).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
    await expect(marco).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(marco).toHaveAttribute('src', /\/embed\/banco\?socio=tienda-demo&plataforma=m4a1&lang=es$/);
    const dentro = page.frameLocator('#demo-banco iframe');

    // `ready` llega al panel (el configurador aceptó el origen de la página) y se puede empezar un montaje.
    await expect(page.locator('#dev-eventos')).toContainText('ready', { timeout: 15_000 });
    await expect(dentro.locator('#sel-replica option').first()).toBeAttached({ timeout: 15_000 });
    await dentro.locator('#btn-empezar').click();
    await expect(page.locator('#dev-eventos li').filter({ hasText: 'build-changed' }).first()).toBeVisible({
      timeout: 10_000,
    });
    // Sin piezas, el panel no canta un «compatible» que nadie ha comprobado.
    await expect(page.locator('#dev-eventos')).toContainText('nada que comprobar');
    await expect(page.locator('#dev-eventos')).not.toContainText('compatible');
    await expect(page.locator('#dev-json')).toContainText('"type": "build-changed"');

    // Tema de la tienda: cambia la página y no rompe el iframe.
    await page.getByRole('button', { name: 'Tema oscuro de la tienda' }).click();
    await expect(page.locator('#demo-pagina')).toHaveAttribute('data-tema', 'oscuro');
    await expect(page.getByRole('button', { name: 'Tema oscuro de la tienda' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // El configurador recibe el tema (fondo oscuro del socio) y el iframe ajusta su alto al contenido (no los 640 px iniciales).
    await expect(dentro.locator('body')).toHaveCSS('background-color', 'rgb(22, 26, 31)');
    await expect.poll(async () => (await marco.boundingBox())?.height ?? 9999).toBeLessThan(640);
    expect(errores).toEqual([]);
  });

  test('la demo dice lo que no funciona, y deja de decirlo cuando funcione', async ({ page }) => {
    await page.goto('/demo/socio');
    await expect(page.locator('[data-lista="todavia-no"]')).toContainText('Montar accesorios');
    await expect(page.locator('#config-estado')).toBeVisible();
    const dentro = page.frameLocator('#demo-banco iframe');
    await expect(dentro.locator('#sel-replica option').first()).toBeAttached({ timeout: 15_000 });
    await dentro.locator('#btn-empezar').click();
    // Hoy el catálogo no tiene ranuras. Si este recuento deja de ser 0, ya se pueden montar piezas: actualiza ESTADO_DEMO
    // (lib/demo-socio.ts), el aviso de la página y el guion de docs/banco/demo-socio.md.
    await expect(dentro.locator('#banco-build')).toBeVisible();
    await expect(dentro.locator('#sel-ranura option')).toHaveCount(0);
  });

  test('el configurador solo se deja enmarcar por el origen de la propia demo (frame-ancestors exacto, sin comodines)', async ({
    request,
    baseURL,
  }) => {
    const res = await request.get('/embed/banco?socio=tienda-demo&plataforma=m4a1');
    expect(res.status()).toBe(200);
    const csp = res.headers()['content-security-policy'] ?? '';
    const ancestros = /frame-ancestors ([^;]*)/.exec(csp)?.[1]?.split(' ') ?? [];
    expect(ancestros).toContain(new URL(baseURL ?? '').origin);
    for (const o of ancestros) expect(o).toMatch(/^https?:\/\/[a-z0-9.-]+(:\d+)?$/);
    expect(csp).not.toContain('*');
    expect(res.headers()['x-frame-options']).toBeUndefined();

    // Un socio que no existe: 404 y sigue sin poder enmarcarse.
    const noExiste = await request.get('/embed/banco?socio=otra-tienda&plataforma=m4a1');
    expect(noExiste.status()).toBe(404);
    expect(noExiste.headers()['content-security-policy'] ?? '').toContain("frame-ancestors 'none'");
  });

  test('un origen no permitido no puede enmarcar el configurador (el navegador lo bloquea)', async ({
    page,
    baseURL,
  }) => {
    const destino = new URL('/embed/banco?socio=tienda-demo&plataforma=m4a1', baseURL).href;
    await page.route('http://tienda-ajena.test/**', (ruta) =>
      ruta.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><title>ajena</title><iframe id="f" src="${destino}" title="intento"></iframe>`,
      }),
    );
    await page.goto('http://tienda-ajena.test/');
    // Bloqueado por frame-ancestors: el marco queda en una página de error del navegador, sin el configurador.
    await expect
      .poll(
        () =>
          page
            .frames()
            .find((f) => f !== page.mainFrame())
            ?.url() ?? '',
        { timeout: 10_000 },
      )
      .toMatch(/^chrome-error:/);
  });

  test('sin infracciones graves de accesibilidad (WCAG 2.2 AA), también dentro del iframe', async ({ page }) => {
    await page.goto('/demo/socio');
    await expect(page.frameLocator('#demo-banco iframe').locator('#sel-replica option').first()).toBeAttached({
      timeout: 15_000,
    });
    const resultado = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
});
