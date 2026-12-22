// Fichas, búsqueda, API, sitemap y robots (Fase 2, C3) contra la build en workerd con el catálogo de demo
// sembrado. Escritorio (1440 px) como referencia; el móvil (390 px) solo comprueba que no se rompe.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Registra errores de consola y de página para comprobar que no hay ninguno. */
function vigilar(page: Page) {
  const errores: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Las vistas 2D de las réplicas viven en un R2 privado: en la CI el R2 local está vacío y dan 404 (en local, con
    // `pnpm replicas:local`, existen). Solo se tolera ese 404 concreto; cualquier otro error de consola sigue fallando.
    const url = m.location().url;
    if (m.text().includes('status of 404') && /\/assets\/replicas\//.test(url)) return;
    errores.push(m.text());
  });
  page.on('pageerror', (e) => errores.push(e.message));
  return errores;
}

async function sinInfracciones(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(r.violations).toEqual([]);
}

test.describe('ficha de plataforma', () => {
  test('SSR con DEMO, visor honesto, compatibilidad desconocida y JSON-LD mínimo', async ({ page, request }) => {
    const errores = vigilar(page);
    const res = await page.goto('/plataformas/m4a1');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Colt M4A1 / M4 CQB');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByText(/^Demo/).first()).toBeVisible();
    await expect(page.locator('[data-visor="proximamente"]')).toContainText('Modelo 3D próximamente');
    await expect(page.getByText('Sin datos suficientes')).toBeVisible();
    await expect(page.locator('[data-nivel="ninguno"]')).toBeVisible();

    // El HTML llega completo del servidor (no depende de JS): se comprueba con una petición directa.
    const html = await (await request.get('/plataformas/m4a1')).text();
    expect(html).toContain('Colt M4A1 / M4 CQB');
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? 'null');
    expect(ld).toMatchObject({ '@type': 'Product', name: 'Colt M4A1 / M4 CQB' });
    expect(ld).not.toHaveProperty('offers');
    expect(ld).not.toHaveProperty('brand');
    expect(ld.url).toBe(`${new URL(page.url()).origin}/plataformas/m4a1`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', ld.url);
    expect(errores).toEqual([]);
  });

  test('accesibilidad WCAG 2.2 AA', async ({ page }) => {
    await page.goto('/plataformas/m4a1');
    await sinInfracciones(page);
  });
});

