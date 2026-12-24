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
    const sacar = dentro.getByRole('button', { name: 'Sacarla de la caja' });
    await expect(sacar).toBeVisible({ timeout: 15_000 });
    await sacar.click();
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
    // El configurador recibe el tema del socio.
    await expect
      .poll(() =>
        dentro.locator('html').evaluate((h) => getComputedStyle(h).getPropertyValue('--t6m-partner-surface').trim()),
      )
      .toBe('#161a1f');
    expect(errores).toEqual([]);
  });

  test('la demo dice qué funciona, y es verdad: en la SOPMOD se monta una pieza y la web de la tienda se entera', async ({
    page,
  }) => {
    await page.goto('/demo/socio');
    await expect(page.locator('[data-lista="hoy"]')).toContainText('SOPMOD M4');
    await expect(page.locator('#config-estado')).toContainText('SOPMOD M4');
    const dentro = page.frameLocator('#demo-banco iframe');
    await dentro.getByRole('button', { name: 'Sacarla de la caja' }).click({ timeout: 15_000 });
    await expect(dentro.locator('[data-titulo]')).toContainText('SOPMOD M4');
    // En la lista, que existe a cualquier ancho del iframe.
    const lista = dentro.getByRole('button', { name: 'Ver como lista' });
    if (await lista.isEnabled()) await lista.click();
    await dentro.getByRole('button', { name: /^Montar: Tokyo Marui MTD.* en raíl superior$/ }).click();
    await expect(page.locator('#dev-eventos')).toContainText('1 pieza · resultado: compatible');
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
    await expect(
      page.frameLocator('#demo-banco iframe').getByRole('button', { name: 'Sacarla de la caja' }),
    ).toBeVisible({ timeout: 15_000 });
    const resultado = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(graves.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
});
