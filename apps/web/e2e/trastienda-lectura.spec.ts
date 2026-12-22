// E2E de la lectura del catálogo en la Trastienda (T2) contra el servidor Node (E2E_TARGET=node): acceso sin sesión, roles staff y
// admin, listas con filtro, orden y paginación, fichas con cotas «sin dato» e historial, parámetros inválidos con aviso, escapado de
// texto hostil, cabeceras, límite de ritmo, axe, teclado y consola. Los datos de ejemplo (`is_demo`) los siembra scripts/e2e-trastienda.mjs
// con ids generados por ejecución; el sufijo se recalcula aquí del correo base (aleatorio en cada ejecución).
import { createHash, randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const BASE = process.env['E2E_ADMIN_EMAIL'] ?? '';
const CLAVE = process.env['E2E_ADMIN_PASSWORD'] ?? '';
const X = createHash('sha256').update(BASE).digest('hex').slice(0, 8);
const id = (n: string) => `e2e-${n}-${X}`;
const cuenta = (uso: 'lectura' | 'staff' | 'ritmo') => `${uso}-${test.info().project.name}.${BASE}`;
const HOSTIL = '<img src=x onerror=alert(1)>';

test.skip(process.env['E2E_TARGET'] !== 'node', 'la Trastienda solo existe en el servidor Node');
test.skip(process.env['E2E_TRASTIENDA_EXTERNA'] === '1', 'servidor externo: sin cuentas de prueba conocidas');

test.beforeEach(async ({ context }) => {
  const ip = `203.0.113.${1 + ((randomBytes(1)[0] ?? 0) % 253)}`;
  await context.setExtraHTTPHeaders({ 'cf-connecting-ip': ip, 'x-forwarded-for': ip });
});

async function entrar(page: Page, uso: 'lectura' | 'staff' | 'ritmo' = 'lectura') {
  await page.goto('/trastienda/entrar');
  await page.getByLabel('Correo').fill(cuenta(uso));
  await page.getByLabel('Contraseña').fill(CLAVE);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/trastienda$/);
}
const axe = (page: Page) =>
  new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
const ENTIDADES = ['plataformas', 'replicas', 'piezas', 'interfaces', 'relaciones', 'cotas'];

test.describe('acceso', () => {
  test('sin sesión: la misma respuesta uniforme en listas, fichas y entidades que no existen', async ({
    request,
    baseURL,
  }) => {
    const rutas = [
      ...ENTIDADES.map((e) => `/trastienda/${e}`),
      `/trastienda/replicas/${id('rep-a')}`,
      '/trastienda/cotas/1',
      '/trastienda/entidad-inventada',
      '/trastienda/plataformas?q=x&pagina=2',
    ];
    for (const ruta of rutas) {
      const r = await request.get(ruta, { maxRedirects: 0 });
      expect(r.status(), ruta).toBe(303);
      expect(r.headers()['location'], ruta).toBe('/trastienda/entrar');
      expect(r.headers()['cache-control'], ruta).toBe('no-store');
    }
    const r = await request.post('/trastienda/replicas', {
      maxRedirects: 0,
      headers: { origin: new URL(baseURL ?? 'http://127.0.0.1').origin },
    });
    expect(r.status()).toBe(404);
  });

  test('staff y admin leen; la respuesta es no-store y noindex', async ({ page }) => {
    for (const uso of ['lectura', 'staff'] as const) {
      await entrar(page, uso);
      const r = await page.request.get('/trastienda/plataformas');
      expect(r.status(), uso).toBe(200);
      expect(r.headers()['cache-control']).toBe('no-store');
      expect(r.headers()['x-robots-tag']).toMatch(/noindex/);
      expect(r.headers()['content-security-policy']).toContain("default-src 'self'");
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await expect(page).toHaveURL(/\/trastienda\/entrar$/);
    }
  });

  test('con sesión, un POST a una página de lectura da 405 (no esquiva el límite de lectura)', async ({
    page,
    baseURL,
  }) => {
    await entrar(page);
    const csrf = await page.locator('input[name="csrf"]').first().inputValue();
    const origin = new URL(baseURL ?? 'http://127.0.0.1').origin;
    for (const ruta of ['/trastienda/replicas', `/trastienda/replicas/${id('rep-a')}`]) {
      const r = await page.request.post(ruta, { form: { csrf }, headers: { origin }, maxRedirects: 0 });
      expect(r.status(), ruta).toBe(405);
    }
  });

  test('con sesión, entidad o id inexistentes o mal formados: 404 sin detalles', async ({ page }) => {
    await entrar(page);
    for (const ruta of [
      '/trastienda/inventada',
      '/trastienda/plataformas/no-existe',
      '/trastienda/plataformas/MAYUS',
      '/trastienda/plataformas/..%2f..%2fetc',
      '/trastienda/cotas/abc',
      '/trastienda/cotas/999999999',
      '/trastienda/relaciones/malo',
      '/trastienda/relaciones/pieza-interfaz~a~b~root',
    ]) {
      const r = await page.request.get(ruta);
      expect(r.status(), ruta).toBe(404);
      expect(await r.text(), ruta).toBe('No encontrado');
    }
  });
});

