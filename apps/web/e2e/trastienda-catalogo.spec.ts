// E2E de la edición de PLATAFORMAS y PIEZAS en la Trastienda (T3b) contra el servidor Node (E2E_TARGET=node): acceso, CSRF, asignación
// masiva, alta/edición/baja/restauración, validación 422 ligada al campo, baja bloqueada con enlace al listado de relaciones,
// conflicto de versión, auditoría atómica (trigger de pruebas), reindexado de la búsqueda, caché de filtros, límite de ritmo,
// teclado, axe, consola limpia y sin JavaScript. Datos generados por ejecución (`e2e-cat-<aleatorio>`); los registros de ejemplo
// que deja la siembra de los e2e (`e2e-plat-01-<x>`, `e2e-pieza-<x>`) sirven para la baja bloqueada.
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const BASE = process.env['E2E_ADMIN_EMAIL'] ?? '';
const CLAVE = process.env['E2E_ADMIN_PASSWORD'] ?? '';
const X = createHash('sha256').update(BASE).digest('hex').slice(0, 8);
type Uso = 'cata1' | 'cata2' | 'cata3' | 'cata4' | 'cata5' | 'cata6' | 'cata-ritmo';
const cuenta = (uso: Uso) => `${uso}-${test.info().project.name}.${BASE}`;
const DATOS = path.resolve(process.env['DATA_DIR'] ?? '../../.datos/web');
const unico = (p: string) => `e2e-cat-${p}-${randomBytes(4).toString('hex')}`;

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
function consultar<T>(base: 'core' | 'busqueda', sql: string, ...valores: (string | number)[]): T[] {
  const bd = new DatabaseSync(path.join(DATOS, `${base}.sqlite`), { readOnly: true });
  try {
    return bd.prepare(sql).all(...valores) as T[];
  } finally {
    bd.close();
  }
}
const core = <T>(sql: string, ...v: (string | number)[]) => consultar<T>('core', sql, ...v);
const campo = (page: Page, nombre: string) => page.locator(`#campo-${nombre}`);
const erroresDeConsola = (page: Page) => {
  const errores: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  return errores;
};
const csrfDe = (page: Page) => page.locator('input[name="csrf"]').first().inputValue();
const origenDe = (baseURL: string | undefined) => new URL(baseURL ?? 'http://127.0.0.1').origin;
const FAMILIA = `e2e-fam-${X}`;
const MARCA = `e2e-marca-a-${X}`;
const PLATAFORMA_USADA = `e2e-plat-01-${X}`;
const PIEZA_USADA = `e2e-pieza-${X}`;

async function crearPlataforma(page: Page, id: string, extra: Record<string, string> = {}) {
  await page.goto('/trastienda/plataformas/nueva');
  await campo(page, 'id').fill(id);
  await campo(page, 'name').fill(extra['name'] ?? `Plataforma ${id}`);
  await campo(page, 'family_id').selectOption(extra['family_id'] ?? FAMILIA);
  for (const [k, v] of Object.entries(extra)) {
    if (['name', 'family_id'].includes(k)) continue;
    if (['status', 'confidence', 'magazine_well_interface_id'].includes(k)) await campo(page, k).selectOption(v);
    else await campo(page, k).fill(v);
  }
  await page.getByRole('button', { name: 'Crear plataforma' }).click();
}
async function crearPieza(page: Page, id: string, extra: Record<string, string> = {}) {
  await page.goto('/trastienda/piezas/nueva');
  await campo(page, 'id').fill(id);
  await campo(page, 'name').fill(extra['name'] ?? `Pieza ${id}`);
  for (const [k, v] of Object.entries(extra)) {
    if (k === 'name') continue;
    if (['kind', 'brand_id', 'part_family_id'].includes(k)) await campo(page, k).selectOption(v);
    else await campo(page, k).fill(v);
  }
  await page.getByRole('button', { name: 'Crear pieza' }).click();
}

