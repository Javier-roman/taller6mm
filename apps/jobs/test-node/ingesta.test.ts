import { randomBytes } from 'node:crypto';
import { colaEnBaseDeDatos, relojManual } from '@taller6mm/platform';
import { LimitadorRitmoSqlite } from '@taller6mm/platform/node';
import { describe, expect, test } from 'vitest';
import { cabecerasFirmadas, firmar, huellaCuerpo, verificarFirma } from '../src/nucleo/firma.ts';
import {
  crearApiIngesta,
  limpiarIngesta,
  MAX_CUERPO_BYTES,
  MensajeIngestaSchema,
  RUTA_INGESTA,
} from '../src/nucleo/ingesta.ts';
import { baseDePrueba } from './ayudas.ts';

// Secretos generados en el momento: ninguna clave, ni de prueba, vive en el repo.
const secreto = () => randomBytes(32).toString('hex');
const nuevoNonce = () => randomBytes(12).toString('hex');
const codif = new TextEncoder();
const lote = (fuente = 'tienda-demo') => ({ fuente, elementos: [{ sku: 'a', precio: 1999 }] });
const bytes = (o: unknown): Uint8Array<ArrayBuffer> => new Uint8Array(codif.encode(JSON.stringify(o)));

async function montar(opts: { secretos?: string[]; limite?: number } = {}) {
  const db = await baseDePrueba();
  const reloj = relojManual(Date.UTC(2026, 2, 1, 12));
  const cola = colaEnBaseDeDatos(db, MensajeIngestaSchema, { nombre: 'ingesta', maxIntentos: 3 }, reloj);
  const s = opts.secretos ?? [secreto()];
  const app = crearApiIngesta({
    secretos: s,
    cola,
    db,
    reloj,
    limitador: new LimitadorRitmoSqlite(db, 'ingesta', { limite: opts.limite ?? 1000, duracionMs: 60_000 }),
  });
  const enviar = async (
    cuerpo: Uint8Array<ArrayBuffer>,
    o: {
      secreto?: string;
      nonce?: string;
      clave?: string;
      marca?: number;
      ip?: string;
      cabeceras?: Record<string, string>;
    } = {},
  ) => {
    const h = await cabecerasFirmadas(o.secreto ?? s[0] ?? '', {
      metodo: 'POST',
      ruta: RUTA_INGESTA,
      cuerpo,
      nonce: o.nonce ?? nuevoNonce(),
      clave: o.clave ?? `lote-${nuevoNonce()}`,
      marca: o.marca ?? Math.floor(reloj.ahora() / 1000),
    });
    return app.fetch(
      new Request(`http://x${RUTA_INGESTA}`, { method: 'POST', headers: { ...h, ...o.cabeceras }, body: cuerpo }),
      { ip: o.ip ?? '10.0.0.1' },
    );
  };
  return { db, reloj, cola, app, enviar, secretos: s };
}

describe('firma HMAC', () => {
  test('ida y vuelta; cualquier cambio en lo firmado invalida', async () => {
    const k = secreto();
    const d = {
      metodo: 'POST',
      ruta: RUTA_INGESTA,
      marca: 1_800_000_000,
      nonce: 'n'.repeat(16),
      clave: 'clave-12345',
      huella: await huellaCuerpo(bytes(lote())),
    };
    const f = await firmar(k, d);
    expect(await verificarFirma(k, d, f)).toBe(true);
    expect(await verificarFirma(secreto(), d, f)).toBe(false);
    for (const cambio of [
      { metodo: 'GET' },
      { ruta: '/otra' },
      { marca: d.marca + 1 },
      { nonce: 'm'.repeat(16) },
      { clave: 'clave-99999' },
      { huella: 'ab' },
    ]) {
      expect(await verificarFirma(k, { ...d, ...cambio }, f)).toBe(false);
    }
  });
  test('un formato raro da false, nunca lanza', async () => {
    const d = { metodo: 'POST', ruta: '/', marca: 1, nonce: 'n'.repeat(16), clave: 'clave-12345', huella: 'x' };
    for (const f of ['', 'v1=', 'v1=zz', 'v2=00', `v1=${'0'.repeat(63)}`, `v1=${'0'.repeat(64)}`, 'sha256=00']) {
      expect(await verificarFirma(secreto(), d, f)).toBe(false);
    }
  });
});

