// Entorno del Banco (/demo/banco, datos de ejemplo, y /embed/banco): se monta, se deshace y se lee solo con teclado; el veredicto
// lleva motivo y nivel; con 0 piezas no hay veredicto; axe en cada estado; en estrecho y con movimiento reducido sigue funcionando.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const ESTADOS = ['', 'ranura', 'no-encaja', 'no-se', 'adaptador', 'lista', 'vacio', 'error', 'cargando'];

function vigilar(page: Page) {
  const errores: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text()) || m.type() === 'error') errores.push(m.text());
  });
  page.on('pageerror', (e) => errores.push(e.message));
  return errores;
}
const abrir = async (page: Page, estado = '') => {
  await page.goto(`/demo/banco${estado ? `?estado=${estado}` : ''}`);
  await expect(page.locator('[data-banco]')).not.toHaveAttribute(
    'data-estado',
    estado === 'cargando' ? 'x' : 'cargando',
  );
};
const escritorio = (page: Page) => (page.viewportSize()?.width ?? 0) >= 896;

test.describe('Banco: estados y accesibilidad', () => {
  for (const estado of ESTADOS)
    test(`sin infracciones de axe ni errores: ${estado || 'principal'}`, async ({ page }) => {
      const errores = vigilar(page);
      await abrir(page, estado);
      await page.waitForTimeout(900); // los fundidos de entrada bajan el contraste mientras duran
      const r = await new AxeBuilder({ page }).include('[data-banco]').withTags(WCAG).analyze();
      expect(r.violations.map((v) => [v.id, v.nodes.map((n) => n.html.slice(0, 120))])).toEqual([]);
      await expect(page.locator('main h1')).toHaveCount(1);
      if (estado !== 'cargando')
        await expect(page.getByText('Datos de ejemplo: réplica y piezas ficticias')).toBeVisible();
      expect(errores).toEqual([]);
    });
});

test('la réplica desnuda no tiene veredicto; vacío y vuelta a empezar', async ({ page }) => {
  await abrir(page, 'vacio');
  await page.getByRole('button', { name: 'Sacarla de la caja' }).click();
  await expect(page.locator('[data-nivel]').first()).toHaveText('Ilustrativa (T0) · sin piezas');
  await expect(page.getByText('todo encaja')).toHaveCount(0);
});

test('una réplica sin ilustrar se enseña como lista, sin la imagen de otra', async ({ page }) => {
  await abrir(page, 'vacio');
  await page.getByLabel('Réplica', { exact: true }).selectOption('carabina-corta-ejemplo');
  await page.getByRole('button', { name: 'Sacarla de la caja' }).click();
  await expect(page.locator('[data-nivel]').first()).toContainText('Sin ilustrar todavía');
  await expect(page.locator('[data-lista]')).toBeVisible();
  await expect(page.locator('[data-capas] img')).toHaveCount(0);
});

test('solo teclado: abrir ranura, ver por qué no encaja, dejarla, montar otra y deshacer', async ({ page }) => {
  test.skip(!escritorio(page), 'en estrecho el Banco es la lista (prueba siguiente)');
  await abrir(page);
  const optica = page.locator('[data-foco="ranura:optic"]');
  await expect(optica).toContainText('Punto rojo tubular');
  await optica.focus();
  await page.keyboard.press('Enter');
  await expect(optica).toBeFocused();
  await expect(optica).toHaveAttribute('aria-expanded', 'true');

  const visor = page.locator('[data-foco="pieza:visor-anillas-11"]');
  await visor.focus();
  await page.keyboard.press('Enter');
  const detalle = page.locator('.bt-detalle');
  await expect(detalle).toContainText('No encaja');
  await expect(detalle).toContainText('cola de milano de 11 mm');
  await expect(detalle.getByRole('button', { name: /Montar/ })).toHaveCount(0);
  await expect(page.locator('[data-vivo]')).toContainText('No encaja');
  await expect(page.locator('[data-nivel]').first()).toContainText('probando: ');
  await expect(page.locator('[data-nivel]').first()).not.toContainText('todo encaja');
  await page.keyboard.press('Escape');
  await expect(detalle).toContainText('Encaja');

  await page.locator('[data-foco="pieza:reflex-abierto"]').focus();
  await page.keyboard.press('Enter');
  await expect(optica).toContainText('Réflex abierto');
  await page.keyboard.press('Escape');
  await expect(optica).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(optica).toContainText('Punto rojo tubular');
});

test('una ranura abierta se cierra con su botón o pulsando el tapete vacío', async ({ page }) => {
  test.skip(!escritorio(page), 'la escena solo está en ancho');
  await abrir(page);
  const optica = page.locator('[data-foco="ranura:optic"]');
  await optica.click();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(optica).toHaveAttribute('aria-expanded', 'false');
  await expect(optica).toBeFocused();
  await optica.click();
  await expect(optica).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.bt-lamina').click({ position: { x: 20, y: 300 } });
  await expect(optica).toHaveAttribute('aria-expanded', 'false');
});

test('ver como lista: todo se puede montar y quitar sin la escena', async ({ page }) => {
  await abrir(page, 'lista');
  const lista = page.locator('[data-lista]');
  await expect(lista.getByRole('heading', { name: 'Óptica' })).toBeVisible();
  await lista.getByRole('button', { name: 'Montar: Réflex abierto en óptica' }).click();
  await expect(
    lista.locator('li', { has: page.getByRole('heading', { name: 'Óptica' }) }).locator('.bt-lista-puesta'),
  ).toContainText('Réflex abierto');
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeEnabled();
});

test('el montaje va en la dirección: al recargar sigue igual', async ({ page }) => {
  await abrir(page, 'lista');
  await page.getByRole('button', { name: 'Montar: Réflex abierto en óptica' }).click();
  await expect.poll(() => page.url()).toContain('#b=');
  await page.goto('about:blank');
  await page.goBack();
  await expect(page.locator('[data-lista]')).toContainText('Punto rojo tubular');
  await expect(page.locator('.bt-lista-puesta').filter({ hasText: 'Réflex abierto' })).toHaveCount(1);
});

test('movimiento reducido: nada vuela', async ({ page }) => {
  test.skip(!escritorio(page), 'la escena solo está en ancho');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(page, 'ranura');
  const props = await page
    .locator('.bt-suelta')
    .first()
    .evaluate((e) => getComputedStyle(e).transitionProperty);
  expect(props).toBe('opacity');
});

test('incrustado: hereda el botón de la tienda, no se enmarca desde otros sitios y no hay socio sin alta', async ({
  page,
}) => {
  const res = await page.goto('/embed/banco?socio=tienda-demo&plataforma=m4-ejemplo');
  expect(res?.status()).toBe(200);
  expect(res?.headers()['content-security-policy']).toContain(
    'frame-ancestors http://localhost:4400 http://127.0.0.1:4400',
  );
  // Una sola réplica: ya está sobre el tapete, sin pasar por la caja.
  await expect(page.locator('[data-nivel]').first()).toHaveText('Ilustrativa (T0) · sin piezas');
  if (escritorio(page)) {
    await page.locator('[data-foco="ranura:optic"]').click();
    await page.locator('[data-foco="pieza:mini-reflex"]').click();
    const montar = page.getByRole('button', { name: 'Montar con el adaptador' });
    await expect(montar).toHaveCSS('background-color', 'rgb(11, 92, 173)');
    await expect(montar).toHaveCSS('color', 'rgb(255, 255, 255)');
  }
  expect((await page.goto('/embed/banco?socio=no-existe'))?.status()).toBe(404);
});