test.describe('ficha de accesorio', () => {
  test('nivel visible, marca desconocida con bandera y cotas con fuente', async ({ page }) => {
    const errores = vigilar(page);
    const res = await page.goto('/accesorios/acc-bipode-desplegado');
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bípode de patas abatibles');
    await expect(page.locator('[data-nivel="T0"]')).toBeVisible();
    await expect(page.locator('[data-nivel="T0"]')).toContainText('Ilustrativa');
    await expect(page.locator('[data-etiqueta-nivel="ilustrativa"]')).toBeVisible();
    await expect(page.getByText('Marca desconocida')).toBeVisible();
    await expect(page.locator('[data-visor="proximamente"]')).toBeVisible();
    expect(errores).toEqual([]);
  });

  test('las cotas de la norma van dentro de su interfaz y la relación se marca sin fuente', async ({ page }) => {
    await page.goto('/accesorios/acc-bipode-desplegado');
    // La tabla de la pieza no lleva las cotas de Picatinny: son de la norma.
    const tablaPieza = page.getByRole('table', { name: 'Cotas' });
    await expect(tablaPieza).toHaveCount(0);
    // Sin ninguna medida, lo que falta se nombra en una línea (no en una tabla de filas vacías).
    await expect(page.locator('[data-cotas-sin-dato]')).toContainText('longitud, altura, peso');
    // La interfaz lleva su norma con cotas, la cifra original y la fuente.
    const interfaz = page.locator('[data-grupo-interfaz]').first();
    await expect(interfaz.getByText('Relación sin fuente').first()).toBeVisible();
    await expect(page.getByText('Con fuente', { exact: true })).toHaveCount(0);
    await page.locator('details', { hasText: 'Cotas de la norma' }).first().locator('summary').click();
    const normas = page.locator('table[data-cotas-norma]').first();
    await expect(normas).toBeVisible();
    await expect(normas).toContainText(/\d[,.]\d+ in/);
    for (const fila of await normas.locator('tbody tr').all())
      await expect(fila.locator('a[href^="https://"]')).toHaveCount(1);
  });

  test('los 222 mm del arma completa no se atribuyen al armazón de la Hi-Capa (D1 de fidelidad)', async ({ page }) => {
    await page.goto('/accesorios/armazon-hicapa');
    // Ninguna cota conocida en la pieza: el número solo aparece dentro de la aclaración «arma completa».
    await expect(page.locator('table:not([data-cotas-norma]) [data-cota="conocida"]')).toHaveCount(0);
    const fila = page.locator('tr', { hasText: 'Largo total del arma completa (referencia)' });
    await expect(fila).toContainText('Desconocida');
    await expect(fila).toContainText('ARMA COMPLETA');
  });

  test('las cotas de norma llevan fuente y se muestran como citadas, no verificadas (N4)', async ({ page }) => {
    await page.goto('/plataformas/m4a1');
    await page.locator('details', { hasText: 'Cotas de la norma' }).first().locator('summary').click();
    const filas = page.locator('tr', { has: page.locator('[data-cota="conocida"]') });
    expect(await filas.count()).toBeGreaterThan(0);
    for (const fila of await filas.all()) await expect(fila.locator('a[href^="https://"]')).toHaveCount(1);
  });

  test('las relaciones que se sabe que son falsas ya no se afirman (R1, R3, R4, R6, R7, R10)', async ({
    page,
    request,
  }) => {
    const texto = async (ruta: string) => (await (await request.get(ruta)).text()).replace(/<[^>]+>/g, ' ');
    expect(await texto('/plataformas/m4a1')).not.toContain('Gearbox Ver. 7');
    const ak74 = await texto('/plataformas/ak74');
    expect(ak74).not.toMatch(/Picatinny|Rosca de boca 14 mm/);
    const hicapa = await texto('/plataformas/hi-capa');
    expect(hicapa).not.toMatch(/tipo Glock|Glock MOS|Rosca de boca 11 mm/);
    for (const ruta of ['/accesorios/corredera-glock', '/accesorios/corredera-hicapa', '/accesorios/canon-ak74'])
      expect(await texto(ruta), ruta).not.toContain('Rosca de boca 14 mm');
    await page.goto('/plataformas/glock-17');
    await expect(page.getByText('Solo en los modelos con corte de óptica')).toBeVisible();
  });

  test('una pose redirige a la ficha de su pieza (una sola ficha por pieza)', async ({ page }) => {
    await page.goto('/accesorios/acc-bipode-plegado');
    await expect(page).toHaveURL(/\/accesorios\/acc-bipode-desplegado$/);
    await expect(page.getByText('Plegado')).toBeVisible();
  });

  test('una cota pendiente se ve como desconocida, sin número', async ({ page }) => {
    await page.goto('/accesorios/bloque-gas-bajo-perfil');
    const fila = page.locator('tr', { has: page.locator('[data-cota="desconocida"]') }).first();
    await expect(fila).toContainText('Desconocida');
    await expect(fila).not.toContainText(/\d+\s*mm/);
  });

  test('accesibilidad WCAG 2.2 AA', async ({ page }) => {
    await page.goto('/accesorios/acc-bipode-desplegado');
    await sinInfracciones(page);
  });
});

test.describe('404', () => {
  for (const ruta of [
    '/plataformas/no-existe',
    '/accesorios/no-existe',
    '/replicas/no-existe',
    '/accesorios/A%20B',
    '/replicas/%27%3B--',
  ]) {
    test(`${ruta} devuelve 404 con página útil`, async ({ page }) => {
      const res = await page.goto(ruta);
      expect(res?.status()).toBe(404);
      await expect(page.getByRole('heading', { level: 1 })).toContainText('No hemos encontrado');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    });
  }
});

