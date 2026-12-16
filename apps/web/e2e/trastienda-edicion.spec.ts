// E2E de la EDICIÓN del catálogo en la Trastienda (T3a) contra el servidor Node (E2E_TARGET=node): acceso, CSRF, validación de
// cotas, concurrencia, baja lógica y restauración, auditoría con antes y después (leída de la base con solo lectura), auditoría
// atómica (un trigger de pruebas la «tumba»), caché de filtros, límite de ritmo, asignación masiva, teclado, axe, consola y sin JS.
// Todo con datos generados por ejecución (ids `e2e-ed-<aleatorio>`): nada fijo ni real. Una cuenta por grupo de pruebas: el límite de
// escritura es por cuenta y las pruebas no se pisan.
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const BASE = process.env['E2E_ADMIN_EMAIL'] ?? '';
const CLAVE = process.env['E2E_ADMIN_PASSWORD'] ?? '';
type Uso = 'edita1' | 'edita2' | 'edita3' | 'edita4' | 'edita5' | 'edita6' | 'ritmo';
const cuenta = (uso: Uso) => `${uso}-${test.info().project.name}.${BASE}`;
const DATOS = path.resolve(process.env['DATA_DIR'] ?? '../../.datos/web');
const unico = (p: string) => `e2e-ed-${p}-${randomBytes(4).toString('hex')}`;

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
/** Lectura directa de la base (solo lectura) para comprobar lo que la web no enseña: antes/después de la auditoría. */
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

async function crearInterfaz(page: Page, id: string, extra: Record<string, string> = {}) {
  await page.goto('/trastienda/interfaces/nueva');
  await campo(page, 'id').fill(id);
  await campo(page, 'name').fill(extra['name'] ?? `Interfaz ${id}`);
  await campo(page, 'kind').fill(extra['kind'] ?? 'raíl');
  for (const [k, v] of Object.entries(extra)) if (!['name', 'kind'].includes(k)) await campo(page, k).fill(v);
  await page.getByRole('button', { name: 'Crear interfaz' }).click();
}
const csrfDe = (page: Page) => page.locator('input[name="csrf"]').first().inputValue();
const origenDe = (baseURL: string | undefined) => new URL(baseURL ?? 'http://127.0.0.1').origin;

test.describe('acceso y CSRF', () => {
  test('sin sesión: las rutas de edición redirigen (GET) o dan 404 (POST), igual exista o no el registro', async ({
    request,
    baseURL,
  }) => {
    for (const ruta of [
      '/trastienda/interfaces/nueva',
      '/trastienda/cotas/nueva',
      '/trastienda/interfaces/no-existe/editar',
      '/trastienda/cotas/1/pendiente',
    ]) {
      const g = await request.get(ruta, { maxRedirects: 0 });
      expect(g.status(), ruta).toBe(303);
      expect(g.headers()['location']).toBe('/trastienda/entrar');
      const p = await request.post(ruta, {
        maxRedirects: 0,
        headers: { origin: origenDe(baseURL) },
        form: { name: 'x' },
      });
      expect(p.status(), ruta).toBe(404);
    }
  });

  test('con sesión, un POST sin token, con token erróneo, sin origen o de otro origen se rechaza y no escribe nada', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'edita1');
    await page.goto('/trastienda/interfaces/nueva');
    const csrf = await csrfDe(page);
    const id = unico('csrf');
    const datos = { id, name: 'Intento', kind: 'raíl', status: 'pending' };
    const casos: [string, Record<string, string>, Record<string, string>][] = [
      ['sin token', datos, { origin: origenDe(baseURL) }],
      ['token erróneo', { ...datos, csrf: `${csrf.slice(0, -2)}00` }, { origin: origenDe(baseURL) }],
      ['sin origen', { ...datos, csrf }, {}],
      ['otro origen', { ...datos, csrf }, { origin: 'https://evil.example' }],
    ];
    for (const [nombre, form, headers] of casos) {
      const r = await page.request.post('/trastienda/interfaces/nueva', { form, headers, maxRedirects: 0 });
      expect(r.status(), nombre).toBe(403);
    }
    expect(consultar('SELECT id FROM interfaces WHERE id = ?', id)).toHaveLength(0);
  });

  test('asignación masiva: campos no declarados (is_demo, id, deleted_at…) rechazan todo el envío', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'edita1');
    const id = unico('masa');
    await crearInterfaz(page, id);
    await expect(page).toHaveURL(new RegExp(`/trastienda/interfaces/${id}\\?aviso=interfaz-creada`));
    await page.goto(`/trastienda/interfaces/${id}/editar`);
    const csrf = await csrfDe(page);
    for (const extra of [
      { is_demo: '1' },
      { deleted_at: '2026-01-01T00:00:00Z' },
      { id: 'otro' },
      { ['__proto__']: 'x' },
    ]) {
      const r = await page.request.post(`/trastienda/interfaces/${id}/editar`, {
        form: { csrf, version: '0', name: 'Hackeada', kind: 'raíl', status: 'pending', ...extra },
        headers: { origin: origenDe(baseURL) },
        maxRedirects: 0,
      });
      expect(r.status(), JSON.stringify(extra)).toBe(400);
    }
    expect(
      consultar<{ name: string; is_demo: number; version: number }>(
        'SELECT name, is_demo, version FROM interfaces WHERE id = ?',
        id,
      ),
    ).toEqual([{ name: `Interfaz ${id}`, is_demo: 0, version: 0 }]);
  });
});

