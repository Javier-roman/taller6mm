import { expect, type Page, test } from '@playwright/test';

// Regresión visual de las páginas que NO dependen de imágenes horneadas (en el CI no existen: `assets-src/vistas`
// no va a git). Estas pruebas no comprueban comportamiento (para eso están los e2e): solo que el aspecto no
// cambia sin querer. Para actualizar las líneas base tras un cambio de diseño, ver apps/web/e2e-visual/README.md.

test.beforeEach(async ({ page }) => {
  // El póster y demás vistas de La Armería existen en el equipo de quien tenga la copia local y no en el CI:
  // se responde 404 siempre para que el resultado no dependa de ello (la región del póster va además enmascarada).
  await page.route('**/assets/armeria/**', (route) => route.fulfill({ status: 404, body: '' }));
});

/**
 * Estado quieto: fuentes cargadas, animaciones y transiciones finitas terminadas y el cursor fuera. Las animaciones
 * infinitas (si las hubiera) las congela `animations: 'disabled'` de toHaveScreenshot, que las cancela.
 */
async function quieto(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === 'running' &&
                a.timeline instanceof DocumentTimeline &&
                a.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY,
            ).length,
      ),
    )
    .toBe(0);
  await page.mouse.move(0, 0);
}

// La fecha «Comprobado» cambia en cada carga (estado.astro) y las hojas llevan `<time>`: se enmascaran.
const fechas = (page: Page) => [page.locator('time')];

// /sistema, sección a sección: una captura de 18.000 px pesaría 2,4 MB y un fallo señalaría toda la página. Se dejan
// fuera `color` (636 KB de rampas), `tipografia` y `movimiento` (muestras animadas o muy pesadas); los tokens de
// color se ven igualmente en todas las demás secciones y en La Armería.
const SECCIONES_SISTEMA = [
  'espacio',
  'boton',
  'placa',
  'rotulo',
  'fidelidad',
  'dato',
  'cargador',
  'campo',
  'chip',
  'precio',
  'aviso',
  'compatibilidad',
  'ficha',
  'tabla',
  'pestanas',
  'capas',
];

test.describe('/sistema · la referencia viva del sistema de diseño', () => {
  for (const id of SECCIONES_SISTEMA) {
    test(`sección «${id}»`, async ({ page }) => {
      await page.goto('/sistema');
      await quieto(page);
      await expect(page.locator(`main section[id="${id}"]`)).toHaveScreenshot(`sistema-${id}.png`);
    });
  }
});

test('/estado: página de estado del entorno', async ({ page }) => {
  await page.goto('/estado');
  await quieto(page);
  await expect(page).toHaveScreenshot('estado.png', { fullPage: true, mask: fechas(page) });
});

test('/bot: página de Taller6mmBot', async ({ page }) => {
  await page.goto('/bot');
  await quieto(page);
  // Solo el primer pantallazo (la página completa pesa 150 KB y es texto corrido).
  await expect(page).toHaveScreenshot('bot.png');
});

test.describe('La Armería (póster, sin intro) · estructura', () => {
  async function irAlInicio(page: Page) {
    await page.goto('/?nivel=poster&intro=0');
    await expect(page.locator('.armeria')).toHaveAttribute('data-hidratado', 'true');
    await quieto(page);
  }
  // El póster es una imagen horneada: se oculta con una hoja de estilos (ver ocultar-poster.css).
  const poster = (page: Page) => ({ stylePath: './ocultar-poster.css', mask: fechas(page) });

  test('la sala: cabecera, barra de zonas y controles', async ({ page }) => {
    await irAlInicio(page);
    await expect(page).toHaveScreenshot('armeria-sala.png', poster(page));
  });

  for (const [id, nombre] of [
    ['accesorios', 'Almacén de accesorios'],
    ['replicas', 'Armero de réplicas'],
  ] as const) {
    test(`la hoja «${nombre}» abierta`, async ({ page }) => {
      await irAlInicio(page);
      await page.getByRole('navigation', { name: 'Zonas de La Armería' }).locator(`a[href="/${id}"]`).click();
      const hoja = page.getByRole('dialog', { name: nombre });
      await expect(hoja).toBeVisible();
      await hoja.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => undefined))));
      await quieto(page);
      await expect(page).toHaveScreenshot(`armeria-hoja-${id}.png`, poster(page));
    });
  }
});
