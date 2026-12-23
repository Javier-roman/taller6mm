// El Banco con datos REALES: la semilla de la Tokyo Marui SOPMOD M4 (docs/catalogo/banco-m4-sopmod.md) → API → motor → interfaz.
// Los cuatro veredictos salen con su motivo y su fuente, y nada de esto se presenta como dato ficticio.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

// El tapete enseña seis piezas a la vez: si no está, se pasa a las siguientes, como haría un cliente.
async function probar(page: Page, slug: string) {
  const pieza = page.locator(`[data-foco="pieza:${slug}"]`);
  const otras = page.getByRole('button', { name: /^Ver otras/ });
  for (let i = 0; i < 4 && (await pieza.count()) === 0; i++) await otras.click();
  await pieza.click();
}
const ranura = (page: Page, clave: string) => page.locator(`[data-foco="ranura:${clave}"]`);

async function sacarSopmod(page: Page) {
  await page.goto('/embed/banco?socio=tienda-demo&plataforma=m4a1');
  // Las montables van primero: la SOPMOD ya sale elegida.
  await expect(page.getByLabel('Réplica', { exact: true })).toHaveValue('tokyo-marui-sopmod-m4-next-gen');
  await page.getByRole('button', { name: 'Sacarla de la caja' }).click();
  await expect(page.locator('[data-titulo]')).toContainText('SOPMOD M4');
}

test.beforeEach(({ viewport }) => {
  test.skip((viewport?.width ?? 0) < 896, 'en estrecho el Banco es la lista; el móvil está aparcado');
});

test('sin piezas no hay veredicto, y se dice que el esquema no es el dibujo de la réplica', async ({ page }) => {
  await sacarSopmod(page);
  const nivel = page.locator('[data-nivel]').first();
  await expect(nivel).toContainText('no de esta réplica');
  await expect(nivel).toContainText('sin piezas');
  await expect(page.getByText('todo encaja')).toHaveCount(0);
  await expect(page.locator('[data-ranuras] > li')).toHaveCount(7);
  // Ni la lámina de la carabina de ejemplo ni el aviso de datos ficticios.
  await expect(page.locator('.bt-fija')).toHaveCount(0);
  await expect(page.getByText('réplica y piezas ficticias')).toHaveCount(0);
  await expect(page.locator('[data-ejemplo]')).toContainText('fichas oficiales');
});