test.describe('acceso, CSRF y asignación masiva', () => {
  test('sin sesión: las rutas nuevas redirigen (GET) o dan 404 (POST), exista o no el registro', async ({
    request,
    baseURL,
  }) => {
    for (const ruta of [
      '/trastienda/plataformas/nueva',
      '/trastienda/piezas/nueva',
      '/trastienda/plataformas/no-existe/editar',
      `/trastienda/plataformas/${PLATAFORMA_USADA}/baja`,
      `/trastienda/piezas/${PIEZA_USADA}/restaurar`,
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

  test('POST sin token, con token erróneo, sin origen o de otro origen: 403 y nada escrito', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'cata1');
    for (const [entidad, tabla, id] of [
      ['plataformas', 'platforms', unico('csrf-pl')],
      ['piezas', 'parts', unico('csrf-pz')],
    ] as const) {
      await page.goto(`/trastienda/${entidad}/nueva`);
      const csrf = await csrfDe(page);
      const datos = { id, name: 'Intento', family_id: FAMILIA, kind: 'part', status: 'pending' };
      const casos: [string, Record<string, string>, Record<string, string>][] = [
        ['sin token', datos, { origin: origenDe(baseURL) }],
        ['token erróneo', { ...datos, csrf: `${csrf.slice(0, -2)}00` }, { origin: origenDe(baseURL) }],
        ['sin origen', { ...datos, csrf }, {}],
        ['otro origen', { ...datos, csrf }, { origin: 'https://evil.example' }],
      ];
      for (const [nombre, form, headers] of casos) {
        const r = await page.request.post(`/trastienda/${entidad}/nueva`, { form, headers, maxRedirects: 0 });
        expect(r.status(), `${entidad} ${nombre}`).toBe(403);
      }
      expect(core(`SELECT id FROM ${tabla} WHERE id = ?`, id)).toHaveLength(0);
    }
  });

  test('asignación masiva: is_demo, deleted_at, id, level, generator_family… rechazan todo el envío', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'cata1');
    const pl = unico('masa-pl');
    const pz = unico('masa-pz');
    await crearPlataforma(page, pl);
    await expect(page).toHaveURL(new RegExp(`/trastienda/plataformas/${pl}\\?aviso=plataforma-creada`));
    await crearPieza(page, pz);
    await expect(page).toHaveURL(new RegExp(`/trastienda/piezas/${pz}\\?aviso=pieza-creada`));
    await page.goto(`/trastienda/plataformas/${pl}/editar`);
    const csrf = await csrfDe(page);
    const extras = [
      { is_demo: '1' },
      { deleted_at: '2026-01-01T00:00:00Z' },
      { id: 'otro' },
      { level: 'T3' },
      { generator_family: 'x' },
      { ['__proto__']: 'x' },
    ];
    for (const extra of extras) {
      const r = await page.request.post(`/trastienda/plataformas/${pl}/editar`, {
        form: { csrf, version: '0', name: 'Hackeada', family_id: FAMILIA, status: 'pending', ...extra },
        headers: { origin: origenDe(baseURL) },
        maxRedirects: 0,
      });
      expect(r.status(), JSON.stringify(extra)).toBe(400);
      const q = await page.request.post(`/trastienda/piezas/${pz}/editar`, {
        form: { csrf, version: '0', name: 'Hackeada', kind: 'part', ...extra },
        headers: { origin: origenDe(baseURL) },
        maxRedirects: 0,
      });
      expect(q.status(), `pieza ${JSON.stringify(extra)}`).toBe(400);
    }
    expect(core('SELECT name, is_demo, version FROM platforms WHERE id = ?', pl)).toEqual([
      { name: `Plataforma ${pl}`, is_demo: 0, version: 0 },
    ]);
    expect(core('SELECT name, is_demo, level FROM parts WHERE id = ?', pz)).toEqual([
      { name: `Pieza ${pz}`, is_demo: 0, level: 'T0' },
    ]);
  });
});

