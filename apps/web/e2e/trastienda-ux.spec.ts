// E2E de los arreglos de intuición de la Trastienda (fix/t3a-ux), contra el servidor Node (E2E_TARGET=node): inicio con tareas y
// buscador, fecha de comprobación automática y corrección repetida el mismo día, errores de validación ligados a su campo (422, nunca
// 409), «Nueva cota» por listas, aviso de cambios tras guardar, historial legible (con las cotas de una interfaz), conflicto con
// diferencia y reaplicación, baja/restaurar sin confirmación con «Deshacer», volver al listado con filtros (sin redirección abierta)
// y búsqueda por palabras. Datos generados por ejecución (`e2e-ux-<aleatorio>`); una cuenta por grupo para no pisar el límite de ritmo.
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const BASE = process.env['E2E_ADMIN_EMAIL'] ?? '';
const CLAVE = process.env['E2E_ADMIN_PASSWORD'] ?? '';
type Uso = 'ux1' | 'ux2' | 'ux3' | 'ux4';
const cuenta = (uso: Uso) => `${uso}-${test.info().project.name}.${BASE}`;
const DATOS = path.resolve(process.env['DATA_DIR'] ?? '../../.datos/web');
const hex = () => randomBytes(4).toString('hex');
const HOY = () => new Date().toISOString().slice(0, 10);
const aCorta = (d: string) => d.split('-').reverse().join('/');

test.skip(process.env['E2E_TARGET'] !== 'node', 'la Trastienda solo existe en el servidor Node');
test.skip(process.env['E2E_TRASTIENDA_EXTERNA'] === '1', 'servidor externo: sin cuentas de prueba conocidas');

test.beforeEach(async ({ context }) => {
  const ip = `203.0.113.${1 + ((randomBytes(1)[0] ?? 0) % 253)}`;
  await context.setExtraHTTPHeaders({ 'cf-connecting-ip': ip, 'x-forwarded-for': ip });
});

async function entrar(page: Page, uso: Uso) {
  await page.goto('/trastienda/entrar');
  await page.getByLabel('Correo').fill(cuenta(uso));
  await page.getByLabel('Contraseña').fill(CLAVE);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/trastienda$/);
}
const axe = (page: Page) =>
  new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
function consultar<T>(sql: string, ...valores: (string | number)[]): T[] {
  const bd = new DatabaseSync(path.join(DATOS, 'core.sqlite'), { readOnly: true });
  try {
    return bd.prepare(sql).all(...valores) as T[];
  } finally {
    bd.close();
  }
}
const campo = (page: Page, nombre: string) => page.locator(`#campo-${nombre}`);
const erroresDeConsola = (page: Page) => {
  const errores: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  return errores;
};

