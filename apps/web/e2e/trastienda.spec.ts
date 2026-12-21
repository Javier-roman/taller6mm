// E2E de la Trastienda (T1) contra Cloudflare local (workerd) y contra Node (E2E_TARGET=node): inicio de sesión correcto e incorrecto,
// bloqueo, límite de ritmo, cierre de sesión, CSRF, acceso sin sesión, ruta API protegida, cabeceras, axe y consola.
// Credenciales y secreto los genera playwright.config.ts en cada ejecución; las cuentas las crean scripts/e2e-trastienda.mjs.
import { randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

const BASE = process.env['E2E_ADMIN_EMAIL'] ?? '';
const CLAVE = process.env['E2E_ADMIN_PASSWORD'] ?? '';
const cuenta = (uso: 'sesion' | 'bloqueo') => `${uso}-${test.info().project.name}.${BASE}`;
const MENSAJE_ERROR = 'Correo o contraseña incorrectos.';

test.skip(process.env['E2E_TRASTIENDA_EXTERNA'] === '1', 'servidor externo: sin cuentas de prueba conocidas');

// Una IP simulada nueva por prueba (RFC 5737): el límite de ritmo de la Trastienda cuenta por cliente y las pruebas no se pisan.
test.beforeEach(async ({ context }) => {
  const ip = `203.0.113.${1 + ((randomBytes(1)[0] ?? 0) % 253)}`;
  await context.setExtraHTTPHeaders({ 'cf-connecting-ip': ip, 'x-forwarded-for': ip });
});

async function entrar(page: Page, correo: string, contrasena: string) {
  await page.goto('/trastienda/entrar');
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña').fill(contrasena);
  await page.getByRole('button', { name: 'Entrar' }).click();
}
const tokenCsrf = (page: Page) => page.locator('input[name="csrf"]').first().inputValue();
const sesionDe = async (page: Page) => (await page.context().cookies()).find((c) => /t6_sesion$/.test(c.name));

test.describe('sin sesión', () => {
  test('todo lo demás da la misma respuesta exista o no: 303 a la entrada en GET y 404 en el resto', async ({
    request,
    baseURL,
  }) => {
    const rutas = [
      '/trastienda',
      '/trastienda/api/yo',
      '/trastienda/inexistente',
      '/trastienda/salir',
      '/trastienda/a/b/c',
      '/trastienda.html', // con build.format 'file' Astro lo enruta a la página de la raíz: no esquiva el middleware
      '/trastienda/entrar.html',
    ];
    for (const ruta of rutas) {
      const r = await request.get(ruta, { maxRedirects: 0 });
      expect(r.status(), ruta).toBe(303);
      expect(r.headers()['location'], ruta).toBe('/trastienda/entrar');
      expect(r.headers()['cache-control'], ruta).toBe('no-store');
    }
    for (const ruta of ['/trastienda/salir', '/trastienda/api/yo', '/trastienda/inexistente']) {
      const r = await request.post(ruta, {
        maxRedirects: 0,
        headers: { origin: new URL(baseURL ?? 'http://127.0.0.1').origin },
      });
      expect(r.status(), ruta).toBe(404);
    }
  });

  test('la entrada lleva las cabeceras de seguridad, no se indexa y no se cachea', async ({ request }) => {
    const r = await request.get('/trastienda/entrar');
    expect(r.status()).toBe(200);
    const h = r.headers();
    expect(h['cache-control']).toBe('no-store');
    expect(h['x-robots-tag']).toMatch(/noindex, nofollow/);
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['content-security-policy']).toContain("default-src 'self'");
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['content-security-policy']).not.toContain('unsafe-inline');
    expect(h['vary'] ?? '').toMatch(/cookie/i);
    expect(await r.text()).toMatch(/<meta name="robots" content="noindex/);
  });

  test('la web pública no enlaza ni menciona la Trastienda', async ({ request }) => {
    for (const ruta of ['/', '/buscar', '/robots.txt', '/sitemap.xml']) {
      const r = await request.get(ruta);
      expect((await r.text()).toLowerCase(), ruta).not.toContain('trastienda');
    }
  });

  test('la entrada carga sin errores de consola, con teclado completo y sin infracciones de axe', async ({ page }) => {
    const errores: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto('/trastienda/entrar');
    await expect(page).toHaveTitle(/Entrar · Taller6mm/);
    await expect(page.getByRole('heading', { level: 1, name: 'Acceso a la Trastienda' })).toBeVisible();
    await page.keyboard.press('Tab'); // «Saltar al contenido»
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Correo')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Contraseña')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeFocused();
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
    expect(errores).toEqual([]);
  });
});