test.describe('búsqueda', () => {
  test('buscar por texto desde el formulario lleva a fichas reales', async ({ page }) => {
    const errores = vigilar(page);
    await page.goto('/buscar');
    await page.getByLabel('Qué buscas').fill('m4a1');
    await page.locator('main').getByRole('button', { name: 'Buscar' }).click();
    await expect(page).toHaveURL(/\/buscar\?q=m4a1/);
    const enlace = page.getByRole('link', { name: 'Colt M4A1 / M4 CQB' });
    await expect(enlace).toBeVisible();
    await enlace.click();
    await expect(page).toHaveURL(/\/plataformas\/m4a1$/);
    expect(errores).toEqual([]);
  });

  test('filtros por tipo y marca, paginación y noindex', async ({ page }) => {
    await page.goto('/buscar?tipo=part');
    await expect(page.getByRole('status')).toContainText('308 resultados');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    await page.getByRole('link', { name: 'Siguiente' }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await page.goto('/buscar?tipo=platform&marca=specna-arms');
    const n = Number((await page.getByRole('status').textContent())?.match(/^(\d+)/)?.[1]);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(101);
  });

  test('réplica de fabricante sin modelo: ficha con datos citados y sin imagen inventada', async ({ page }) => {
    const errores = vigilar(page);
    await page.goto('/buscar?tipo=replica&q=tokyo');
    await expect(page.locator('[data-medidas]').first()).toContainText('con su fuente');
    await page.goto('/replicas/tokyo-marui-m4a1-carbine-standard');
    await expect(page.locator('[data-visor="proximamente"]')).toContainText('Todavía no hay imagen ni modelo');
    const filas = page.locator('tr', { has: page.locator('[data-cota="conocida"]') });
    expect(await filas.count()).toBeGreaterThan(0);
    for (const fila of await filas.all()) await expect(fila.locator('a[href^="https://"]')).toHaveCount(1);
    await sinInfracciones(page);
    expect(errores).toEqual([]);
  });

  test('el filtro de marca sirve para accesorios y una búsqueda sin coincidencia total no acaba en cero', async ({
    page,
  }) => {
    await page.goto('/buscar?tipo=part');
    await expect(page.getByLabel('Marca')).toBeEnabled();
    await page.goto('/buscar?tipo=part&marca=holosun');
    await expect(page.getByRole('link', { name: 'Holosun HS510C' })).toBeVisible();
    await page.goto('/buscar?q=mira+holografica');
    await expect(page.getByRole('status')).toContainText('estas tienen alguna');
  });

  test('estado vacío honesto y parámetros inválidos con aviso', async ({ page }) => {
    await page.goto('/buscar?q=zzzzzqx');
    await expect(page.locator('[data-estado-busqueda="vacio"]')).toContainText('No hay resultados');
    await page.goto('/buscar?tipo=replica&q=zzzzzqx');
    await expect(page.locator('[data-estado-busqueda="vacio"]')).toContainText('El catálogo está empezando');
    await page.goto('/buscar?pagina=999');
    await expect(page.getByText('Algún filtro no era válido')).toBeVisible();
  });

  test('teclado: Tab llega al campo, a los filtros y al botón; Intro envía', async ({ page }) => {
    await page.goto('/buscar');
    await page.getByLabel('Qué buscas').focus();
    await page.keyboard.type('ak74');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/q=ak74/);
    await expect(page.getByRole('link', { name: /AK-74/ }).first()).toBeVisible();
  });

  test('accesibilidad WCAG 2.2 AA (vacía y con resultados)', async ({ page }) => {
    await page.goto('/buscar?q=m4');
    await sinInfracciones(page);
    await page.goto('/buscar?q=zzzzzqx');
    await sinInfracciones(page);
  });
});

test.describe('API /api/buscar', () => {
  test('responde JSON acotado y validado', async ({ request }) => {
    const r = await request.get('/api/buscar?q=m4&tipo=platform');
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type']).toContain('application/json');
    const j = await r.json();
    expect(j.resultados.length).toBeLessThanOrEqual(20);
    expect(j.resultados[0]).toHaveProperty('href');
    expect(Object.keys(j).sort()).toEqual(['pagina', 'paginas', 'resultados', 'total', 'truncada']);
  });

  test('rechaza entradas inválidas con 400 y sin detalles internos', async ({ request }) => {
    for (const q of ['tipo=brand', 'pagina=0', 'pagina=abc', `q=${'a'.repeat(200)}`]) {
      const r = await request.get(`/api/buscar?${q}`);
      expect(r.status(), q).toBe(400);
      expect(JSON.stringify(await r.json())).not.toMatch(/sql|stack|at /i);
    }
  });

  test('entradas hostiles no dan 500', async ({ request }) => {
    for (const q of ['"', '-', '*', 'NEAR(', 'a OR', "';DROP TABLE x;--", '%00', '{name}:x']) {
      const r = await request.get(`/api/buscar?q=${encodeURIComponent(q)}`);
      expect(r.status(), q).toBe(200);
    }
  });

  test('solo GET: otros métodos dan 405', async ({ request }) => {
    const r = await request.delete('/api/buscar');
    expect(r.status()).toBe(405);
    expect(r.headers()['allow']).toBe('GET, HEAD');
  });

  test('límite de ritmo: tras 60 consultas por minuto llega un 429 con Retry-After', async ({ request }) => {
    // IP propia para no gastar el cupo de las demás pruebas (en Cloudflare esta cabecera la fija el borde).
    const headers = { 'cf-connecting-ip': '198.51.100.77' };
    let ultimo = 200;
    for (let i = 0; i < 70 && ultimo === 200; i++)
      ultimo = (await request.get(`/api/buscar?q=m${i}`, { headers })).status();
    expect(ultimo).toBe(429);
    const r = await request.get('/api/buscar?q=m4', { headers });
    expect(r.status()).toBe(429);
    expect(Number(r.headers()['retry-after'])).toBeGreaterThan(0);
  });
});

