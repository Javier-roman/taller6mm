// La Armería · S3 «Interacción»: intro de primera visita, linterna y apertura de los módulos. Solo escritorio (1440 px):
// el móvil está aparcado. El póster (`?nivel=poster`) es determinista; el nivel B se comprueba aparte y solo si el
// navegador de pruebas tiene WebGL2.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const CLAVE_INTRO = 'taller6mm:armeria:intro-vista';
const CLAVE_LINTERNA = 'taller6mm:armeria:linterna';
const ETIQUETAS_AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.skip(({ viewport }) => (viewport?.width ?? 0) < 1440, 'S3 solo en escritorio (móvil aparcado)');

async function ir(page: Page, ruta: string) {
  await page.goto(ruta);
  await expect(page.locator('.armeria')).toHaveAttribute('data-hidratado', 'true');
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Zonas de La Armería' });
const armeria = (page: Page) => page.locator('.armeria');

/** Escala actual de la lámina del póster (matriz de `transform`). */
const escalaPoster = (page: Page) =>
  page.locator('.armeria-poster__lienzo').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);

test.describe('La Armería · intro de primera visita', () => {
  test('la primera visita la reproduce, una tecla la salta y no vuelve a salir', async ({ page }) => {
    await ir(page, '/?nivel=poster');
    await expect(armeria(page)).toHaveAttribute('data-intro', /^(poster|esperando|escena)$/);
    const saltar = page.getByRole('button', { name: 'Saltar intro' });
    await expect(saltar).toBeVisible();
    // La interfaz no queda tapada: la barra de zonas se ve y responde durante la intro.
    await expect(nav(page)).toBeVisible();
    await page.keyboard.press('Shift');
    await expect(armeria(page)).toHaveAttribute('data-intro', 'hecha');
    await expect(saltar).toHaveCount(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), CLAVE_INTRO)).toBe('1');
    await page.reload();
    await expect(armeria(page)).toHaveAttribute('data-hidratado', 'true');
    await expect(armeria(page)).toHaveAttribute('data-intro', 'ninguna');
    await expect(page.locator('.armeria__telon')).toBeHidden();
  });

  test('antes de hidratar el telón ya tapa la sala (guion con hash en la CSP) y se retira solo', async ({ page }) => {
    const errores: string[] = [];
    page.on(
      'console',
      (m) => m.type() === 'error' && /Content Security Policy/.test(m.text()) && errores.push(m.text()),
    );
    // Sin el JS de la isla: solo cuenta el guion en línea y el CSS.
    await page.route('**/_astro/**/*.js', (ruta) => ruta.abort());
    await page.goto('/?intro=1');
    await expect(page.locator('html')).toHaveAttribute('data-armeria-intro', 'telon');
    await expect(page.locator('.armeria__telon')).toBeVisible();
    // La interfaz sigue a la vista sobre el telón.
    await expect(nav(page)).toBeVisible();
    // Salvaguarda: a los 4 s se desvanece aunque la isla no llegue.
    await expect
      .poll(() => page.locator('.armeria__telon').evaluate((el) => Number(getComputedStyle(el).opacity)), {
        timeout: 7000,
      })
      .toBe(0);
    expect(errores).toEqual([]);
  });

  test('«Saltar intro» y un clic en la sala también la saltan', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=1');
    await page.getByRole('button', { name: 'Saltar intro' }).click();
    await expect(armeria(page)).toHaveAttribute('data-intro', 'hecha');
    await ir(page, '/?nivel=poster&intro=1');
    await page.mouse.click(720, 450);
    await expect(armeria(page)).toHaveAttribute('data-intro', 'hecha');
  });

  test('no bloquea el teclado: Tab salta la intro y mueve el foco', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=1');
    await page.keyboard.press('Tab');
    await expect(armeria(page)).toHaveAttribute('data-intro', 'hecha');
    await expect(page.locator(':focus')).toHaveCount(1);
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('A');
  });

  test('acaba sola en 3 s como máximo', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=1');
    await expect(armeria(page)).toHaveAttribute('data-intro', 'hecha', { timeout: 3500 });
    await expect(page.locator('.armeria__telon')).toBeHidden();
  });

  test('con movimiento reducido no hay intro, ni forzándola', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await ir(page, '/?nivel=poster&intro=1');
    await expect(armeria(page)).toHaveAttribute('data-intro', 'ninguna');
    await expect(page.locator('.armeria__telon')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Saltar intro' })).toHaveCount(0);
    await context.close();
  });

  test('sin almacenamiento no hay intro (no se repetiría en cada visita) y todo funciona', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('bloqueado', 'SecurityError');
        },
      });
    });
    await ir(page, '/?nivel=poster');
    await expect(armeria(page)).toHaveAttribute('data-intro', 'ninguna');
    await page.keyboard.press('l');
    await expect(page.getByRole('button', { name: 'Linterna' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('sin infracciones de accesibilidad durante la intro (WCAG 2.2 AA)', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=1');
    const resultados = await new AxeBuilder({ page }).withTags(ETIQUETAS_AXE).analyze();
    expect(resultados.violations).toEqual([]);
  });
});