test.describe('inicio de sesión', () => {
  test('contraseña incorrecta y cuenta inexistente: el mismo 401 y el mismo mensaje', async ({ page }) => {
    const mala = `Tx-${randomBytes(12).toString('base64url')}`;
    await entrar(page, cuenta('sesion'), mala);
    await expect(page.getByRole('alert')).toContainText(MENSAJE_ERROR);
    const textoA = await page.getByRole('alert').textContent();
    await entrar(page, `nadie-${randomBytes(3).toString('hex')}@ejemplo.test`, mala);
    await expect(page.getByRole('alert')).toContainText(MENSAJE_ERROR);
    expect(await page.getByRole('alert').textContent()).toBe(textoA);
    expect(await sesionDe(page)).toBeUndefined();
    await expect(page.getByLabel('Contraseña')).toHaveValue(''); // nunca se devuelve la contraseña en el formulario
    expect(await page.content()).not.toContain(mala);
  });

  test('correcto: «quién soy», cookie HttpOnly con SameSite=Lax, API protegida y cierre con revocación en servidor', async ({
    page,
    request,
    baseURL,
  }) => {
    const errores: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    await entrar(page, cuenta('sesion'), CLAVE);
    await expect(page).toHaveURL(/\/trastienda$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Trastienda' })).toBeVisible();
    await page.getByText('Mi sesión').click();
    await expect(page.locator('[data-campo="correo"]')).toHaveText(cuenta('sesion'));
    await expect(page.locator('[data-campo="rol"]')).toHaveText('Administrador');

    const cookie = await sesionDe(page);
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Lax');
    expect(cookie?.path).toBe('/');
    expect(cookie?.secure).toBe(!/^http:\/\/(?:127\.0\.0\.1|localhost)/.test(baseURL ?? '')); // http en localhost: sin Secure
    expect(await page.evaluate(() => document.cookie)).toBe(''); // HttpOnly: el JS de la página no la ve

    const yo = await page.request.get('/trastienda/api/yo');
    expect(yo.status()).toBe(200);
    expect(yo.headers()['cache-control']).toBe('no-store');
    expect((await yo.json()).usuario).toEqual({ email: cuenta('sesion'), rol: 'admin' });

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
    expect(errores).toEqual([]);

    // Con sesión, la entrada redirige al «quién soy».
    await page.goto('/trastienda/entrar');
    await expect(page).toHaveURL(/\/trastienda$/);

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/trastienda\/entrar$/);
    expect(await sesionDe(page)).toBeUndefined();
    // La cookie vieja ya no vale en el servidor (revocada, no solo borrada del navegador).
    const vieja = await request.get('/trastienda/api/yo', {
      maxRedirects: 0,
      headers: { cookie: `${cookie?.name}=${cookie?.value}` },
    });
    expect(vieja.status()).toBe(303);
  });
});