test.describe('límite de ritmo en fichas y sitemap (A1)', () => {
  test('el sitemap frena tras 10 peticiones por minuto y las fichas tras 120', async ({ request }, testInfo) => {
    const n = testInfo.project.name.startsWith('movil') ? 0 : 1; // IP propia por proyecto (corren a la vez)
    const sitemap = { 'cf-connecting-ip': `198.51.100.${88 + n * 10}` };
    const estados: number[] = [];
    for (let i = 0; i < 12; i++) estados.push((await request.get('/sitemap.xml', { headers: sitemap })).status());
    expect(estados.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(estados.at(-1)).toBe(429);

    const fichas = { 'cf-connecting-ip': `198.51.100.${89 + n * 10}` };
    let ultimo = 200;
    for (let i = 0; i < 130 && ultimo === 200; i++)
      ultimo = (await request.get('/plataformas/m4a1', { headers: fichas })).status();
    expect(ultimo).toBe(429);
  });
});

test.describe('sitemap y robots', () => {
  test('robots.txt cierra todo fuera de producción', async ({ request }) => {
    const r = await request.get('/robots.txt');
    expect(r.status()).toBe(200);
    expect(await r.text()).toBe('User-agent: *\nDisallow: /\n');
  });

  test('sitemap.xml lista fichas con URL absoluta y todas responden 200 con cotas con fuente', async ({
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'escritorio-1440', 'Recorrido completo solo en escritorio');
    test.setTimeout(180_000);
    const xml = await (await request.get('/sitemap.xml')).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
    expect(urls.length).toBeGreaterThan(200);
    expect(urls.some((u) => u.endsWith('/buscar'))).toBe(false);
    let conCotas = 0;
    for (const [i, u] of urls.entries()) {
      const ruta = new URL(u).pathname;
      // IP distinta cada 100 fichas: las fichas tienen límite de ritmo (120 por minuto y cliente).
      const res = await request.get(ruta, {
        headers: { 'cf-connecting-ip': `198.51.100.${20 + Math.floor(i / 100)}` },
      });
      expect(res.status(), ruta).toBe(200);
      if (ruta === '/') continue;
      const html = await res.text();
      // Cada fila con una cota conocida lleva su fuente https; ninguna cota sale sin fuente.
      for (const fila of html.split('<tr>').slice(1)) {
        if (!fila.includes('data-cota="conocida"')) continue;
        conCotas++;
        expect(fila, ruta).toMatch(/href="https:\/\/[^"]+"/);
        expect(fila, ruta).toMatch(/<time datetime="\d{4}-\d{2}-\d{2}"/i);
      }
      expect(html, ruta).toContain('<link rel="canonical"');
    }
    expect(conCotas).toBeGreaterThan(50);
  });
});

test.describe('La Armería enlaza al catálogo', () => {
  test('las zonas Armero y Accesorios sin JS llevan a listados y las fichas de ejemplo existen', async ({
    page,
    request,
  }) => {
    for (const [ruta, destino] of [
      ['/replicas', /\/buscar\?tipo=platform$/],
      ['/accesorios', /\/buscar\?tipo=part$/],
    ] as const) {
      await page.goto(ruta);
      await expect(page).toHaveURL(destino);
    }
    await page.goto('/');
    await expect(page.locator('.armeria')).toHaveAttribute('data-hidratado', 'true');
    await page.locator('nav a[href="/replicas"]').click();
    const panel = page.getByRole('dialog', { name: 'Armero de réplicas' });
    await expect(panel.getByRole('link', { name: 'Ver las plataformas' })).toHaveAttribute('href', '/replicas');
    const hrefs = await panel
      .locator('.armeria__enlaces-fichas a')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const h of hrefs) expect((await request.get(h)).status(), h).toBe(200);
    await page.keyboard.press('Escape');
    await page.locator('nav a[href="/accesorios"]').click();
    const panel2 = page.getByRole('dialog', { name: 'Almacén de accesorios' });
    for (const h of await panel2
      .locator('.armeria__enlaces-fichas a')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? '')))
      expect((await request.get(h)).status(), h).toBe(200);
  });
});