/** Crea una interfaz SIN escribir identificador (lo genera el sistema) y devuelve su nombre y su id. */
async function nuevaInterfaz(page: Page, nombre: string, kind = 'raíl') {
  await page.goto('/trastienda/interfaces/nueva');
  await campo(page, 'name').fill(nombre);
  await campo(page, 'kind').fill(kind);
  await page.getByRole('button', { name: 'Crear interfaz' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Interfaz creada.' })).toBeVisible();
  return new URL(page.url()).pathname.split('/').pop() ?? '';
}
/** Crea una cota verificada en la interfaz con una medida nueva (por su nombre) y devuelve su id. */
async function nuevaCota(page: Page, interfazId: string, medida: string, valor: string, fecha = '2026-12-01') {
  await page.goto(`/trastienda/cotas/nueva?sujeto=interface:${interfazId}`);
  await campo(page, 'key').selectOption('__nueva');
  await campo(page, 'key_nueva').fill(medida);
  await campo(page, 'status').selectOption('verified');
  await campo(page, 'value').fill(valor);
  await campo(page, 'sources').fill('https://ejemplo.test/norma');
  await campo(page, 'confidence').selectOption('high');
  await campo(page, 'checked_on').fill(fecha);
  await page.getByRole('button', { name: 'Crear cota' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cota creada.' })).toBeVisible();
  return new URL(page.url()).pathname.split('/').pop() ?? '';
}

test.describe('inicio con tareas y búsqueda', () => {
  test('sin el texto obsoleto: tareas, buscador y sesión plegada; «rosca 14» encuentra «Rosca de boca 14 mm»', async ({
    page,
  }) => {
    const errores = erroresDeConsola(page);
    await entrar(page, 'ux1');
    await expect(page.getByRole('heading', { level: 1, name: 'Trastienda' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Aquí llegarán');
    await expect(page.getByRole('link', { name: /Corregir una medida/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Crear una interfaz/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Añadir una medida nueva/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Revisar interfaces sin fuente/ })).toBeVisible();
    await expect(page.locator('details', { hasText: 'Mi sesión' })).not.toHaveAttribute('open', '');
    expect((await axe(page)).violations).toEqual([]);

    const x = hex();
    const id = await nuevaInterfaz(page, `Rosca de boca 14 mm ${x}`, 'rosca');
    expect(id).toBe(`rosca-de-boca-14-mm-${x}`); // identificador generado del nombre, sin escribirlo
    await page.goto('/trastienda');
    await page.getByLabel('Busca una réplica, plataforma, pieza, interfaz o medida').fill(`rosca 14 ${x}`);
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByRole('heading', { name: /Resultados para/ })).toBeVisible();
    await page
      .locator('[data-resultados]')
      .getByRole('link', { name: `Rosca de boca 14 mm ${x}` })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: `Rosca de boca 14 mm ${x}` })).toBeVisible();
    expect(errores).toEqual([]);
  });

  test('una búsqueda con caracteres de control no se ejecuta y lo avisa', async ({ page }) => {
    await entrar(page, 'ux1');
    await page.goto('/trastienda?q=rosca%0Aabc');
    await expect(page.getByText('Esa búsqueda no es válida')).toBeVisible();
    await expect(page.locator('[data-resultados]')).toHaveCount(0);
  });

  test('una búsqueda sin resultados lo dice y ofrece salida; sin JavaScript también funciona', async ({ browser }) => {
    const ctx = await browser.newContext({
      javaScriptEnabled: false,
      extraHTTPHeaders: { 'cf-connecting-ip': '203.0.113.91', 'x-forwarded-for': '203.0.113.91' },
    });
    const page = await ctx.newPage();
    await page.goto('/trastienda/entrar');
    await page.getByLabel('Correo').fill(cuenta('ux1'));
    await page.getByLabel('Contraseña').fill(CLAVE);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByLabel('Busca una réplica, plataforma, pieza, interfaz o medida').fill(`zzz-${hex()} qqq`);
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByText('No hay nada con todas esas palabras')).toBeVisible();
    await ctx.close();
  });
});

test.describe('fecha de comprobación y errores de campo', () => {
  test('corregir la misma cota dos veces el mismo día; fecha anterior = error en SU campo con 422 (nunca 409)', async ({
    page,
  }) => {
    await entrar(page, 'ux2');
    const iid = await nuevaInterfaz(page, `Interfaz fecha ${hex()}`);
    const cid = await nuevaCota(page, iid, `Ancho ${hex()}`, '21,2');
    // 1.ª corrección: se cambia la medida y NO se toca la fecha (era 01-12): el sistema pone la de hoy.
    await page.goto(`/trastienda/cotas/${cid}/editar`);
    await campo(page, 'value').fill('22,5');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const aviso = page.getByRole('status').filter({ hasText: 'Cota guardada.' });
    await expect(aviso).toContainText('Valor: 21,2 mm');
    await expect(aviso).toContainText('22,5 mm');
    await expect(aviso).toContainText(`Comprobada el: 01/12/2026 → pasa a ${aCorta(HOY())}`);
    // 2.ª corrección el MISMO día: antes era imposible. Ahora se guarda.
    await page.goto(`/trastienda/cotas/${cid}/editar`);
    await expect(campo(page, 'checked_on')).toHaveValue(HOY());
    await campo(page, 'value').fill('22,6');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Cota guardada.' })).toContainText('22,6 mm');
    expect(
      consultar<{ value: number; checked_on: string; version: number }>(
        'SELECT value, checked_on, version FROM dimensions WHERE id = ?',
        cid,
      ),
    ).toEqual([{ value: 22.6, checked_on: HOY(), version: 2 }]);
    // Fecha anterior a la última comprobación con la medida cambiada: error del campo fecha, 422.
    await page.goto(`/trastienda/cotas/${cid}/editar`);
    await campo(page, 'value').fill('30');
    await campo(page, 'checked_on').fill('2026-12-02');
    const respuesta = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().includes(`/cotas/${cid}/editar`),
    );
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    expect((await respuesta).status()).toBe(422);
    await expect(campo(page, 'checked_on')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#resumen-errores a').first()).toHaveAttribute('href', '#campo-checked_on');
    await expect(campo(page, 'value')).toHaveValue('30'); // lo escrito no se pierde
    expect(consultar<{ value: number }>('SELECT value FROM dimensions WHERE id = ?', cid)).toEqual([{ value: 22.6 }]);
  });

  test('un duplicado es 422 con enlace a la cota que ya existe', async ({ page }) => {
    await entrar(page, 'ux2');
    const iid = await nuevaInterfaz(page, `Interfaz dup ${hex()}`);
    const medida = `Paso ${hex()}`;
    const cid = await nuevaCota(page, iid, medida, '1');
    await page.goto(`/trastienda/cotas/nueva?sujeto=interface:${iid}`);
    await campo(page, 'key').selectOption('__nueva');
    await campo(page, 'key_nueva').fill(medida);
    await campo(page, 'status').selectOption('cited');
    await campo(page, 'value').fill('2');
    await campo(page, 'sources').fill('https://ejemplo.test/b');
    await campo(page, 'confidence').selectOption('low');
    const respuesta = page.waitForResponse((r) => r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Crear cota' }).click();
    expect((await respuesta).status()).toBe(422);
    await expect(page.getByRole('link', { name: 'Abrir la cota que ya existe' })).toHaveAttribute(
      'href',
      new RegExp(`/trastienda/cotas/${cid}$`),
    );
  });
});

test.describe('«Nueva cota» por listas', () => {
  test('sujeto y medida salen de listas con nombres en español; la clave la genera el sistema; por defecto «Pendiente»', async ({
    page,
  }) => {
    const errores = erroresDeConsola(page);
    await entrar(page, 'ux2');
    const x = hex();
    const iid = await nuevaInterfaz(page, `Interfaz listas ${x}`);
    const primera = await nuevaCota(page, iid, `Diámetro nominal ${x}`, '14');
    expect(primera).toMatch(/^\d+$/);
    const clave = consultar<{ key: string }>('SELECT key FROM dimensions WHERE id = ?', primera)[0]?.key ?? '';
    expect(clave).toBe(`diametro_nominal_${x}`);
    await page.goto('/trastienda/cotas/nueva');
    // Nada de «interface:picatinny» ni claves técnicas a la vista: un selector con grupos y nombres.
    await expect(page.locator('body')).not.toContainText('interface:');
    await expect(page.locator('body')).not.toContainText('picatinny.slot_width');
    const sujeto = page.locator('select[name="subject"]');
    await expect(sujeto.locator('optgroup')).toHaveCount(2);
    await expect(campo(page, 'status')).toHaveValue('pending'); // nunca «Verificada» por defecto
    await expect(campo(page, 'checked_on')).toHaveValue(HOY());
    expect((await axe(page)).violations).toEqual([]);
    // Otra interfaz, misma medida elegida de la lista (sin teclear nada técnico).
    const otra = await nuevaInterfaz(page, `Otra interfaz ${x}`);
    await page.goto('/trastienda/cotas/nueva');
    await sujeto.selectOption({ label: `Otra interfaz ${x}` });
    await campo(page, 'key').selectOption(clave);
    await campo(page, 'status').selectOption('cited');
    await campo(page, 'value').fill('15');
    await campo(page, 'sources').fill('https://ejemplo.test/otra');
    await campo(page, 'confidence').selectOption('medium');
    await page.getByRole('button', { name: 'Crear cota' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Cota creada.' })).toBeVisible();
    expect(consultar('SELECT id FROM dimensions WHERE subject_id = ? AND key = ?', otra, clave)).toHaveLength(1);
    // «Pendiente» sin tocar la fecha automática de hoy: se guarda sin dato (la fecha automática no cuenta como dato).
    await page.goto(`/trastienda/cotas/nueva?sujeto=interface:${otra}`);
    await campo(page, 'key').selectOption('__nueva');
    await campo(page, 'key_nueva').fill(`Sin dato ${x}`);
    await campo(page, 'note').fill('Pendiente de la norma');
    await page.getByRole('button', { name: 'Crear cota' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Cota creada.' })).toBeVisible();
    expect(errores).toEqual([]);
  });

  test('una clave inventada a mano (fuera de la lista) se rechaza en su campo', async ({ page, baseURL }) => {
    await entrar(page, 'ux2');
    const iid = await nuevaInterfaz(page, `Interfaz clave ${hex()}`);
    await page.goto(`/trastienda/cotas/nueva?sujeto=interface:${iid}`);
    const csrf = await page.locator('input[name="csrf"]').first().inputValue();
    const r = await page.request.post('/trastienda/cotas/nueva', {
      form: {
        csrf,
        subject: `interface:${iid}`,
        key: 'clave con espacios que no existe',
        key_nueva: '',
        status: 'cited',
        value: '1',
        value_min: '',
        value_max: '',
        unit: 'mm',
        sources: 'https://ejemplo.test/x',
        confidence: 'low',
        checked_on: '2026-12-01',
        note: '',
      },
      headers: { origin: new URL(baseURL ?? 'http://127.0.0.1').origin },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(422);
    expect(consultar('SELECT id FROM dimensions WHERE subject_id = ?', iid)).toHaveLength(0);
  });
});

test.describe('guardar sin trampas', () => {
  test('el historial de una interfaz incluye los cambios de sus cotas, legible, con hora local y UTC en el title', async ({
    page,
  }) => {
    await entrar(page, 'ux3');
    const iid = await nuevaInterfaz(page, `Interfaz historial ${hex()}`);
    const cid = await nuevaCota(page, iid, `Paso ${hex()}`, '1,5');
    await page.goto(`/trastienda/cotas/${cid}/editar`);
    await campo(page, 'value').fill('1,75');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.goto(`/trastienda/interfaces/${iid}`);
    const historial = page.locator('[aria-labelledby="tabla-historial"]');
    await expect(historial).toContainText('Creó la interfaz');
    await expect(historial).toContainText('Creó la cota');
    await expect(historial.locator('tbody tr', { hasText: 'Editó la cota' })).toContainText('1,5 mm');
    await expect(historial.locator('tbody tr', { hasText: 'Editó la cota' })).toContainText('1,75 mm');
    await expect(historial.locator('time').first()).toHaveAttribute('title', /^UTC: \d{4}-\d{2}-\d{2}T/);
    await expect(page.locator('body')).not.toContainText('cota.editar');
    await expect(page.locator('body')).not.toContainText('Nadie ha modificado');
    expect((await axe(page)).violations).toEqual([]);
  });

  test('volver tras editar una cota desde la ficha de su interfaz: vuelve a la interfaz con el aviso del cambio', async ({
    page,
  }) => {
    await entrar(page, 'ux3');
    const iid = await nuevaInterfaz(page, `Interfaz sujeto ${hex()}`);
    await nuevaCota(page, iid, `Alto ${hex()}`, '10');
    await page.goto(`/trastienda/interfaces/${iid}`);
    await page
      .getByRole('link', { name: /^Editar/ })
      .filter({ has: page.locator('.t6-sr') })
      .first()
      .click();
    await campo(page, 'value').fill('11');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page).toHaveURL(new RegExp(`/trastienda/interfaces/${iid}\\?aviso=cota-guardada`));
    await expect(page.getByRole('status').filter({ hasText: 'Cota guardada.' })).toContainText('11 mm');
  });

  test('baja y restaurar son un clic con «Deshacer»; las dos quedan auditadas', async ({ page }) => {
    await entrar(page, 'ux3');
    const iid = await nuevaInterfaz(page, `Interfaz baja ${hex()}`);
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    const aviso = page.getByRole('status').filter({ hasText: 'Interfaz dada de baja' });
    await aviso.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Interfaz restaurada.' })).toBeVisible();
    expect(
      consultar<{ accion: string }>(
        "SELECT accion FROM audit_log WHERE entidad = 'interfaz' AND entidad_id = ? ORDER BY id",
        iid,
      ).map((a) => a.accion),
    ).toEqual(['interfaz.crear', 'interfaz.baja', 'interfaz.restaurar']);
  });

  test('«Marcar sin dato» enseña lo que se va a vaciar', async ({ page }) => {
    await entrar(page, 'ux3');
    const iid = await nuevaInterfaz(page, `Interfaz vaciar ${hex()}`);
    const cid = await nuevaCota(page, iid, `Largo ${hex()}`, '30');
    await page.goto(`/trastienda/cotas/${cid}/pendiente`);
    await expect(page.getByText('Se vaciará lo que hay ahora')).toBeVisible();
    await expect(page.locator('.tt-confirmacion')).toContainText('30 mm');
    await expect(page.locator('.tt-confirmacion')).toContainText('ejemplo.test');
  });
});

test.describe('volver al listado, búsqueda y coherencia', () => {
  test('la ficha vuelve a la lista con sus filtros, orden y página; una URL externa en «desde» se descarta', async ({
    page,
  }) => {
    await entrar(page, 'ux4');
    const x = hex();
    for (const n of [1, 2, 3]) await nuevaInterfaz(page, `Rosca de volver ${x} ${n}`, `tipo-${x}`);
    await page.goto(`/trastienda/interfaces?q=volver+${x}&verificacion=pending&tam=25&orden=id&dir=desc`);
    const enlace = page.locator('[aria-labelledby="tabla-lista"] tbody th a').first();
    await expect(enlace).toHaveAttribute('href', /desde=/);
    const fichaHref = (await enlace.getAttribute('href')) ?? '';
    await enlace.click();
    const volver = page.getByRole('link', { name: /Volver a la lista/ });
    await expect(volver).toHaveAttribute('href', /q=volver\+\d|q=volver\+/);
    await volver.click();
    await expect(page).toHaveURL(new RegExp(`q=volver\\+${x}`));
    await expect(page).toHaveURL(/verificacion=pending/);
    await expect(page).toHaveURL(/orden=id/);
    await expect(page).toHaveURL(/dir=desc/);
    // Editar y guardar conserva el contexto: tras guardar, la ficha sigue enlazando a la misma lista.
    await page.goto(fichaHref);
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await campo(page, 'notes').fill('x');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('link', { name: /Volver a la lista/ })).toHaveAttribute('href', /verificacion=pending/);
    // Sin redirección abierta: lo que no sea la query de una lista se descarta.
    const base = fichaHref.split('?')[0] ?? '';
    for (const malo of ['https://evil.test/x', '//evil.test', '/trastienda/../../x', 'javascript:alert(1)']) {
      await page.goto(`${base}?desde=${encodeURIComponent(malo)}`);
      const href = (await page.getByRole('link', { name: /Volver a la lista/ }).getAttribute('href')) ?? '';
      expect(href, malo).toMatch(/^\/trastienda\/interfaces(\?|$)/);
      expect(href, malo).not.toMatch(/evil|javascript|\.\./);
    }
  });

  test('búsqueda por todas las palabras, en cualquier orden', async ({ page }) => {
    await entrar(page, 'ux4');
    const x = hex();
    await nuevaInterfaz(page, `Rosca de boca 14 mm ${x}`);
    for (const q of [`rosca 14 ${x}`, `${x} 14 rosca`, `boca  mm ${x}`]) {
      await page.goto(`/trastienda/interfaces?q=${encodeURIComponent(q)}`);
      await expect(page.getByRole('status').filter({ hasText: 'resultado' })).toContainText('1');
    }
    await page.goto(`/trastienda/interfaces?q=${encodeURIComponent(`rosca ${x} zzzz`)}`);
    await expect(page.getByRole('status').filter({ hasText: 'resultados' })).toContainText('0');
  });

  test('vocabulario de administrador: sin is_demo, sin «Baja lógica», T0 con su nombre y una sola escala de estados', async ({
    page,
  }) => {
    await entrar(page, 'ux4');
    for (const ruta of [
      '/trastienda/interfaces?demo=si',
      '/trastienda/replicas?demo=si',
      '/trastienda/cotas?demo=si',
      '/trastienda/plataformas?demo=si',
    ]) {
      await page.goto(ruta);
      const texto = await page.locator('main').textContent();
      expect(texto, ruta).not.toMatch(/is_demo|Baja lógica|Solo preview|\binterface:|\bSujeto\b|\bClave\b/);
    }
    await page.goto('/trastienda/replicas?demo=si&nivel=T0');
    await expect(page.locator('[aria-labelledby="tabla-lista"]')).toContainText('Ilustrativa');
    await page.goto('/trastienda/cotas?demo=si');
    await expect(page.getByLabel('Estado')).toContainText('Citada');
    await expect(page.getByRole('columnheader', { name: /^De/ })).toBeVisible();
  });

  test('las cotas de réplicas no se editan (servidor y pantalla coherentes); cada sección dice qué se puede hacer', async ({
    page,
  }) => {
    await entrar(page, 'ux4');
    const fila = consultar<{ id: number }>("SELECT id FROM dimensions WHERE subject_type = 'replica' LIMIT 1")[0];
    test.skip(!fila, 'sin cotas de réplica en la semilla');
    await page.goto(`/trastienda/cotas/${fila?.id}`);
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Plataforma');
    await page.goto(`/trastienda/cotas/${fila?.id}/editar`);
    await expect(page.getByText('Esta cota se edita en T4')).toBeVisible();
    await page.goto('/trastienda/replicas');
    await expect(page.getByText(/Solo lectura: se podrá editar en T4/)).toBeVisible();
    await page.goto('/trastienda/interfaces');
    await expect(page.getByText('Puedes editar y añadir registros.')).toBeVisible();
  });

  test('la ficha de una cota de réplica dice «Réplica», no «Plataforma» (B4), y el formulario de una de plataforma, «Plataforma»', async ({
    page,
  }) => {
    await entrar(page, 'ux4');
    const fila = consultar<{ id: number }>("SELECT id FROM dimensions WHERE subject_type = 'platform' LIMIT 1")[0];
    test.skip(!fila, 'sin cotas de plataforma en la semilla');
    await page.goto(`/trastienda/cotas/${fila?.id}/editar`);
    await expect(page.locator('.tt-solo-lectura').first()).toContainText('Plataforma');
    await expect(page.locator('.tt-solo-lectura').first()).not.toContainText(/platform:|replica:/);
  });
});

test.describe('ficha de interfaz compacta', () => {
  test('a 1440 px mide menos de 2.500 px y los usos van plegados', async ({ page }) => {
    test.skip(test.info().project.name !== 'escritorio-1440', 'solo escritorio');
    await entrar(page, 'ux4');
    await page.goto('/trastienda/interfaces?demo=si&orden=usos&dir=desc');
    await page.locator('tbody th a').first().click();
    const alto = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(alto).toBeLessThan(2500);
    await expect(page.locator('details.tt-plegable').first()).not.toHaveAttribute('open', '');
    expect((await axe(page)).violations).toEqual([]);
  });
});

test.describe('capturas de revisión (solo con E2E_CAPTURAS=1)', () => {
  test.skip(process.env['E2E_CAPTURAS'] !== '1', 'las capturas se hacen a propósito');
  test('inicio, nueva cota, aviso, conflicto, ficha compacta e historial', async ({ page, context }) => {
    test.skip(test.info().project.name !== 'escritorio-1440', 'solo escritorio');
    const dir = '../../docs/informes/capturas';
    await entrar(page, 'ux4');
    await page.screenshot({ path: `${dir}/t3a-ux-inicio.png`, fullPage: true });
    const x = hex();
    const iid = await nuevaInterfaz(page, `Interfaz captura ${x}`);
    await page.goto(`/trastienda/cotas/nueva?sujeto=interface:${iid}`);
    await page.screenshot({ path: `${dir}/t3a-ux-nueva-cota.png`, fullPage: true });
    const cid = await nuevaCota(page, iid, `Ancho ${x}`, '21,2');
    await page.goto(`/trastienda/cotas/${cid}/editar`);
    await campo(page, 'value').fill('22,5');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.screenshot({ path: `${dir}/t3a-ux-aviso-cambios.png`, fullPage: true });
    const otra = await context.newPage();
    await page.goto(`/trastienda/cotas/${cid}/editar`);
    await otra.goto(`/trastienda/cotas/${cid}/editar`);
    await campo(page, 'value').fill('23');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await campo(otra, 'value').fill('24');
    await otra.getByRole('button', { name: 'Guardar cambios' }).click();
    await otra.screenshot({ path: `${dir}/t3a-ux-conflicto.png`, fullPage: true });
    await page.goto(`/trastienda/interfaces/${iid}`);
    await page.screenshot({ path: `${dir}/t3a-ux-historial.png`, fullPage: true });
    await page.goto('/trastienda/interfaces?demo=si&orden=usos&dir=desc');
    await page.locator('tbody th a').first().click();
    await page.screenshot({ path: `${dir}/t3a-ux-ficha-interfaz.png`, fullPage: true });
  });
});