test.describe('La Armería · linterna', () => {
  test('el puntero la enciende y al salir de la sala se apaga', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=0');
    const capa = page.locator('.armeria-poster__linterna');
    await expect(capa).toHaveAttribute('data-encendida', 'false');
    await page.mouse.move(330, 640, { steps: 4 });
    await expect(capa).toHaveAttribute('data-encendida', 'true');
    // Sigue al puntero: su centro está donde el ratón (en % de la lámina).
    const x = await capa.evaluate((el) => Number.parseFloat(el.style.getPropertyValue('--linterna-x')));
    expect(x).toBeGreaterThan(15);
    expect(x).toBeLessThan(35);
    await page.mouse.move(720, 870);
    await expect(capa).toHaveAttribute('data-encendida', 'false');
  });

  test('teclado: alumbra la zona enfocada, L la apaga y la preferencia se recuerda', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=0');
    const capa = page.locator('.armeria-poster__linterna');
    const boton = page.getByRole('button', { name: 'Linterna' });
    await expect(boton).toHaveAttribute('aria-pressed', 'true');
    await expect(boton).toHaveAttribute('aria-keyshortcuts', 'L');
    await nav(page).locator('a[href="/replicas"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(nav(page).locator('a[href="/accesorios"]')).toBeFocused();
    await expect(capa).toHaveAttribute('data-encendida', 'true');
    await page.keyboard.press('l');
    await expect(boton).toHaveAttribute('aria-pressed', 'false');
    await expect(capa).toHaveAttribute('data-encendida', 'false');
    // La L no mueve el foco ni abre nada.
    await expect(nav(page).locator('a[href="/accesorios"]')).toBeFocused();
    expect(await page.evaluate((k) => localStorage.getItem(k), CLAVE_LINTERNA)).toBe('apagada');
    await page.reload();
    await expect(armeria(page)).toHaveAttribute('data-hidratado', 'true');
    await expect(page.getByRole('button', { name: 'Linterna' })).toHaveAttribute('aria-pressed', 'false');
    // El botón la vuelve a encender, con teclado.
    await page.getByRole('button', { name: 'Linterna' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Linterna' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('con una hoja abierta la linterna se apaga', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=0');
    await nav(page).locator('a[href="/guias"]').focus();
    await expect(page.locator('.armeria-poster__linterna')).toHaveAttribute('data-encendida', 'true');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Biblioteca de manuales' })).toBeVisible();
    await expect(page.locator('.armeria-poster__linterna')).toHaveAttribute('data-encendida', 'false');
  });

  test('con movimiento reducido la linterna sigue funcionando (escena re-iluminable)', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await ir(page, '/?nivel=poster');
    await page.mouse.move(1290, 420, { steps: 3 });
    await expect(page.locator('.armeria-poster__linterna')).toHaveAttribute('data-encendida', 'true');
    await context.close();
  });
});