test.describe('plataformas: alta, edición, validación y auditoría', () => {
  test('alta desde la lista: PRG a la ficha con aviso, auditada e indexada; «Editar» visible; consola limpia', async ({
    page,
  }) => {
    const errores = erroresDeConsola(page);
    await entrar(page, 'cata2');
    const id = unico('alta');
    await page.goto('/trastienda/plataformas');
    await page.getByRole('link', { name: 'Nueva plataforma' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva plataforma' })).toBeVisible();
    await crearPlataforma(page, id, {
      name: `Colt de prueba ${id}`,
      mechanisms: 'AEG\nGBBR\naeg',
      variants: 'Carabina\nCQB',
      notes: 'Notas con <b>etiquetas</b> escapadas',
    });
    await expect(page).toHaveURL(new RegExp(`/trastienda/plataformas/${id}\\?aviso=plataforma-creada`));
    await expect(page.getByRole('status').filter({ hasText: 'Plataforma creada.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar' })).toBeVisible();
    await expect(page.getByText('<b>etiquetas</b>')).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Creó la plataforma' })).toBeVisible();
    await expect(page.locator('code', { hasText: 'plataforma.crear' })).toHaveCount(0);
    expect(core('SELECT mechanisms, variants, is_demo, version FROM platforms WHERE id = ?', id)).toEqual([
      { mechanisms: '["AEG","GBBR"]', variants: '["Carabina","CQB"]', is_demo: 0, version: 0 },
    ]);
    const a = core<{ antes_json: string | null; despues_json: string; ip_hash: string | null }>(
      "SELECT antes_json, despues_json, ip_hash FROM audit_log WHERE entidad = 'plataforma' AND entidad_id = ?",
      id,
    );
    expect(a).toHaveLength(1);
    expect(a[0]?.antes_json).toBeNull();
    expect(JSON.parse(a[0]?.despues_json ?? '{}')).toMatchObject({ family_id: FAMILIA, version: 0 });
    expect(a[0]?.ip_hash).toMatch(/^[0-9a-f]{32}$/);
    expect(core<{ n: number }>('SELECT COUNT(*) AS n FROM reindex_pending WHERE entity_id = ?', id)[0]?.n).toBe(0);
    expect(
      consultar<{ name: string }>(
        'busqueda',
        "SELECT name FROM search_catalog WHERE kind = 'platform' AND entity_id = ?",
        id,
      ),
    ).toEqual([{ name: `Colt de prueba ${id}` }]);
    expect(errores).toEqual([]);
  });

  test('identificador repetido: error en su campo; sin duplicar', async ({ page }) => {
    await entrar(page, 'cata2');
    const id = unico('dup');
    await crearPlataforma(page, id);
    await expect(page).toHaveURL(/aviso=plataforma-creada/);
    await crearPlataforma(page, id);
    await expect(campo(page, 'id')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#resumen-errores')).toContainText('Ya existe');
    expect(core('SELECT id FROM platforms WHERE id = ?', id)).toHaveLength(1);
  });

  test('validación: 422 con resumen enlazado y cada error en su campo; axe limpio', async ({ page }) => {
    await entrar(page, 'cata2');
    await page.goto('/trastienda/plataformas/nueva');
    await campo(page, 'name').fill('Verificada sin fuente');
    await campo(page, 'status').selectOption('verified');
    await campo(page, 'mechanisms').fill(Array.from({ length: 9 }, (_, i) => `m${i}`).join('\n'));
    const [respuesta] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/plataformas/nueva')),
      page.getByRole('button', { name: 'Crear plataforma' }).click(),
    ]);
    expect(respuesta.status()).toBe(422);
    await expect(page.locator('#resumen-errores')).toBeVisible();
    for (const c of ['family_id', 'mechanisms']) {
      await expect(campo(page, c), c).toHaveAttribute('aria-invalid', 'true');
      await expect(campo(page, c), c).toHaveAttribute('aria-describedby', /.+/);
      await expect(page.locator(`#resumen-errores a[href="#campo-${c}"]`), c).toHaveCount(1);
    }
    expect((await axe(page)).violations).toEqual([]);
  });

  test('referencias: familia inexistente o pozo dado de baja dan 422 y no escriben', async ({ page, baseURL }) => {
    await entrar(page, 'cata3');
    const iface = unico('pozo');
    await page.goto('/trastienda/interfaces/nueva');
    await campo(page, 'id').fill(iface);
    await campo(page, 'name').fill(`Pozo ${iface}`);
    await campo(page, 'kind').fill('raíl');
    await page.getByRole('button', { name: 'Crear interfaz' }).click();
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Interfaz dada de baja' })).toBeVisible();
    await page.goto('/trastienda/plataformas/nueva');
    await expect(campo(page, 'magazine_well_interface_id').locator(`option[value="${iface}"]`)).toHaveCount(0);
    const csrf = await csrfDe(page);
    const id = unico('ref');
    const base = { csrf, id, name: 'Con pozo', family_id: FAMILIA, status: 'pending' };
    const baja = await page.request.post('/trastienda/plataformas/nueva', {
      form: { ...base, magazine_well_interface_id: iface },
      headers: { origin: origenDe(baseURL) },
      maxRedirects: 0,
    });
    expect(baja.status()).toBe(422);
    const fam = await page.request.post('/trastienda/plataformas/nueva', {
      form: { ...base, family_id: 'no-existe' },
      headers: { origin: origenDe(baseURL) },
      maxRedirects: 0,
    });
    expect(fam.status()).toBe(422);
    expect(core('SELECT id FROM platforms WHERE id = ?', id)).toHaveLength(0);
  });

  test('editar: el aviso cuenta el antes y el después con nombres, no identificadores; sin cambios no audita', async ({
    page,
  }) => {
    await entrar(page, 'cata3');
    const id = unico('edit');
    await crearPlataforma(page, id);
    await page.getByRole('link', { name: 'Editar' }).click();
    await campo(page, 'name').fill('Nombre nuevo');
    await campo(page, 'mechanisms').fill('AEG');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const aviso = page.getByRole('status').filter({ hasText: 'Plataforma guardada.' });
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText('Nombre');
    await expect(page.getByRole('heading', { level: 1, name: 'Nombre nuevo' })).toBeVisible();
    await page.getByRole('link', { name: 'Editar' }).click();
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page).toHaveURL(/aviso=plataforma-sin-cambios/);
    expect(
      core<{ accion: string }>(
        "SELECT accion FROM audit_log WHERE entidad = 'plataforma' AND entidad_id = ? ORDER BY id",
        id,
      ).map((x) => x.accion),
    ).toEqual(['plataforma.crear', 'plataforma.editar']);
    expect(
      consultar<{ name: string }>(
        'busqueda',
        "SELECT name FROM search_catalog WHERE kind = 'platform' AND entity_id = ?",
        id,
      ),
    ).toEqual([{ name: 'Nombre nuevo' }]);
  });

  test('conflicto: la versión vieja no pisa (409); cambios en otros campos se fusionan', async ({
    page,
    context,
    baseURL,
  }) => {
    await entrar(page, 'cata4');
    const id = unico('conc');
    await crearPlataforma(page, id);
    const otra = await context.newPage();
    await page.goto(`/trastienda/plataformas/${id}/editar`);
    await otra.goto(`/trastienda/plataformas/${id}/editar`);
    await campo(page, 'notes').fill('Nota de la primera');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Plataforma guardada.' })).toBeVisible();
    await campo(otra, 'name').fill('Nombre de la segunda');
    await otra.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(otra.getByRole('alert').filter({ hasText: 'La otra persona cambió también' })).toContainText('Notas');
    await expect(campo(otra, 'notes')).toHaveValue('Nota de la primera');
    await expect(campo(otra, 'name')).toHaveValue('Nombre de la segunda');
    const r = await page.request.post(`/trastienda/plataformas/${id}/editar`, {
      form: { csrf: await csrfDe(page), version: '0', name: 'Pisada', family_id: FAMILIA, status: 'pending' },
      headers: { origin: origenDe(baseURL) },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(409);
    expect(core('SELECT name, version FROM platforms WHERE id = ?', id)).toEqual([
      { name: `Plataforma ${id}`, version: 1 },
    ]);
  });

  test('auditoría atómica: si falla la auditoría, ni el alta ni la edición dejan nada', async ({ page }) => {
    await entrar(page, 'cata4');
    const id = unico('atom');
    await crearPlataforma(page, id);
    await page.getByRole('link', { name: 'Editar' }).click();
    const r = await page.request.post(page.url(), {
      form: {
        csrf: await csrfDe(page),
        version: '0',
        name: 'e2e-fallo-auditoria',
        family_id: FAMILIA,
        status: 'pending',
      },
      headers: { origin: new URL(page.url()).origin },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(500);
    expect(await r.text()).not.toMatch(/SQL|trigger|RAISE|audit_log|e2e: auditoría/i);
    expect(core('SELECT name, version FROM platforms WHERE id = ?', id)).toEqual([
      { name: `Plataforma ${id}`, version: 0 },
    ]);
    const id2 = unico('atom2');
    await crearPlataforma(page, id2, { name: 'e2e-fallo-auditoria' });
    expect(core('SELECT id FROM platforms WHERE id = ?', id2)).toHaveLength(0);
  });

  test('las opciones de filtro de otras listas incluyen la plataforma recién creada (caché invalidada)', async ({
    page,
  }) => {
    await entrar(page, 'cata5');
    await page.goto('/trastienda/replicas');
    const id = unico('cache');
    await crearPlataforma(page, id);
    await page.goto('/trastienda/replicas');
    await expect(page.getByLabel('Plataforma').locator(`option[value="${id}"]`)).toHaveCount(1);
  });
});

test.describe('plataformas: baja, bloqueo y restauración', () => {
  test('baja con «Deshacer» (sin diálogos), restauración, oculta en lo público y en la búsqueda; todo auditado', async ({
    page,
  }) => {
    await entrar(page, 'cata5');
    const id = unico('baja');
    await crearPlataforma(page, id);
    let dialogos = 0;
    page.on('dialog', async (d) => {
      dialogos++;
      await d.dismiss();
    });
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    const aviso = page.getByRole('status').filter({ hasText: 'Plataforma dada de baja' });
    await expect(aviso).toBeVisible();
    await expect(page.locator('.tt-estados').getByText('Dada de baja')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    expect(
      consultar('busqueda', "SELECT name FROM search_catalog WHERE kind = 'platform' AND entity_id = ?", id),
    ).toHaveLength(0);
    expect((await axe(page)).violations).toEqual([]);
    await aviso.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Plataforma restaurada.' })).toBeVisible();
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await page.goto(`/trastienda/plataformas/${id}/editar`);
    await expect(page.getByText('Esta plataforma está dada de baja')).toBeVisible();
    await page.goto(`/trastienda/plataformas/${id}/restaurar`);
    await expect(page).toHaveURL(new RegExp(`/trastienda/plataformas/${id}$`));
    await page.goto(`/trastienda/plataformas?baja=si&q=${id}`);
    await expect(page.getByRole('link', { name: `Plataforma ${id}` })).toBeVisible();
    await page.goto(`/trastienda/plataformas?baja=no&q=${id}`);
    await expect(page.getByRole('link', { name: `Plataforma ${id}` })).toHaveCount(0);
    await page.goto(`/trastienda/plataformas/${id}`);
    await page.getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Plataforma restaurada.' })).toBeVisible();
    expect(
      core<{ accion: string }>(
        "SELECT accion FROM audit_log WHERE entidad = 'plataforma' AND entidad_id = ? ORDER BY id",
        id,
      ).map((x) => x.accion),
    ).toEqual([
      'plataforma.crear',
      'plataforma.baja',
      'plataforma.restaurar',
      'plataforma.baja',
      'plataforma.restaurar',
    ]);
    expect(dialogos).toBe(0);
  });

  test('con relaciones y réplicas no se da de baja: motivo, enlaces al listado filtrado y 422 si se fuerza', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'cata5');
    await page.goto(`/trastienda/plataformas/${PLATAFORMA_USADA}`);
    await expect(page.getByRole('button', { name: 'Dar de baja' })).toBeDisabled();
    const motivo = page.locator('#motivo-baja');
    await expect(motivo).toContainText('No se puede dar de baja esta plataforma');
    await expect(motivo.getByRole('link', { name: 'Ver sus réplicas' })).toHaveAttribute(
      'href',
      `/trastienda/replicas?plataforma=${PLATAFORMA_USADA}`,
    );
    await motivo.getByRole('link', { name: 'Ver sus relaciones' }).click();
    await expect(page).toHaveURL(new RegExp(`/trastienda/relaciones\\?plataforma=${PLATAFORMA_USADA}`));
    await expect(page.getByText(/Relaciones de la plataforma/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Volver a su ficha' })).toBeVisible();
    await page.goto(`/trastienda/plataformas/${PLATAFORMA_USADA}`);
    const version =
      core<{ version: number }>('SELECT version FROM platforms WHERE id = ?', PLATAFORMA_USADA)[0]?.version ?? 0;
    const r = await page.request.post(`/trastienda/plataformas/${PLATAFORMA_USADA}/baja`, {
      form: { csrf: await csrfDe(page), version: String(version) },
      headers: { origin: origenDe(baseURL) },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(422);
    const cuerpo = await r.text();
    expect(cuerpo).toContain('No se puede dar de baja');
    expect(cuerpo).toContain(`/trastienda/relaciones?plataforma=${PLATAFORMA_USADA}`);
    expect(core('SELECT deleted_at FROM platforms WHERE id = ?', PLATAFORMA_USADA)).toEqual([{ deleted_at: null }]);
  });
});

test.describe('piezas: alta, edición, baja y bloqueo', () => {
  test('alta, edición con marca, baja con «Deshacer» y restauración; búsqueda al día; consola limpia', async ({
    page,
  }) => {
    const errores = erroresDeConsola(page);
    await entrar(page, 'cata6');
    const id = unico('pz');
    await page.goto('/trastienda/piezas');
    await page.getByRole('link', { name: 'Nueva pieza' }).click();
    await crearPieza(page, id, { name: `Mira ${id}`, kind: 'accessory', notes: 'Pieza de prueba' });
    await expect(page).toHaveURL(new RegExp(`/trastienda/piezas/${id}\\?aviso=pieza-creada`));
    expect(core('SELECT level, is_demo, kind FROM parts WHERE id = ?', id)).toEqual([
      { level: 'T0', is_demo: 0, kind: 'accessory' },
    ]);
    await page.getByRole('link', { name: 'Editar' }).click();
    await expect(campo(page, 'level')).toHaveCount(0);
    await campo(page, 'display_name').fill('Mira visible');
    await campo(page, 'brand_id').selectOption(MARCA);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const aviso = page.getByRole('status').filter({ hasText: 'Pieza guardada.' });
    await expect(aviso).toBeVisible();
    await expect(aviso).not.toContainText('e2e-marca-a-');
    expect(
      consultar<{ name: string }>(
        'busqueda',
        "SELECT name FROM search_catalog WHERE kind = 'part' AND entity_id = ?",
        id,
      ),
    ).toEqual([{ name: 'Mira visible' }]);
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    const baja = page.getByRole('status').filter({ hasText: 'Pieza dada de baja' });
    await expect(baja).toBeVisible();
    expect(
      consultar('busqueda', "SELECT name FROM search_catalog WHERE kind = 'part' AND entity_id = ?", id),
    ).toHaveLength(0);
    await baja.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Pieza restaurada.' })).toBeVisible();
    expect((await axe(page)).violations).toEqual([]);
    expect(errores).toEqual([]);
  });

  test('con relaciones no se da de baja: motivo, enlace a sus relaciones y 422 si se fuerza', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'cata6');
    await page.goto(`/trastienda/piezas/${PIEZA_USADA}`);
    await expect(page.getByRole('button', { name: 'Dar de baja' })).toBeDisabled();
    await expect(page.locator('#motivo-baja')).toContainText('No se puede dar de baja esta pieza');
    await page.locator('#motivo-baja').getByRole('link', { name: 'Ver sus relaciones' }).click();
    await expect(page).toHaveURL(new RegExp(`/trastienda/relaciones\\?pieza=${PIEZA_USADA}`));
    await expect(page.getByText(/Relaciones de la pieza/)).toBeVisible();
    const version = core<{ version: number }>('SELECT version FROM parts WHERE id = ?', PIEZA_USADA)[0]?.version ?? 0;
    const r = await page.request.post(`/trastienda/piezas/${PIEZA_USADA}/baja`, {
      form: { csrf: await csrfDe(page), version: String(version) },
      headers: { origin: origenDe(baseURL) },
      maxRedirects: 0,
    });
    expect(r.status()).toBe(422);
    expect(core('SELECT deleted_at FROM parts WHERE id = ?', PIEZA_USADA)).toEqual([{ deleted_at: null }]);
  });

  test('validación de pieza: sin nombre, tipo no válido o marca inexistente → 422 ligado al campo', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'cata6');
    await page.goto('/trastienda/piezas/nueva');
    const csrf = await csrfDe(page);
    const post = (form: Record<string, string>) =>
      page.request.post('/trastienda/piezas/nueva', {
        form: { csrf, id: unico('v'), ...form },
        headers: { origin: origenDe(baseURL) },
        maxRedirects: 0,
      });
    for (const [form, campoErr] of [
      [{ name: '', kind: 'part' }, 'name'],
      [{ name: 'x', kind: 'otra' }, 'kind'],
      [{ name: 'x', kind: 'part', brand_id: 'no-existe' }, 'brand_id'],
    ] as const) {
      const r = await post(form);
      expect(r.status(), JSON.stringify(form)).toBe(422);
      expect(await r.text()).toContain(`campo-${campoErr}`);
    }
  });
});

test.describe('inicio, límite de ritmo, teclado y sin JavaScript', () => {
  test('el inicio ofrece «Crear una plataforma» y «Crear una pieza»', async ({ page }) => {
    await entrar(page, 'cata1');
    await expect(page.getByRole('link', { name: /Crear una plataforma/ })).toHaveAttribute(
      'href',
      '/trastienda/plataformas/nueva',
    );
    await expect(page.getByRole('link', { name: /Crear una pieza/ })).toHaveAttribute(
      'href',
      '/trastienda/piezas/nueva',
    );
  });

  test('más de 30 envíos por minuto de una cuenta: 429 con Retry-After', async ({ page, baseURL }) => {
    await entrar(page, 'cata-ritmo');
    await page.goto('/trastienda/plataformas/nueva');
    const csrf = await csrfDe(page);
    let estado = 0;
    let reintento: string | undefined;
    for (let i = 0; i < 34 && estado !== 429; i++) {
      const r = await page.request.post('/trastienda/plataformas/nueva', {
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

  test('el límite de escritura también frena las ediciones (antes de leer el registro): 429 con Retry-After', async ({
    page,
    baseURL,
  }) => {
    await entrar(page, 'cata3');
    const id = unico('ritmo-ed');
    await crearPlataforma(page, id);
    await page.goto(`/trastienda/plataformas/${id}/editar`);
    const csrf = await csrfDe(page);
    let estado = 0;
    for (let i = 0; i < 40 && estado !== 429; i++) {
      const r = await page.request.post(`/trastienda/plataformas/${id}/editar`, {
        form: { csrf, version: '0', name: `Cambio ${i}`, family_id: FAMILIA, status: 'pending' },
        headers: { origin: origenDe(baseURL) },
        maxRedirects: 0,
      });
      estado = r.status();
    }
    expect(estado).toBe(429);
  });

  test('teclado: se crea una plataforma sin ratón y cada campo tiene foco visible', async ({ page }) => {
    await entrar(page, 'cata1');
    await page.goto('/trastienda/plataformas/nueva');
    const id = unico('teclado');
    await campo(page, 'name').focus();
    await page.keyboard.type(`Plataforma por teclado ${id}`);
    for (const nombre of [
      'name',
      'id',
      'family_id',
      'mechanisms',
      'variants',
      'magazine_well_interface_id',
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
    await campo(page, 'id').fill(id);
    await campo(page, 'family_id').selectOption(FAMILIA);
    await campo(page, 'notes').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Crear plataforma' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${id}\\?aviso=plataforma-creada`));
    expect((await axe(page)).violations).toEqual([]);
  });

  test('sin JavaScript: crear, error, editar, baja y restauración funcionan igual (plataformas y piezas)', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      javaScriptEnabled: false,
      extraHTTPHeaders: { 'cf-connecting-ip': '203.0.113.78', 'x-forwarded-for': '203.0.113.78' },
    });
    const page = await ctx.newPage();
    await page.goto('/trastienda/entrar');
    await page.getByLabel('Correo').fill(cuenta('cata2'));
    await page.getByLabel('Contraseña').fill(CLAVE);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/trastienda$/);
    const id = unico('nojs');
    await crearPlataforma(page, id);
    await expect(page).toHaveURL(/aviso=plataforma-creada/);
    await page.getByRole('link', { name: 'Editar' }).click();
    await campo(page, 'status').selectOption('verified');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.locator('#resumen-errores')).toBeVisible();
    await expect(page.locator('#resumen-errores a').first()).toHaveAttribute('href', /^#campo-/);
    await campo(page, 'status').selectOption('pending');
    await campo(page, 'name').fill('Editada sin JS');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Plataforma guardada.' })).toBeVisible();
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'restaurada' })).toBeVisible();
    const pz = unico('nojs-pz');
    await crearPieza(page, pz);
    await expect(page).toHaveURL(/aviso=pieza-creada/);
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'restaurada' })).toBeVisible();
    await ctx.close();
  });
});
