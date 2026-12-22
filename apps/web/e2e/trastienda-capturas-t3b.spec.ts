// Capturas de revisión de T3b (plataformas y piezas) con la SEMILLA de la Fase 2. Solo a propósito:
//   E2E_CAPTURAS=1 E2E_TARGET=node E2E_ADMIN_EMAIL=admin@taller6mm.test DATA_DIR=<carpeta nueva> pnpm exec playwright test e2e/trastienda-capturas-t3b
// Cuenta base y carpeta de datos limpia: no toca el .datos/web de desarrollo.
import { expect, type Page, test } from '@playwright/test';

const CORREO = process.env['E2E_ADMIN_EMAIL'] ?? '';
const CLAVE = process.env['E2E_ADMIN_PASSWORD'] ?? '';
const DIR = '../../docs/informes/capturas';

test.skip(process.env['E2E_CAPTURAS'] !== '1', 'las capturas se hacen a propósito');
test.skip(process.env['E2E_TARGET'] !== 'node', 'la Trastienda solo existe en el servidor Node');

async function ficha(page: Page, entidad: 'plataformas' | 'piezas', q: string, id: string) {
  await page.goto(`/trastienda/${entidad}?q=${q}`);
  await page.screenshot({ path: `${DIR}/t3b-${entidad}-lista.png`, fullPage: true });
  await page.goto(`/trastienda/${entidad}/${id}`);
  await expect(page.getByRole('link', { name: 'Editar' })).toBeVisible();
  await page.screenshot({ path: `${DIR}/t3b-${entidad}-ficha.png`, fullPage: true });
  await page.getByRole('link', { name: 'Editar' }).click();
  await page.screenshot({ path: `${DIR}/t3b-${entidad}-editar.png`, fullPage: true });
  await page.locator('#campo-name').fill('');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.locator('#resumen-errores')).toBeVisible();
  await page.screenshot({ path: `${DIR}/t3b-${entidad}-error.png`, fullPage: true });
}

test('capturas de plataformas y piezas con datos de la semilla', async ({ page }) => {
  test.skip(test.info().project.name !== 'escritorio-1440', 'solo escritorio');
  await page.goto('/trastienda/entrar');
  await page.getByLabel('Correo').fill(CORREO);
  await page.getByLabel('Contraseña').fill(CLAVE);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/trastienda$/);
  await page.screenshot({ path: `${DIR}/t3b-inicio.png`, fullPage: true });
  await ficha(page, 'plataformas', 'colt', 'm4a1');
  await ficha(page, 'piezas', 'opt', 'opt-red-dot-micro');
  // Error entre campos: «verificada» sin fuente, y demasiados mecanismos.
  await page.goto('/trastienda/plataformas/nueva');
  await page.locator('#campo-name').fill('Plataforma de prueba');
  await page.locator('#campo-status').selectOption('verified');
  await page.locator('#campo-mechanisms').fill(Array.from({ length: 9 }, (_, n) => `Mecanismo ${n}`).join('\n'));
  await page.getByRole('button', { name: 'Crear plataforma' }).click();
  await expect(page.locator('#resumen-errores')).toBeVisible();
  await page.screenshot({ path: `${DIR}/t3b-plataformas-error-varios-campos.png`, fullPage: true });
  // Baja bloqueada: solo la parte alta de la ficha (acciones y motivo), no la ficha entera.
  for (const [entidad, id] of [
    ['plataformas', 'm4a1'],
    ['piezas', 'opt-red-dot-micro'],
  ] as const) {
    await page.goto(`/trastienda/${entidad}/${id}`);
    await expect(page.locator('#motivo-baja')).toBeVisible();
    await page.screenshot({
      path: `${DIR}/t3b-${entidad}-baja-bloqueada.png`,
      clip: { x: 0, y: 0, width: 1440, height: 560 },
    });
  }
  await page.goto('/trastienda/plataformas/m4a1');
  await page.locator('#motivo-baja').getByRole('link').first().click();
  await page.screenshot({
    path: `${DIR}/t3b-relaciones-filtradas.png`,
    clip: { x: 0, y: 0, width: 1440, height: 900 },
  });
});