test.describe('interfaces: alta, edición, validación y auditoría', () => {
  test('alta con el formulario: PRG a la ficha con aviso, auditada (antes/después); el botón «Editar» aparece', async ({
    page,
  }) => {
    const errores = erroresDeConsola(page);
    await entrar(page, 'edita2');
    const id = unico('alta');
    await page.goto('/trastienda/interfaces');
    await page.getByRole('link', { name: 'Nueva interfaz' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva interfaz' })).toBeVisible();
    await crearInterfaz(page, id, {
      name: `Raíl de prueba ${id}`,
      description: 'Descripción con <b>etiquetas</b> escapadas',
    });
    await expect(page).toHaveURL(new RegExp(`/trastienda/interfaces/${id}\\?aviso=interfaz-creada`));
    await expect(page.getByRole('status').filter({ hasText: 'Interfaz creada.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar' })).toBeVisible();
    await expect(page.getByText('<b>etiquetas</b>')).toBeVisible(); // escapado: se ve el texto, no negrita
    await expect(page.locator('code', { hasText: 'interfaz.crear' })).toBeVisible();
    const a = consultar<{
      antes_json: string | null;
      despues_json: string;
      ip_hash: string | null;
      request_id: string;
    }>(
      "SELECT antes_json, despues_json, ip_hash, request_id FROM audit_log WHERE entidad = 'interfaz' AND entidad_id = ?",
      id,
    );
    expect(a).toHaveLength(1);
    expect(a[0]?.antes_json).toBeNull();
    expect(JSON.parse(a[0]?.despues_json ?? '{}')).toMatchObject({
      name: `Raíl de prueba ${id}`,
      status: 'pending',
      version: 0,
    });
    expect(a[0]?.ip_hash).toMatch(/^[0-9a-f]{32}$/);
    expect(a[0]?.request_id).toBeTruthy();
    expect(consultar<{ n: number }>('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)[0]?.n).toBe(0);
    expect(errores).toEqual([]);
  });

  test('identificador repetido: aviso en su campo, sin duplicar', async ({ page }) => {
    await entrar(page, 'edita2');
    const id = unico('dup');
    await crearInterfaz(page, id);
    await expect(page).toHaveURL(/aviso=interfaz-creada/);
    await crearInterfaz(page, id);
    await expect(campo(page, 'id')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#resumen-errores')).toContainText('Ya existe una interfaz con ese identificador');
  });

  test('errores de validación: resumen con enlaces a cada campo, aria-invalid y aria-describedby; axe limpio', async ({
    page,
  }) => {
    await entrar(page, 'edita2');
    const id = unico('val');
    await page.goto('/trastienda/interfaces/nueva');
    await campo(page, 'id').fill(id);
    await campo(page, 'name').fill('Verificada sin fuente');
    await campo(page, 'status').selectOption('verified');
    await campo(page, 'source_url').fill('http://ejemplo.test/x');
    await campo(page, 'source_checked_on').evaluate((el) => {
      (el as HTMLInputElement).max = ''; // el navegador no impide el envío: el servidor decide
    });
    await campo(page, 'source_checked_on').fill('2999-01-01');
    await page.getByRole('button', { name: 'Crear interfaz' }).click();
    const resumen = page.locator('#resumen-errores');
    await expect(resumen).toBeVisible();
    await expect(resumen).toContainText('Hay 3 errores');
    for (const c of ['source_url', 'source_checked_on', 'confidence']) {
      await expect(campo(page, c)).toHaveAttribute('aria-invalid', 'true');
      const d = await campo(page, c).getAttribute('aria-describedby');
      expect(d).toBeTruthy();
      for (const idDesc of (d ?? '').split(' ')) await expect(page.locator(`[id="${idDesc}"]`)).toBeAttached();
    }
    await expect(resumen.getByRole('link', { name: /https/ })).toHaveAttribute('href', '#campo-source_url');
    await expect(page.locator('input[name="name"]')).toHaveValue('Verificada sin fuente'); // lo escrito no se pierde
    expect(consultar('SELECT id FROM interfaces WHERE id = ?', id)).toHaveLength(0);
    const r = await axe(page);
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });

  test('edición: guarda, audita antes y después; sin cambios no escribe; el slug es de solo lectura', async ({
    page,
  }) => {
    await entrar(page, 'edita3');
    const id = unico('edit');
    await crearInterfaz(page, id);
    await page.getByRole('link', { name: 'Editar' }).click();
    await expect(page.locator('input[name="id"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Guardar cambios' }).click(); // sin tocar nada
    await expect(page.getByRole('status').filter({ hasText: 'No había nada que cambiar' })).toBeVisible();
    expect(consultar<{ n: number }>('SELECT COUNT(*) AS n FROM audit_log WHERE entidad_id = ?', id)[0]?.n).toBe(1);
    await page.getByRole('link', { name: 'Editar' }).click();
    await campo(page, 'name').fill('Nombre editado');
    await campo(page, 'notes').fill('Una nota\ncon dos líneas');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
    const fila = consultar<{ accion: string; antes_json: string; despues_json: string }>(
      'SELECT accion, antes_json, despues_json FROM audit_log WHERE entidad_id = ? ORDER BY id DESC LIMIT 1',
      id,
    )[0];
    expect(fila?.accion).toBe('interfaz.editar');
    expect(JSON.parse(fila?.antes_json ?? '{}')).toMatchObject({ name: `Interfaz ${id}`, notes: null, version: 0 });
    expect(JSON.parse(fila?.despues_json ?? '{}')).toMatchObject({
      name: 'Nombre editado',
      notes: 'Una nota\ncon dos líneas',
      version: 1,
    });
  });

  test('concurrencia: la segunda edición con la versión vieja avisa y no pisa; lo escrito queda en pantalla', async ({
    page,
    context,
  }) => {
    await entrar(page, 'edita3');
    const id = unico('conc');
    await crearInterfaz(page, id);
    const otra = await context.newPage();
    await page.goto(`/trastienda/interfaces/${id}/editar`);
    await otra.goto(`/trastienda/interfaces/${id}/editar`);
    await campo(page, 'name').fill('Primera persona');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
    await campo(otra, 'name').fill('Segunda persona');
    await otra.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(otra.getByRole('alert').filter({ hasText: 'Otra persona ha cambiado este registro' })).toBeVisible();
    await expect(campo(otra, 'name')).toHaveValue('Segunda persona');
    await expect(otra.getByRole('link', { name: 'Recargar con los datos actuales' })).toBeVisible();
    expect(
      consultar<{ name: string; version: number }>('SELECT name, version FROM interfaces WHERE id = ?', id),
    ).toEqual([{ name: 'Primera persona', version: 1 }]);
    expect(
      consultar<{ n: number }>(
        "SELECT COUNT(*) AS n FROM audit_log WHERE entidad_id = ? AND accion = 'interfaz.editar'",
        id,
      )[0]?.n,
    ).toBe(1);
    await otra.getByRole('link', { name: 'Recargar con los datos actuales' }).click();
    await expect(campo(otra, 'name')).toHaveValue('Primera persona');
  });

  test('auditoría atómica: si falla la fila de auditoría, el cambio no se guarda (error genérico, sin detalles)', async ({
    page,
  }) => {
    await entrar(page, 'edita4');
    const id = unico('atom');
    await crearInterfaz(page, id);
    await page.getByRole('link', { name: 'Editar' }).click();
    const r = await page.request.post(page.url(), {
      form: { csrf: await csrfDe(page), version: '0', name: 'e2e-fallo-auditoria', kind: 'raíl', status: 'pending' },
      headers: { origin: new URL(page.url()).origin },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(500);
    const cuerpo = await r.text();
    expect(cuerpo).not.toMatch(/SQL|trigger|RAISE|audit_log|e2e: auditoría/i);
    expect(
      consultar<{ name: string; version: number }>('SELECT name, version FROM interfaces WHERE id = ?', id),
    ).toEqual([{ name: `Interfaz ${id}`, version: 0 }]);
    // Y el alta con la misma marca tampoco deja la interfaz a medias.
    const id2 = unico('atom2');
    await crearInterfaz(page, id2, { name: 'e2e-fallo-auditoria' });
    expect(consultar('SELECT id FROM interfaces WHERE id = ?', id2)).toHaveLength(0);
  });

  test('baja lógica con pantalla de confirmación (sin diálogos del navegador) y restauración; las dos auditadas', async ({
    page,
  }) => {
    await entrar(page, 'edita4');
    const id = unico('baja');
    await crearInterfaz(page, id);
    let dialogos = 0;
    page.on('dialog', async (d) => {
      dialogos++;
      await d.dismiss();
    });
    await page.getByRole('link', { name: 'Dar de baja' }).click();
    await expect(page.getByRole('heading', { name: '¿Dar de baja esta interfaz?' })).toBeVisible();
    const r = await axe(page);
    expect(r.violations).toEqual([]);
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Interfaz dada de baja' })).toBeVisible();
    await expect(page.locator('.tt-estados').getByText('De baja')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    await page.goto(`/trastienda/interfaces/${id}/editar`);
    await expect(page.getByText('Esta interfaz está de baja')).toBeVisible();
    await page.goto(`/trastienda/interfaces?baja=si&q=${id}`);
    await expect(page.getByRole('link', { name: `Interfaz ${id}` })).toBeVisible();
    await page.goto(`/trastienda/interfaces/${id}`);
    await page.getByRole('link', { name: 'Restaurar' }).click();
    await page.getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Interfaz restaurada.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar' })).toBeVisible();
    expect(
      consultar<{ accion: string }>(
        "SELECT accion FROM audit_log WHERE entidad = 'interfaz' AND entidad_id = ? ORDER BY id",
        id,
      ).map((x) => x.accion),
    ).toEqual(['interfaz.crear', 'interfaz.baja', 'interfaz.restaurar']);
    expect(consultar<{ deleted_at: string | null }>('SELECT deleted_at FROM interfaces WHERE id = ?', id)).toEqual([
      { deleted_at: null },
    ]);
    expect(dialogos).toBe(0);
  });

  test('una interfaz en uso no se da de baja: el mensaje lo explica', async ({ page }) => {
    await entrar(page, 'edita4');
    await page.goto('/trastienda/interfaces?demo=si&orden=usos&dir=desc');
    const ruta = await page.locator('tbody th a').first().getAttribute('href');
    await page.goto(`${ruta}/baja`);
    await expect(page.getByText('No se puede dar de baja: está en uso')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dar de baja' })).toHaveCount(0);
  });

  test('las opciones de filtro se refrescan al instante tras crear una interfaz con un tipo nuevo (caché invalidada)', async ({
    page,
  }) => {
    await entrar(page, 'edita5');
    await page.goto('/trastienda/interfaces'); // calienta la caché de 60 s
    const tipo = `tipo-${randomBytes(3).toString('hex')}`;
    await crearInterfaz(page, unico('cache'), { kind: tipo });
    await page.goto('/trastienda/interfaces');
    await expect(page.getByLabel('Tipo').locator(`option[value="${tipo}"]`)).toHaveCount(1);
  });
});

test.describe('cotas', () => {
  async function conInterfaz(page: Page) {
    const id = unico('ci');
    await crearInterfaz(page, id);
    await page.getByRole('link', { name: 'Añadir cota' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva cota' })).toBeVisible();
    return id;
  }
  type Campos = Partial<
    Record<
      'key' | 'status' | 'value' | 'value_min' | 'value_max' | 'sources' | 'confidence' | 'checked_on' | 'note',
      string
    >
  >;
  async function rellenar(page: Page, v: Campos) {
    for (const [k, valor] of Object.entries(v)) {
      const c = campo(page, k);
      if (k === 'status' || k === 'confidence') await c.selectOption(valor);
      else await c.fill(valor);
    }
  }

  test('sin fuente, URL no https, fecha futura, sin confianza o valor con unidad: rechazada; con todo, guardada y auditada', async ({
    page,
  }) => {
    await entrar(page, 'edita5');
    const id = await conInterfaz(page);
    const clave = `ancho-${randomBytes(2).toString('hex')}`;
    const envio = () => page.getByRole('button', { name: 'Crear cota' }).click();
    await rellenar(page, { key: clave, value: '21,2', confidence: 'high', checked_on: '2026-12-01' });
    await envio();
    await expect(page.locator('#resumen-errores')).toContainText('Ninguna cota sin fuente');
    await rellenar(page, { sources: 'http://ejemplo.test/norma' });
    await envio();
    await expect(page.locator('#resumen-errores')).toContainText('https://');
    await rellenar(page, { sources: 'https://ejemplo.test/norma' });
    await campo(page, 'checked_on').evaluate((el) => {
      (el as HTMLInputElement).max = '';
    });
    await rellenar(page, { checked_on: '2999-12-31' });
    await envio();
    await expect(page.locator('#resumen-errores')).toContainText('futura');
    await rellenar(page, { checked_on: '2026-12-01', confidence: '' });
    await envio();
    await expect(page.locator('#resumen-errores')).toContainText('confianza');
    await rellenar(page, { value: '21 mm', confidence: 'high' });
    await envio();
    await expect(campo(page, 'value')).toHaveAttribute('aria-invalid', 'true');
    expect(consultar('SELECT id FROM dimensions WHERE subject_id = ?', id)).toHaveLength(0);
    await rellenar(page, { value: '21,2' });
    await envio();
    await expect(page).toHaveURL(/\/trastienda\/cotas\/\d+\?aviso=cota-creada/);
    await expect(page.getByText('21,2 mm').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'https://ejemplo.test/norma' })).toBeVisible();
    const a = consultar<{ despues_json: string }>(
      "SELECT despues_json FROM audit_log WHERE entidad = 'cota' AND accion = 'cota.crear' AND entidad_id = ?",
      page.url().match(/cotas\/(\d+)/)?.[1] ?? '',
    );
    expect(JSON.parse(a[0]?.despues_json ?? '{}')).toMatchObject({
      key: clave,
      value: 21.2,
      status: 'verified',
      sources: ['https://ejemplo.test/norma'],
      confidence: 'high',
      checked_on: '2026-12-01',
    });
  });

  test('«sin dato»: crear sin valor exige motivo; marcar pendiente exige motivo, vacía valor y fuente, y se ve como «Sin dato»', async ({
    page,
  }) => {
    await entrar(page, 'edita5');
    await conInterfaz(page);
    await rellenar(page, { key: `peso-${randomBytes(2).toString('hex')}`, status: 'pending' });
    await page.getByRole('button', { name: 'Crear cota' }).click();
    await expect(page.locator('#resumen-errores')).toContainText('por qué no hay dato');
    await rellenar(page, { note: 'La norma no publica esta medida' });
    await page.getByRole('button', { name: 'Crear cota' }).click();
    await expect(page).toHaveURL(/aviso=cota-creada/);
    await expect(page.getByText('Sin dato').first()).toBeVisible();
    // Editarla para completarla y luego volver a dejarla sin dato.
    await page.getByRole('link', { name: 'Editar' }).click();
    await rellenar(page, {
      value: '5,23',
      sources: 'https://ejemplo.test/a\nhttps://ejemplo.test/b',
      confidence: 'medium',
      checked_on: '2026-12-10',
      note: '',
    });
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('5,23 mm').first()).toBeVisible();
    await page.getByRole('link', { name: 'Marcar sin dato' }).click();
    await page.getByRole('button', { name: 'Marcar sin dato' }).click();
    await expect(page.locator('#resumen-errores')).toContainText('El motivo es obligatorio');
    await page.locator('#campo-note').fill('Se retira: la fuente era dudosa');
    await page.getByRole('button', { name: 'Marcar sin dato' }).click();
    await expect(page).toHaveURL(/aviso=cota-pendiente/);
    await expect(page.getByText('Se retira: la fuente era dudosa').first()).toBeVisible();
    const id = page.url().match(/cotas\/(\d+)/)?.[1] ?? '';
    expect(consultar('SELECT value, sources, confidence, checked_on, status FROM dimensions WHERE id = ?', id)).toEqual(
      [{ value: null, sources: '[]', confidence: null, checked_on: null, status: 'pending' }],
    );
    const acciones = consultar<{ accion: string; antes_json: string | null }>(
      "SELECT accion, antes_json FROM audit_log WHERE entidad = 'cota' AND entidad_id = ? ORDER BY id",
      id,
    );
    expect(acciones.map((x) => x.accion)).toEqual(['cota.crear', 'cota.editar', 'cota.pendiente']);
    expect(JSON.parse(acciones[2]?.antes_json ?? '{}')).toMatchObject({
      value: 5.23,
      sources: ['https://ejemplo.test/a', 'https://ejemplo.test/b'],
    });
  });

  test('concurrencia en cotas: la segunda edición avisa', async ({ page, context }) => {
    await entrar(page, 'edita6');
    await conInterfaz(page);
    await rellenar(page, {
      key: `alto-${randomBytes(2).toString('hex')}`,
      value: '10',
      sources: 'https://ejemplo.test/x',
      confidence: 'low',
      checked_on: '2026-12-01',
    });
    await page.getByRole('button', { name: 'Crear cota' }).click();
    const ficha = page.url().split('?')[0] ?? '';
    const otra = await context.newPage();
    await page.goto(`${ficha}/editar`);
    await otra.goto(`${ficha}/editar`);
    await campo(page, 'value').fill('11');
    await campo(page, 'checked_on').fill('2026-12-02');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page).toHaveURL(/aviso=cota-guardada/);
    await campo(otra, 'value').fill('12');
    await campo(otra, 'checked_on').fill('2026-12-03');
    await otra.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(otra.getByRole('alert').filter({ hasText: 'Otra persona ha cambiado este registro' })).toBeVisible();
    expect(
      consultar<{ value: number }>('SELECT value FROM dimensions WHERE id = ?', ficha.split('/').pop() ?? ''),
    ).toEqual([{ value: 11 }]);
  });

  test('el sujeto solo puede ser una interfaz o plataforma vigente (nada se refleja de la URL)', async ({ page }) => {
    await entrar(page, 'edita6');
    await page.goto('/trastienda/cotas/nueva?sujeto=part:x');
    await expect(page.locator('input[name="subject"]')).toBeVisible();
    await page.goto('/trastienda/cotas/nueva?sujeto=interface:<script>alert(1)</script>');
    await expect(page.locator('input[name="subject"]')).toHaveValue('');
    await expect(page.locator('body')).not.toContainText('<script>alert(1)');
  });
});

test.describe('límite de ritmo, teclado y sin JavaScript', () => {
  test('más de 30 envíos por minuto de una cuenta: 429 con Retry-After, y no se escribe', async ({ page, baseURL }) => {
    await entrar(page, 'ritmo');
    await page.goto('/trastienda/interfaces/nueva');
    const csrf = await csrfDe(page);
    let estado = 0;
    let reintento: string | undefined;
    for (let i = 0; i < 34 && estado !== 429; i++) {
      const r = await page.request.post('/trastienda/interfaces/nueva', {
        form: { csrf, id: 'x' },
        headers: { origin: origenDe(baseURL) },
        maxRedirects: 0,
      });
      estado = r.status();
      reintento = r.headers()['retry-after'];
    }
    expect(estado).toBe(429);
    expect(Number(reintento)).toBeGreaterThan(0);
  });

  test('teclado: se puede crear una interfaz entera sin ratón y el foco es visible en cada campo', async ({ page }) => {
    await entrar(page, 'edita1');
    await page.goto('/trastienda/interfaces/nueva');
    const id = unico('teclado');
    await campo(page, 'id').focus();
    await page.keyboard.type(id);
    await page.keyboard.press('Tab');
    await page.keyboard.type('Interfaz por teclado');
    for (const nombre of [
      'id',
      'name',
      'kind',
      'description',
      'status',
      'source_url',
      'source_checked_on',
      'confidence',
      'notes',
    ]) {
      await campo(page, nombre).focus();
      const contorno = await campo(page, nombre).evaluate(
        (el) => getComputedStyle(el).outlineStyle + getComputedStyle(el).boxShadow,
      );
      expect(contorno, nombre).not.toBe('nonenone');
    }
    await campo(page, 'notes').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Crear interfaz' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${id}\\?aviso=interfaz-creada`));
    const r = await axe(page);
    expect(r.violations).toEqual([]);
  });

  test('sin JavaScript: crear, error de validación, editar, baja y restauración funcionan igual', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      javaScriptEnabled: false,
      extraHTTPHeaders: { 'cf-connecting-ip': '203.0.113.77', 'x-forwarded-for': '203.0.113.77' },
    });
    const page = await ctx.newPage();
    await page.goto('/trastienda/entrar');
    await page.getByLabel('Correo').fill(cuenta('edita6'));
    await page.getByLabel('Contraseña').fill(CLAVE);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/trastienda$/);
    const id = unico('nojs');
    await crearInterfaz(page, id);
    await expect(page).toHaveURL(/aviso=interfaz-creada/);
    await page.getByRole('link', { name: 'Editar' }).click();
    await campo(page, 'status').selectOption('verified');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.locator('#resumen-errores')).toBeVisible();
    await expect(page.locator('#resumen-errores a').first()).toHaveAttribute('href', /^#campo-/);
    await campo(page, 'status').selectOption('pending');
    await campo(page, 'name').fill('Editada sin JS');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Cambios guardados.' })).toBeVisible();
    await page.getByRole('link', { name: 'Dar de baja' }).click();
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'dada de baja' })).toBeVisible();
    await page.getByRole('link', { name: 'Restaurar' }).click();
    await page.getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'restaurada' })).toBeVisible();
    await ctx.close();
  });
});

test.describe('capturas de revisión (solo con E2E_CAPTURAS=1)', () => {
  test.skip(process.env['E2E_CAPTURAS'] !== '1', 'las capturas se hacen a propósito');
  test('formulario, error de validación y ficha con «Editar»', async ({ page }) => {
    test.skip(test.info().project.name !== 'escritorio-1440', 'solo escritorio');
    await entrar(page, 'edita6');
    await page.goto('/trastienda/interfaces?demo=si&q=picatinny');
    const ruta = await page.locator('tbody th a').first().getAttribute('href');
    await page.goto(`${ruta}`);
    await page.screenshot({ path: '../../docs/informes/capturas/t3a-ficha-editar.png', fullPage: true });
    await page.goto(`${ruta}/editar`);
    await page.screenshot({ path: '../../docs/informes/capturas/t3a-formulario-interfaz.png', fullPage: true });
    await campo(page, 'status').selectOption('verified');
    await campo(page, 'source_url').fill('http://ejemplo.test/x');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.screenshot({ path: '../../docs/informes/capturas/t3a-error-validacion.png', fullPage: true });
  });
});