describe('POST /internal/ingest', () => {
  test('lote válido: 202 y queda en la cola con su clave', async () => {
    const t = await montar();
    const r = await t.enviar(bytes(lote()), { clave: 'lote-0001-abc' });
    expect(r.status).toBe(202);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toEqual({ status: 'accepted', elementos: 1 });
    const [m] = await t.cola.recibir(5);
    expect(m?.cuerpo.clave).toBe('lote-0001-abc');
    expect(m?.cuerpo.lote.fuente).toBe('tienda-demo');
  });

  test('sin firma, con firma de otra clave o con el cuerpo cambiado: 401 idéntico y nada encolado', async () => {
    const t = await montar();
    const sinFirma = await t.app.fetch(
      new Request(`http://x${RUTA_INGESTA}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: bytes(lote()),
      }),
    );
    const otraClave = await t.enviar(bytes(lote()), { secreto: secreto() });
    // Firma válida pero para otro cuerpo: se firma uno y se manda otro.
    const h = await cabecerasFirmadas(t.secretos[0] ?? '', {
      metodo: 'POST',
      ruta: RUTA_INGESTA,
      cuerpo: bytes(lote('a')),
      nonce: nuevoNonce(),
      clave: 'lote-xxxx-1',
      marca: Math.floor(t.reloj.ahora() / 1000),
    });
    const cuerpoCambiado = await t.app.fetch(
      new Request(`http://x${RUTA_INGESTA}`, { method: 'POST', headers: h, body: bytes(lote('b')) }),
    );
    for (const r of [sinFirma, otraClave, cuerpoCambiado]) {
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: 'unauthorized' });
    }
    expect(await t.cola.recibir(5)).toHaveLength(0);
  });

  test('una firma de otra ruta no sirve aquí (se firma la ruta y el método)', async () => {
    const t = await montar();
    const cuerpo = bytes(lote());
    const h = await cabecerasFirmadas(t.secretos[0] ?? '', {
      metodo: 'POST',
      ruta: '/internal/reindex',
      cuerpo,
      nonce: nuevoNonce(),
      clave: 'lote-ruta-1',
      marca: Math.floor(t.reloj.ahora() / 1000),
    });
    const r = await t.app.fetch(new Request(`http://x${RUTA_INGESTA}`, { method: 'POST', headers: h, body: cuerpo }));
    expect(r.status).toBe(401);
  });

  test('ventana de tiempo: ±5 min pasa, más allá no', async () => {
    const t = await montar();
    const ahora = Math.floor(t.reloj.ahora() / 1000);
    expect((await t.enviar(bytes(lote()), { marca: ahora - 299 })).status).toBe(202);
    expect((await t.enviar(bytes(lote()), { marca: ahora + 299 })).status).toBe(202);
    expect((await t.enviar(bytes(lote()), { marca: ahora - 301 })).status).toBe(401);
    expect((await t.enviar(bytes(lote()), { marca: ahora + 301 })).status).toBe(401);
  });

  test('reenvío: el mismo nonce no vale dos veces, aunque la firma sea correcta', async () => {
    const t = await montar();
    const cuerpo = bytes(lote());
    const nonce = nuevoNonce();
    const marca = Math.floor(t.reloj.ahora() / 1000);
    expect((await t.enviar(cuerpo, { nonce, marca, clave: 'lote-reenvio-1' })).status).toBe(202);
    expect((await t.enviar(cuerpo, { nonce, marca, clave: 'lote-reenvio-1' })).status).toBe(401);
    expect(await t.cola.recibir(5)).toHaveLength(1);
  });

  test('idempotencia: misma clave y cuerpo = 200 duplicado sin reencolar; otro cuerpo = 409', async () => {
    const t = await montar();
    const clave = 'lote-idem-0001';
    expect((await t.enviar(bytes(lote()), { clave })).status).toBe(202);
    const otra = await t.enviar(bytes(lote()), { clave });
    expect(otra.status).toBe(200);
    expect(await otra.json()).toEqual({ status: 'duplicate' });
    const conflicto = await t.enviar(bytes(lote('otra-tienda')), { clave });
    expect(conflicto.status).toBe(409);
    expect(await t.cola.recibir(5)).toHaveLength(1);
  });

  test('peticiones simultáneas con la misma clave encolan una sola vez', async () => {
    const t = await montar();
    const cuerpo = bytes(lote());
    const rs = await Promise.all(Array.from({ length: 5 }, () => t.enviar(cuerpo, { clave: 'lote-carrera-1' })));
    expect(rs.filter((r) => r.status === 202)).toHaveLength(1);
    expect((await t.cola.recibir(10)).length).toBe(1);
  });

  test('tamaño: la cabecera y el cuerpo real se comprueban (413)', async () => {
    const t = await montar();
    const grande = new Uint8Array(MAX_CUERPO_BYTES + 1).fill(0x61);
    expect((await t.enviar(grande)).status).toBe(413);
    // Content-Length que miente a la baja: se mide lo leído de verdad.
    const h = await cabecerasFirmadas(t.secretos[0] ?? '', {
      metodo: 'POST',
      ruta: RUTA_INGESTA,
      cuerpo: grande,
      nonce: nuevoNonce(),
      clave: 'lote-grande-1',
      marca: Math.floor(t.reloj.ahora() / 1000),
    });
    const r = await t.app.fetch(
      new Request(`http://x${RUTA_INGESTA}`, {
        method: 'POST',
        headers: { ...h, 'content-length': '10' },
        body: grande,
      }),
    );
    expect(r.status).toBe(413);
  });

  test('contenido: tipo, JSON, esquema y límite de elementos', async () => {
    const t = await montar();
    expect((await t.enviar(bytes(lote()), { cabeceras: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect((await t.enviar(new Uint8Array(codif.encode('{no es json')))).status).toBe(400);
    expect((await t.enviar(new Uint8Array([0xff, 0xfe, 0x7b]))).status).toBe(400); // UTF-8 inválido
    expect((await t.enviar(bytes({ fuente: 'X MAYÚS', elementos: [{}] }))).status).toBe(400);
    expect((await t.enviar(bytes({ ...lote(), extra: 1 }))).status).toBe(400); // campos desconocidos
    expect((await t.enviar(bytes({ fuente: 'ok', elementos: [] }))).status).toBe(400);
    expect((await t.enviar(bytes({ fuente: 'ok', elementos: Array.from({ length: 501 }, () => ({})) }))).status).toBe(
      400,
    );
  });

  test('límite de ritmo por IP: 429 con Retry-After, y otra IP no lo comparte', async () => {
    const t = await montar({ limite: 3 });
    for (let i = 0; i < 3; i++) expect((await t.enviar(bytes(lote()), { ip: '10.0.0.7' })).status).toBe(202);
    const r = await t.enviar(bytes(lote()), { ip: '10.0.0.7' });
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await t.enviar(bytes(lote()), { ip: '10.0.0.8' })).status).toBe(202);
  });

  test('sin secreto configurado falla cerrado (503), también con firma "correcta"', async () => {
    const t = await montar({ secretos: [] });
    const h = await cabecerasFirmadas(secreto(), {
      metodo: 'POST',
      ruta: RUTA_INGESTA,
      cuerpo: bytes(lote()),
      nonce: nuevoNonce(),
      clave: 'lote-vacio-1',
    });
    const r = await t.app.fetch(
      new Request(`http://x${RUTA_INGESTA}`, { method: 'POST', headers: h, body: bytes(lote()) }),
    );
    expect(r.status).toBe(503);
  });

  test('rotación: vale el secreto actual y el anterior, y ningún otro', async () => {
    const actual = secreto();
    const previo = secreto();
    const t = await montar({ secretos: [actual, previo] });
    expect((await t.enviar(bytes(lote()), { secreto: actual })).status).toBe(202);
    expect((await t.enviar(bytes(lote()), { secreto: previo })).status).toBe(202);
    expect((await t.enviar(bytes(lote()), { secreto: secreto() })).status).toBe(401);
  });

  test('otros métodos y rutas no existen', async () => {
    const t = await montar();
    expect((await t.app.fetch(new Request(`http://x${RUTA_INGESTA}`))).status).toBe(404);
  });

  test('la limpieza borra claves viejas y nonces vencidos, y deja lo reciente', async () => {
    const t = await montar();
    await t.enviar(bytes(lote()), { clave: 'lote-limpieza-1' });
    expect(await limpiarIngesta(t.db, t.reloj.ahora())).toEqual({ claves: 0, nonces: 0 });
    const r = await limpiarIngesta(t.db, t.reloj.ahora() + 8 * 86_400_000);
    expect(r).toEqual({ claves: 1, nonces: 1 });
  });
});