test('compatible, con adaptador, incompatible y no lo sé, cada uno con su motivo', async ({ page }) => {
  await sacarSopmod(page);
  const detalle = page.locator('.bt-detalle');

  await ranura(page, 'rail.top').click();
  await probar(page, 'tokyo-marui-mtd-dot-sight');
  await expect(detalle).toContainText('Encaja');
  await expect(detalle).toContainText('tokyo-marui.co.jp');
  await expect(detalle).toContainText('confianza media');
  await probar(page, 'holosun-hs515cm');
  await expect(detalle).toContainText('No sé si encaja');
  await expect(detalle.locator('.bt-motivo')).not.toBeEmpty();
  await expect(detalle.getByRole('button', { name: 'Montar sin confirmar' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await ranura(page, 'muzzle').click();
  await probar(page, 'tokyo-marui-tactical-silencer-black');
  await expect(detalle).toContainText('No encaja');
  await expect(detalle).toContainText('16 mm');
  await expect(detalle.getByRole('button', { name: /Montar/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await ranura(page, 'magazine').click();
  await probar(page, 'tokyo-marui-twin-drum-magazine');
  await expect(detalle).toContainText('Encaja con adaptador');
  await detalle.getByRole('button', { name: 'Montar con el adaptador' }).click();
  await expect(ranura(page, 'magazine')).toContainText('con Adaptador del tambor doble');
  await expect(page.locator('[data-nivel]').first()).toContainText('todo encaja');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.locator('[data-nivel]').first()).toContainText('1 pieza');
});

test('sin infracciones de axe ni errores, en reposo y con una ranura abierta', async ({ page }) => {
  const errores: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  const mirar = async () => {
    await page.waitForTimeout(900);
    const r = await new AxeBuilder({ page })
      .include('[data-banco]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(r.violations.map((v) => [v.id, v.nodes.map((n) => n.html.slice(0, 120))])).toEqual([]);
  };
  await sacarSopmod(page);
  await mirar();
  await ranura(page, 'magazine').click();
  await mirar();
  expect(errores).toEqual([]);
});

test('una réplica sin datos de ranuras lo dice, y se puede volver a elegir sin perder el montaje', async ({ page }) => {
  await sacarSopmod(page);
  await ranura(page, 'rail.top').click();
  await probar(page, 'tokyo-marui-mtd-dot-sight');
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Cambiar de réplica' }).click();
  await page.getByRole('button', { name: 'Volver al montaje' }).click();
  await expect(ranura(page, 'rail.top')).toContainText('MTD');
  await page.getByRole('button', { name: 'Cambiar de réplica' }).click();
  await page.getByLabel('Réplica', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Sacarla de la caja' }).click();
  await expect(page.getByText('Aún no sabemos qué se le puede montar')).toBeVisible();
  await expect(page.locator('[data-ranuras] > li')).toHaveCount(0);
});

// Sin esquema de su familia, la AK, la Hi-Capa y la Glock se montan desde la lista, con los mismos veredictos y nombres de ranura en español.
for (const { plataforma, replica, ranuras, monta, resultado, noEncaja } of [
  {
    plataforma: 'ak-tacticos',
    replica: 'AK Storm',
    ranuras: ['Raíl superior', 'Raíl izquierdo', 'Raíl derecho', 'Boca del cañón', 'Raíl inferior', 'Cargador'],
    monta: 'lista:rail.side.l:tokyo-marui-an-peq16-battery-case',
    resultado: ['PEQ-16', 'con '],
    noEncaja: 'tokyo-marui-ak74-480rds-magazine',
  },
  {
    plataforma: 'hi-capa',
    replica: 'Hi-Capa 4.3 D.O.R',
    ranuras: ['Óptica', 'Linterna', 'Cargador'],
    monta: 'lista:optic:tokyo-marui-micro-pro-sight-black',
    resultado: ['Micro Pro Sight'],
    noEncaja: 'tokyo-marui-micro-pro-sight-glock-mount',
  },
  {
    plataforma: 'glock-17',
    replica: 'Glock 17',
    ranuras: ['Óptica', 'Linterna', 'Cargador'],
    monta: 'lista:optic:tokyo-marui-micro-pro-sight-black',
    resultado: ['con '],
    // Su única incompatibilidad con fuente está sobre la montura, que la lista no enseña suelta (docs/catalogo/banco-glock.md).
    noEncaja: null,
  },
])
  test(`${replica}: se monta desde la lista`, async ({ page }) => {
    await page.goto(`/embed/banco?socio=tienda-demo&plataforma=${plataforma}`);
    await page.getByRole('button', { name: 'Sacarla de la caja' }).click();
    await expect(page.locator('[data-titulo]')).toContainText(replica);
    const lista = page.locator('[data-lista]');
    await expect(lista.locator('.bt-lista-ranuras > li > h3')).toHaveText(ranuras);
    // Lo que no encaja dice por qué y no se puede montar.
    if (noEncaja) {
      await expect(lista.getByText('No encaja').first()).toBeVisible();
      await expect(page.locator(`[data-foco$=":${noEncaja}"]`)).toHaveCount(0);
    }
    await page.locator(`[data-foco="${monta}"]`).click();
    for (const texto of resultado) await expect(lista.locator('.bt-lista-puesta', { hasText: texto })).toHaveCount(1);
    await expect(page.locator('[data-nivel]').first()).toContainText('todo encaja');
  });