test.describe('listas', () => {
  test('plataformas: filtro, total, paginación en servidor y orden', async ({ page }) => {
    await entrar(page);
    await page.goto(`/trastienda/plataformas?q=${X}&tam=25`);
    await expect(page.getByRole('heading', { level: 1, name: 'Plataformas' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'resultados' })).toContainText('60');
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr')).toHaveCount(25);
    await expect(page.locator('.tt-paginacion').getByText('Página 1 de 3')).toBeVisible();
    await page.getByRole('link', { name: 'Siguiente' }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await page.getByRole('link', { name: 'Última' }).click();
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr')).toHaveCount(10);
    await expect(page.locator('.tt-paginacion').getByText('Página 3 de 3')).toBeVisible();
    await expect(page.locator('[aria-disabled="true"]', { hasText: 'Siguiente' })).toBeVisible();
    // Orden descendente por nombre: el primero es la plataforma 59 (los números van con ceros).
    await page.goto(`/trastienda/plataformas?q=${X}&orden=nombre&dir=desc`);
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr').first()).toContainText(`Plataforma 59 ${X}`);
    await expect(page.locator('th[aria-sort="descending"]')).toHaveCount(1);
  });

  test('réplicas: filtros por publicación derivada, marca y nivel; nivel de fidelidad y licencia visibles', async ({
    page,
  }) => {
    await entrar(page);
    await page.goto(`/trastienda/replicas?q=${X}`);
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr')).toHaveCount(2);
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr', { hasText: `Modelo A ${X}` })).toContainText(
      'Visible en pruebas',
    );
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr', { hasText: `Modelo A ${X}` })).toContainText(
      'CC BY',
    );
    // Todas son de ejemplo: un solo aviso sobre la tabla en vez de un chip por fila.
    await expect(page.getByText('Todos los resultados de esta página son datos de ejemplo')).toBeVisible();
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr', { hasText: `Modelo B ${X}` })).toContainText(
      'Sin modelo',
    );
    await page.goto(`/trastienda/replicas?q=${X}&publicacion=sin-modelo`);
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr')).toHaveCount(1);
    await page.goto(`/trastienda/replicas?q=${X}&nivel=T1&marca=${id('marca-a')}`);
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr')).toHaveCount(1);
    await page.goto(`/trastienda/replicas?q=${X}&demo=no`);
    await expect(page.getByText('Ningún registro cumple estos filtros')).toBeVisible();
  });

  test('las seis listas cargan (con los datos sembrados) sin errores de consola y sin violaciones de axe', async ({
    page,
  }) => {
    const errores: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    page.on('pageerror', (e) => errores.push(e.message));
    await entrar(page);
    for (const e of ENTIDADES) {
      const r = await page.goto(`/trastienda/${e}`);
      expect(r?.status(), e).toBe(200);
      await expect(page.locator('[aria-labelledby="tabla-lista"]')).toBeVisible();
      expect((await axe(page)).violations, e).toEqual([]);
    }
    expect(errores).toEqual([]);
  });

  test('parámetros inválidos, repetidos o desconocidos: la lista sale y un aviso lo dice', async ({ page }) => {
    await entrar(page);
    const r = await page.goto('/trastienda/replicas?pagina=0&orden=%27%3B--&marca=MAL&dir=up&zzz=1&tam=7&q=a&q=b');
    expect(r?.status()).toBe(200);
    const aviso = page
      .getByRole('alert')
      .or(page.getByRole('status').filter({ hasText: 'ignorado' }))
      .first();
    await expect(page.getByText('Se han ignorado algunos parámetros de la URL')).toBeVisible();
    await expect(page.getByText('parámetros que no existen')).toBeVisible();
    await expect(page.getByText('viene repetido')).toBeVisible();
    await expect(page.locator('[aria-labelledby="tabla-lista"]')).toBeVisible();
    expect(aviso).toBeDefined();
    expect((await axe(page)).violations).toEqual([]);
  });

  test('una página fuera de rango no falla: avisa y enlaza la última', async ({ page }) => {
    await entrar(page);
    await page.goto(`/trastienda/plataformas?q=${X}&pagina=99`);
    await expect(page.getByText('No hay página 99').first()).toBeVisible();
    await page.getByRole('link', { name: 'Ir a la última' }).click();
    await expect(page.locator('[aria-labelledby="tabla-lista"] tbody tr')).toHaveCount(10);
  });

  test('teclado: buscar y filtrar con Tab y Enter, y el foco siempre se ve', async ({ page }) => {
    await entrar(page);
    await page.goto('/trastienda/plataformas');
    await page.getByRole('searchbox', { name: 'Buscar' }).focus();
    await page.keyboard.type(X);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`q=${X}`));
    await expect(page.getByRole('status').filter({ hasText: 'resultados' })).toContainText('60');
    await page.getByRole('searchbox', { name: 'Buscar' }).focus();
    // Buscar → filtros → «Orden y paginación» (desplegable nativo) → Aplicar: todo alcanzable solo con Tab.
    const aplicar = page.getByRole('button', { name: 'Aplicar' });
    for (let i = 0; i < 12 && !(await aplicar.evaluate((e) => e === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(aplicar).toBeFocused();
  });

  test('«Orden y paginación» se abre con el teclado y sus campos quedan a la vista', async ({ page }) => {
    await entrar(page);
    await page.goto('/trastienda/replicas');
    const resumen = page.getByText('Orden y paginación');
    await resumen.focus();
    await expect(page.getByLabel('Ordenar por')).toBeHidden();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Ordenar por')).toBeVisible();
    await expect(page.getByLabel('Resultados por página')).toBeVisible();
    expect((await axe(page)).violations).toEqual([]);
  });

  test('sin JavaScript de cliente: ni scripts ni islas en las listas', async ({ page }) => {
    await entrar(page);
    await page.goto('/trastienda/plataformas');
    expect(await page.locator('script[src]').count()).toBe(0);
    expect(await page.locator('astro-island').count()).toBe(0);
  });
});

