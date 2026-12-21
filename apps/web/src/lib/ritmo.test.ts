import { BaseDeDatosNode, LimitadorRitmoSqlite } from '@taller6mm/platform/node';
import { describe, expect, test, vi } from 'vitest';
import {
  agruparIp,
  claveDeCliente,
  frenarSiProcede,
  LimiteDeRitmo,
  limiteDeRuta,
  limiteFichas,
  limiteSitemap,
  nombreLimiteDeRuta,
  VENTANAS,
} from './ritmo';

describe('LimiteDeRitmo', () => {
  test('permite hasta el límite y luego bloquea con Retry-After', () => {
    const l = new LimiteDeRitmo({ limite: 3, duracionMs: 10_000 });
    expect([1, 2, 3].map(() => l.comprobar('a', 0).permitido)).toEqual([true, true, true]);
    const v = l.comprobar('a', 4000);
    expect(v).toMatchObject({ permitido: false, restantes: 0, reintentarEn: 6 });
  });

  test('cada clave cuenta aparte y la ventana se reinicia', () => {
    const l = new LimiteDeRitmo({ limite: 1, duracionMs: 1000 });
    expect(l.comprobar('a', 0).permitido).toBe(true);
    expect(l.comprobar('b', 0).permitido).toBe(true);
    expect(l.comprobar('a', 10).permitido).toBe(false);
    expect(l.comprobar('a', 1000).permitido).toBe(true);
  });

  test('M1: al llenarse expulsa las entradas más antiguas y NO vacía el mapa (el contador del abusón sobrevive)', () => {
    const l = new LimiteDeRitmo({ limite: 2, duracionMs: 60_000 }, 10);
    l.comprobar('abusón', 0);
    l.comprobar('abusón', 1);
    expect(l.comprobar('abusón', 2).permitido).toBe(false);
    // 8 claves nuevas caben; el abusón es la más reciente tras usarse otra vez, así que no es la expulsada.
    for (let i = 0; i < 8; i++) l.comprobar(`k${i}`, 3 + i);
    expect(l.comprobar('abusón', 20).permitido).toBe(false);
    // Muchas claves nuevas: se expulsan las más antiguas, pero el mapa sigue acotado y funcionando.
    for (let i = 0; i < 100; i++) l.comprobar(`n${i}`, 30 + i);
    expect(l.comprobar('nueva', 200).permitido).toBe(true);
  });
});

describe('agruparIp (M1)', () => {
  test('IPv4 tal cual; IPv6 por /64, con cualquier forma de escribirla', () => {
    expect(agruparIp('203.0.113.7')).toBe('203.0.113.7');
    const a = agruparIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    expect(a).toBe('2001:0db8:0001:0002::/64');
    expect(agruparIp('2001:DB8:1:2::1')).toBe(a);
    expect(agruparIp('2001:db8:1:2:0:0:0:ffff')).toBe(a);
    expect(agruparIp('2001:db8:1:3::1')).not.toBe(a);
    expect(agruparIp('::1')).toBe('0000:0000:0000:0000::/64');
  });
  test('algo que no es una IP no rompe', () => {
    expect(agruparIp('a::b::c')).toBe('a::b::c');
    expect(agruparIp(' 1.2.3.4 ')).toBe('1.2.3.4');
  });
});

describe('claveDeCliente (B2)', () => {
  const peticion = (ip: string) => new Request('https://x.test', { headers: { 'cf-connecting-ip': ip } });
  const peticionCon = (cab: string, ip: string) => new Request('https://x.test', { headers: { [cab]: ip } });
  const dia1 = Date.parse('2026-12-02T10:00:00Z');
  const dia2 = Date.parse('2026-12-03T10:00:00Z');

  test('es un HMAC truncado: no contiene la IP y cambia con el secreto y con el día', async () => {
    const k = await claveDeCliente(peticion('203.0.113.7'), 'secreto-a', dia1);
    expect(k).toMatch(/^[0-9a-f]{16}$/);
    expect(k).not.toContain('203');
    expect(await claveDeCliente(peticion('203.0.113.7'), 'secreto-a', dia1)).toBe(k);
    expect(await claveDeCliente(peticion('203.0.113.7'), 'secreto-b', dia1)).not.toBe(k);
    expect(await claveDeCliente(peticion('203.0.113.7'), 'secreto-a', dia2)).not.toBe(k);
  });

  test('dos direcciones del mismo /64 dan la misma clave', async () => {
    const a = await claveDeCliente(peticion('2001:db8:1:2::1'), 's', dia1);
    const b = await claveDeCliente(peticion('2001:db8:1:2:ffff:ffff:ffff:ffff'), 's', dia1);
    expect(a).toBe(b);
  });

  test('sin IP, clave anónima', async () => {
    expect(await claveDeCliente(new Request('https://x.test'), 's')).toBe('anon');
  });

  test('con otra cabecera (servidor Node) ignora cf-connecting-ip, que ahí no es de fiar', async () => {
    const r = new Request('https://x.test', {
      headers: { 'cf-connecting-ip': '203.0.113.7', 'x-taller6mm-ip': '198.51.100.1' },
    });
    const propia = await claveDeCliente(r, 's', dia1, 'x-taller6mm-ip');
    expect(propia).toBe(
      await claveDeCliente(peticionCon('x-taller6mm-ip', '198.51.100.1'), 's', dia1, 'x-taller6mm-ip'),
    );
    expect(propia).not.toBe(await claveDeCliente(r, 's', dia1));
    expect(
      await claveDeCliente(
        new Request('https://x.test', { headers: { 'cf-connecting-ip': '1.2.3.4' } }),
        's',
        dia1,
        'x-taller6mm-ip',
      ),
    ).toBe('anon');
  });
});