test.describe('La Armería · apertura de los módulos', () => {
  test('por teclado: Intro abre el armero, la sala se acerca y Esc la devuelve', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=0');
    expect(await escalaPoster(page)).toBeCloseTo(1, 3);
    const enlace = nav(page).locator('a[href="/replicas"]');
    await enlace.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Armero de réplicas' })).toBeFocused();
    await expect(page.locator('.armeria-poster__lienzo')).toHaveAttribute('data-abierta', 'true');
    await expect.poll(() => escalaPoster(page)).toBeGreaterThan(1.1);
    // El armero queda a la izquierda de la hoja, entero y a la vista.
    const zona = await page.locator('.armeria-poster__zona[data-zona="replicas"]').boundingBox();
    const hoja = await page.locator('.armeria__hoja').boundingBox();
    expect(zona && hoja && zona.x >= 0 && zona.x + zona.width <= hoja.x).toBe(true);
    await page.keyboard.press('Escape');
    await expect(enlace).toBeFocused();
    await expect.poll(() => escalaPoster(page)).toBeCloseTo(1, 3);
  });

  test('las zonas clicables y los huecos de réplica siguen en su sitio al acercarse', async ({ page }) => {
    await ir(page, '/?nivel=poster&intro=0');
    const sockets = page.locator('.armeria-poster__socket');
    const total = await sockets.count();
    expect(total).toBeGreaterThan(0);
    await nav(page).locator('a[href="/accesorios"]').click();
    await expect.poll(() => escalaPoster(page)).toBeGreaterThan(1.1);
    await expect(sockets).toHaveCount(total);
    // Un clic en otra zona del póster (con el ratón, sobre la sala acercada) abre su hoja.
    const replicas = page.locator('.armeria-poster__zona[data-zona="replicas"]');
    const caja = await replicas.boundingBox();
    if (!caja) throw new Error('sin caja de la zona');
    await page.mouse.click(caja.x + caja.width / 2, caja.y + caja.height / 2);
    await expect(page.getByRole('dialog', { name: 'Armero de réplicas' })).toBeVisible();
    // Los huecos del armero caen dentro de su zona, también acercados.
    const hueco = await page.locator('.armeria-poster__socket[data-socket="armero-01"]').boundingBox();
    const zona = await replicas.boundingBox();
    expect(
      hueco && zona && hueco.x >= zona.x && hueco.y >= zona.y && hueco.y + hueco.height <= zona.y + zona.height,
    ).toBe(true);
  });

  test('con movimiento reducido se abre sin viaje de cámara', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await ir(page, '/?nivel=poster');
    await nav(page).locator('a[href="/replicas"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Armero de réplicas' })).toBeVisible();
    expect(await escalaPoster(page)).toBeCloseTo(1, 3);
    const transicion = await page
      .locator('.armeria-poster__lienzo')
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(transicion.split(',').every((d) => Number.parseFloat(d) === 0)).toBe(true);
    await context.close();
  });

  for (const id of ['replicas', 'accesorios'] as const) {
    test(`${id}: sin infracciones de accesibilidad con la sala acercada (WCAG 2.2 AA)`, async ({ page }) => {
      await ir(page, '/?nivel=poster&intro=0');
      await nav(page).locator(`a[href="/${id}"]`).click();
      await expect.poll(() => escalaPoster(page)).toBeGreaterThan(1.1);
      const resultados = await new AxeBuilder({ page }).withTags(ETIQUETAS_AXE).analyze();
      expect(resultados.violations).toEqual([]);
    });
  }
});

test.describe('La Armería · nivel B (2,5D)', () => {
  test.beforeEach(async ({ page }) => {
    const webgl2 = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')));
    test.skip(!webgl2, 'El navegador de pruebas no tiene WebGL2');
  });

  test('se pone encima del póster, la sala responde al puntero y un clic en una zona la abre', async ({ page }) => {
    await ir(page, '/?nivel=b&intro=0');
    await expect(armeria(page)).toHaveAttribute('data-nivel', 'b');
    const lienzo = page.locator('canvas.armeria-b');
    await expect(lienzo).toHaveAttribute('data-visible', 'true', { timeout: 15000 });
    await expect(page.locator('.armeria-poster')).toHaveAttribute('data-oculto', 'true');
    // Sin réplicas en la escena B: el texto alternativo de la sala sigue para los lectores de pantalla.
    await expect(page.locator('.armeria__escena .t6-sr')).toHaveCount(1);
    // Centro de la zona «Tiendas» sobre la imagen (zonas-poster.css), en la lámina del póster que hay debajo.
    const caja = await page.locator('.armeria-poster__lienzo').boundingBox();
    if (!caja) throw new Error('sin lámina');
    const x = caja.x + caja.width * ((79.364 + 14.291 / 2) / 100);
    const y = caja.y + caja.height * ((27.378 + 27.076 / 2) / 100);
    await page.mouse.move(x, y, { steps: 4 });
    await expect(nav(page).locator('a[href="/tiendas"]')).toHaveAttribute('data-activa', 'true');
    await page.mouse.click(x, y);
    await expect(page.getByRole('dialog', { name: 'Mostrador de tiendas' })).toBeVisible();
  });

  test('sin infracciones de accesibilidad con el nivel B y una hoja abierta (WCAG 2.2 AA)', async ({ page }) => {
    await ir(page, '/?nivel=b&intro=0');
    await expect(page.locator('canvas.armeria-b')).toHaveAttribute('data-visible', 'true', { timeout: 15000 });
    await nav(page).locator('a[href="/mercado"]').click();
    await expect(page.getByRole('dialog', { name: 'Tablón de mercado' })).toBeVisible();
    const resultados = await new AxeBuilder({ page }).withTags(ETIQUETAS_AXE).analyze();
    expect(resultados.violations).toEqual([]);
  });
});
