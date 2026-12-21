// Capturas de revisión de la Trastienda con la SEMILLA de la Fase 2 (datos de ejemplo reales, sin ids de prueba). Solo a propósito:
//   E2E_CAPTURAS=1 E2E_ADMIN_EMAIL=admin@taller6mm.test DATA_DIR=<carpeta nueva> pnpm exec playwright test e2e/trastienda-capturas
// Usa la cuenta base (sin sufijos de prueba) y una carpeta de datos limpia: no toca el .datos/web de desarrollo.
import { expect, test } from '@playwright/test';

const CORREO = process.env['E2E_ADMIN_EMAIL'] ?? '';
const CLAVE = process.env['E2E_ADMIN_PASSWORD'] ?? '';
const DIR = '../../docs/informes/capturas';

test.skip(process.env['E2E_CAPTURAS'] !== '1', 'las capturas se hacen a propósito');
test.skip(process.env['E2E_TARGET'] !== 'node', 'la Trastienda solo existe en el servidor Node');

test('capturas de la Trastienda con datos de la semilla', async ({ page, context }) => {
  test.skip(test.info().project.name !== 'escritorio-1440', 'solo escritorio');
  await page.goto('/trastienda/entrar');
  await page.getByLabel('Correo').fill(CORREO);
  await page.getByLabel('Contraseña').fill(CLAVE);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/trastienda$/);
  await page.screenshot({ path: `${DIR}/t3a-ux-inicio.png`, fullPage: true });

  await page.goto('/trastienda/cotas/nueva?sujeto=interface:anclaje-correa-qd-picatinny');
  await page.screenshot({ path: `${DIR}/t3a-ux-nueva-cota.png`, fullPage: true });

  // Una cota real de la semilla: el paso de la rosca de boca 14 mm horaria.
  await page.goto('/trastienda/interfaces/rosca-m14x1-cw');
  const editar = page.locator('a[href*="/editar"]', { hasText: /paso/i }).first();
  const href = (await editar.getAttribute('href')) ?? '';
  const cota = href.match(/cotas\/(\d+)/)?.[1] ?? '';
  expect(cota).not.toBe('');
  await page.goto(`/trastienda/cotas/${cota}/editar?de=sujeto`);
  await page.locator('#campo-value').fill('1,25');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cota guardada.' })).toBeVisible();
  await page.screenshot({ path: `${DIR}/t3a-ux-aviso-cambios.png`, fullPage: true });
  await page.goto('/trastienda/interfaces/rosca-m14x1-cw');
  await page.screenshot({ path: `${DIR}/t3a-ux-historial.png`, fullPage: true });

  // Conflicto sobre esa misma cota: dos personas editan a la vez.
  const otra = await context.newPage();
  await page.goto(`/trastienda/cotas/${cota}/editar`);
  await otra.goto(`/trastienda/cotas/${cota}/editar`);
  await page.locator('#campo-value').fill('1,5');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await otra.locator('#campo-value').fill('1,3');
  await otra.getByRole('button', { name: 'Guardar cambios' }).click();
  await otra.screenshot({ path: `${DIR}/t3a-ux-conflicto.png`, fullPage: true });

  await page.goto('/trastienda/interfaces?orden=usos&dir=desc');
  await page.locator('tbody th a').first().click();
  await page.screenshot({ path: `${DIR}/t3a-ux-ficha-interfaz.png`, fullPage: true });
});