describe('limiteDeRuta (A1)', () => {
  test('búsqueda, fichas y sitemap tienen límite; lo estático no', () => {
    expect(limiteDeRuta('/buscar')).not.toBeNull();
    expect(limiteDeRuta('/api/buscar')).toBe(limiteDeRuta('/buscar'));
    expect(limiteDeRuta('/plataformas/m4a1')).toBe(limiteFichas);
    expect(limiteDeRuta('/accesorios/acc-laser')).toBe(limiteFichas);
    expect(limiteDeRuta('/replicas/x')).toBe(limiteFichas);
    expect(limiteDeRuta('/sitemap.xml')).toBe(limiteSitemap);
    expect(limiteDeRuta('/')).toBeNull();
    expect(limiteDeRuta('/sistema')).toBeNull();
    expect(limiteDeRuta('/estado')).toBeNull();
  });
});

describe('límite de ritmo detrás de la interfaz (M3a)', () => {
  const peticion = new Request('https://x.test/buscar', { headers: { 'cf-connecting-ip': '203.0.113.9' } });

  test('cada ruta tiene un nombre y una ventana', () => {
    expect(nombreLimiteDeRuta('/api/buscar')).toBe('busqueda');
    expect(nombreLimiteDeRuta('/sitemap.xml')).toBe('sitemap');
    expect(nombreLimiteDeRuta('/replicas/algo')).toBe('fichas');
    expect(nombreLimiteDeRuta('/')).toBeNull();
    expect(VENTANAS.sitemap.limite).toBe(10);
  });

  test('con el limitador SQLite se responde 429 con Retry-After al pasarse', async () => {
    const l = new LimitadorRitmoSqlite(new BaseDeDatosNode(), 'sitemap', { limite: 2, duracionMs: 60_000 });
    expect(await frenarSiProcede(peticion, l, 's', 0)).toBeNull();
    expect(await frenarSiProcede(peticion, l, 's', 1)).toBeNull();
    const r = await frenarSiProcede(peticion, l, 's', 2);
    expect(r?.status).toBe(429);
    expect(r?.headers.get('retry-after')).toBe('60');
  });

  test('si el almacén del límite falla, la petición pasa (falla abierto) y no se registra la IP', async () => {
    const roto = {
      comprobar() {
        throw new Error('disco lleno 203.0.113.9');
      },
    };
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await frenarSiProcede(peticion, roto, 's', 0)).toBeNull();
    expect(JSON.stringify(log.mock.calls)).not.toContain('203.0.113.9');
    log.mockRestore();
  });

  test('los límites contra extracción NO fallan abiertos: con el almacén roto, contador en memoria; sin IP en el log', async () => {
    const roto = {
      comprobar() {
        throw new Error('disco lleno 203.0.113.9');
      },
    };
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Respaldo en memoria (límite de `activos`: 240): pasa hasta el cupo y luego frena, aunque el almacén siga roto.
    const cliente = new Request('https://x.test/', { headers: { 'cf-connecting-ip': '203.0.113.50' } });
    for (let i = 0; i < 240; i++)
      expect(await frenarSiProcede(cliente, roto, 'resp', 1_000_000, undefined, 'activos')).toBeNull();
    const r = await frenarSiProcede(cliente, roto, 'resp', 1_000_000, undefined, 'activos');
    expect(r?.status).toBe(429);
    expect(r?.headers.get('cache-control')).toBe('no-store');
    // El error del almacén se registra como mucho una vez por minuto, y sin IP.
    expect(log.mock.calls.length).toBeLessThanOrEqual(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain('203.0.113');
    log.mockRestore();
  });

  test('límite `activos`: 240 por minuto y cliente; el 241 recibe 429', async () => {
    expect(VENTANAS.activos).toEqual({ limite: 240, duracionMs: 60_000 });
    const l = new LimiteDeRitmo(VENTANAS.activos);
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 240; i++) expect(await frenarSiProcede(peticion, l, 's', i, undefined, 'activos')).toBeNull();
    const r = await frenarSiProcede(peticion, l, 's', 300, undefined, 'activos');
    expect(r?.status).toBe(429);
    expect(r?.headers.get('cache-control')).toBe('no-store');
    aviso.mockRestore();
  });

  test('cada cliente frenado deja UNA línea de log, sin IP ni identificador del cliente', async () => {
    const l = new LimiteDeRitmo({ limite: 1, duracionMs: 60_000 });
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const otra = new Request('https://x.test/', { headers: { 'cf-connecting-ip': '198.51.100.77' } });
    for (let i = 0; i < 5; i++) await frenarSiProcede(otra, l, 'sal', 10_000 + i, undefined, 'fichas');
    expect(aviso).toHaveBeenCalledTimes(1);
    const linea = String(aviso.mock.calls[0]?.[0]);
    expect(linea).not.toContain('198.51.100.77');
    expect(JSON.parse(linea)).toMatchObject({ evento: 'ritmo_excedido', limite: 'fichas' });
    expect(JSON.parse(linea)).toEqual({ evento: 'ritmo_excedido', limite: 'fichas' });
    aviso.mockRestore();
  });
});