test.describe('fichas', () => {
  test('plataforma con texto hostil: se muestra como texto, nunca como HTML ni como enlace', async ({ page }) => {
    await entrar(page);
    await page.goto(`/trastienda/plataformas/${id('plat-00')}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(HOSTIL);
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.locator('a[href^="javascript:"]').count()).toBe(0);
    await expect(page.getByText('Dato de ejemplo').first()).toBeVisible();
    // Sin cambios en el registro de auditoría: estado vacío claro.
    await expect(page.getByText('Sin cambios registrados')).toBeVisible();
  });

  test('réplica: cota sin dato con su motivo, fuente no https como texto, procedencia CC BY e historial', async ({
    page,
  }) => {
    const errores: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    await entrar(page);
    await page.goto(`/trastienda/replicas/${id('rep-a')}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Modelo A ${X}`);
    // Cota pendiente: «Sin dato» y su motivo; ningún número.
    const cota = page.locator('[aria-labelledby="tabla-cotas"] tbody tr', { hasText: 'Peso' });
    await expect(cota).toContainText('Sin dato');
    await expect(cota).toContainText('Sin medir todavía');
    expect(await cota.textContent()).not.toMatch(/\d+\s*mm/);
    // La fuente `javascript:` no es un enlace.
    expect(await page.locator('a[href^="javascript:"]').count()).toBe(0);
    await expect(page.getByText('No es una URL https')).toBeVisible();
    // Procedencia.
    await expect(page.getByText('Autor de ejemplo, CC BY 4.0')).toBeVisible();
    await expect(page.getByText('Sin revisar')).toBeVisible();
    // Historial: quién (correo o «ya no existe»), cuándo y acción; sin IP ni request id.
    const filas = page.locator('[aria-labelledby="tabla-historial"] tbody tr');
    await expect(filas).toHaveCount(3);
    await expect(filas.first()).toContainText('catalogo.editar');
    await expect(filas.first()).toContainText('Cuenta que ya no existe');
    await expect(filas.last()).toContainText(BASE);
    const html = await page.content();
    expect(html).not.toMatch(/ip_hash|ipHash|request_id|requestId/i);
    expect((await axe(page)).violations).toEqual([]);
    expect(errores).toEqual([]);
  });

  test('interfaz con cota verificada (fuente, confianza y fecha), relaciones y enlaces entre fichas', async ({
    page,
  }) => {
    await entrar(page);
    await page.goto(`/trastienda/interfaces/${id('rail')}`);
    const cota = page.locator('[aria-labelledby="tabla-cotas"] tbody tr', { hasText: 'ancho' });
    await expect(cota).toContainText('21,2');
    await expect(cota).toContainText('Verificada');
    await expect(cota).toContainText('Alta');
    await expect(cota.getByRole('link', { name: /ejemplo\.test/ })).toHaveAttribute('rel', /noopener/);
    await page.locator('details').evaluateAll((d) => {
      for (const e of d) (e as HTMLDetailsElement).open = true;
    });
    await page.getByRole('link', { name: `Plataforma 01 ${X}` }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Plataforma 01 ${X}`);
    await page.locator('details').evaluateAll((d) => {
      for (const e of d) (e as HTMLDetailsElement).open = true;
    });
    await page.getByRole('link', { name: `Marca A ${X} Modelo A ${X}` }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Modelo A ${X}`);
  });

  test('relación y cota tienen su ficha', async ({ page }) => {
    await entrar(page);
    await page.goto(`/trastienda/relaciones?q=${X}`);
    const fila = page.locator('[aria-labelledby="tabla-lista"] tbody tr', { hasText: 'Pieza → interfaz' });
    await expect(fila).toHaveCount(1);
    await fila.getByRole('link', { name: 'Pieza → interfaz' }).click();
    await expect(page.getByText('Requiere').first()).toBeVisible();
    await expect(page.getByText('La relación en sí no guarda fuente propia')).toBeVisible();
    await page.goto(`/trastienda/cotas?q=${X}&verificacion=pending`);
    await page.locator('[aria-labelledby="tabla-lista"] tbody tr').first().getByRole('link').first().click();
    await expect(page.getByText('Sin fuente no hay valor')).toBeVisible();
    await expect(page.getByText('Sin dato').first()).toBeVisible();
  });
});

test.describe('límite de ritmo', () => {
  test('la lectura frena por sesión con 429 y Retry-After', async ({ page }) => {
    await entrar(page, 'ritmo'); // cuenta propia: el límite es por cuenta y no debe afectar a las demás pruebas
    let estado = 200;
    let retry: string | undefined;
    for (let i = 0; i < 260 && estado !== 429; i++) {
      const r = await page.request.get('/trastienda/api/yo');
      estado = r.status();
      retry = r.headers()['retry-after'];
    }
    expect(estado).toBe(429);
    expect(Number(retry)).toBeGreaterThan(0);
  });
});