test.describe('CSRF y origen', () => {
  async function conSesion(page: Page) {
    await entrar(page, cuenta('sesion'), CLAVE);
    await expect(page).toHaveURL(/\/trastienda$/);
    return tokenCsrf(page);
  }
  const post = (req: APIRequestContext, form: Record<string, string>, headers: Record<string, string>) =>
    req.post('/trastienda/salir', { form, headers, maxRedirects: 0 });

  test('cerrar sesión sin token, con token ajeno o desde otro origen: 403 y la sesión sigue viva', async ({
    page,
    baseURL,
  }) => {
    const csrf = await conSesion(page);
    const propio = { origin: new URL(baseURL ?? 'http://127.0.0.1').origin };
    expect((await post(page.request, {}, propio)).status()).toBe(403);
    expect((await post(page.request, { csrf: 'x'.repeat(64) }, propio)).status()).toBe(403);
    expect((await post(page.request, { csrf }, { origin: 'https://sitio-malo.example' })).status()).toBe(403);
    expect((await post(page.request, { csrf }, {})).status()).toBe(403); // sin Origin
    expect((await page.request.get('/trastienda/api/yo')).status()).toBe(200);
    // Con sesión, la entrada no abre otra sesión encima (con cualquier método).
    const otra = await page.request.post('/trastienda/entrar', {
      form: { csrf, correo: cuenta('sesion'), contrasena: CLAVE },
      headers: propio,
      maxRedirects: 0,
    });
    expect(otra.status()).toBe(303);
    expect(otra.headers()['location']).toBe('/trastienda');
    expect((await post(page.request, { csrf }, propio)).status()).toBe(303); // con todo en regla, sí
  });

  test('cuerpo demasiado grande: 413, también con Transfer-Encoding chunked (sin Content-Length)', async ({
    page,
    baseURL,
  }) => {
    await page.goto('/trastienda/entrar');
    const csrf = await tokenCsrf(page);
    const base = new URL(baseURL ?? 'http://127.0.0.1');
    const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
    const grande = `csrf=${csrf}&relleno=${'x'.repeat(64 * 1024)}`;
    const conLongitud = await page.request.post('/trastienda/entrar', {
      data: grande,
      headers: { origin: base.origin, 'content-type': 'application/x-www-form-urlencoded' },
      maxRedirects: 0,
    });
    expect(conLongitud.status()).toBe(413);
    const ip = `203.0.113.${1 + ((randomBytes(1)[0] ?? 0) % 253)}`;
    const estado = await new Promise<number>((resolver, rechazar) => {
      const req = httpRequest(
        {
          host: base.hostname,
          port: Number(base.port || 80),
          path: '/trastienda/entrar',
          method: 'POST',
          headers: {
            origin: base.origin,
            cookie,
            'content-type': 'application/x-www-form-urlencoded',
            'transfer-encoding': 'chunked',
            'cf-connecting-ip': ip,
            'x-forwarded-for': ip,
          },
        },
        (res) => {
          res.resume();
          resolver(res.statusCode ?? 0);
        },
      );
      req.on('error', rechazar);
      for (let i = 0; i < 8; i++)
        req.write(i === 0 ? `csrf=${csrf}&relleno=${'x'.repeat(8 * 1024)}` : 'x'.repeat(8 * 1024));
      req.end();
    });
    expect(estado).toBe(413);
  });

  test('el formulario de entrada también exige token: sin él, 403 y sin sesión', async ({ page, baseURL }) => {
    await page.goto('/trastienda/entrar');
    const r = await page.request.post('/trastienda/entrar', {
      form: { correo: cuenta('sesion'), contrasena: CLAVE },
      headers: { origin: new URL(baseURL ?? 'http://127.0.0.1').origin },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(403);
    expect(await sesionDe(page)).toBeUndefined();
  });
});

test.describe('freno al fuerza bruta', () => {
  test('cinco fallos bloquean la cuenta: ni la contraseña correcta entra, y el mensaje es el de siempre', async ({
    page,
  }) => {
    for (let i = 0; i < 5; i++) {
      await entrar(page, cuenta('bloqueo'), `Tx-${randomBytes(12).toString('base64url')}`);
      await expect(page.getByRole('alert')).toContainText(MENSAJE_ERROR);
    }
    await entrar(page, cuenta('bloqueo'), CLAVE);
    await expect(page.getByRole('alert')).toContainText(MENSAJE_ERROR);
    expect(await sesionDe(page)).toBeUndefined();
  });

  test('más de 10 intentos desde la misma IP en la ventana: 429 con Retry-After', async ({ page }) => {
    let estado = 0;
    for (let i = 0; i < 11 && estado !== 429; i++) {
      await page.goto('/trastienda/entrar');
      await page.getByLabel('Correo').fill(`x${i}-${randomBytes(3).toString('hex')}@ejemplo.test`);
      await page.getByLabel('Contraseña').fill(`Tx-${randomBytes(12).toString('base64url')}`);
      const [respuesta] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/trastienda/entrar') && r.request().method() === 'POST'),
        page.getByRole('button', { name: 'Entrar' }).click(),
      ]);
      estado = respuesta.status();
      if (estado === 429) expect(Number(respuesta.headers()['retry-after'])).toBeGreaterThan(0);
    }
    expect(estado).toBe(429);
    await expect(page.getByRole('alert')).toContainText('Demasiados intentos');
  });
});
