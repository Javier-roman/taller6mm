import { describe, expect, test } from 'vitest';
import { CABECERA_IP_NODE, normalizarIp, proxiesDeConfianza, resolverCliente, sanearCabeceras } from './ip-cliente';

const caddy = proxiesDeConfianza('172.29.80.2');
const nadie = proxiesDeConfianza(undefined);

describe('proxiesDeConfianza', () => {
  test('vacío por defecto: no confía en nadie', () => {
    expect(nadie.vacio).toBe(true);
    expect(nadie.incluye('127.0.0.1')).toBe(false);
  });
  test('IP suelta, CIDR IPv4 e IPv6, con IPv4 mapeada en IPv6', () => {
    const p = proxiesDeConfianza(' 10.0.0.1 , 172.29.0.0/16, fd00::/8 ');
    expect(p.incluye('10.0.0.1')).toBe(true);
    expect(p.incluye('10.0.0.2')).toBe(false);
    expect(p.incluye('172.29.200.9')).toBe(true);
    expect(p.incluye('::ffff:172.29.1.1')).toBe(true);
    expect(p.incluye('fd12::1')).toBe(true);
    expect(p.incluye('fe80::1')).toBe(false);
  });
  test('entradas no válidas fallan al configurar', () => {
    expect(() => proxiesDeConfianza('no-es-ip')).toThrow(/TRUSTED_PROXIES/);
    expect(() => proxiesDeConfianza('10.0.0.0/40')).toThrow(/prefijo/);
  });
});

describe('normalizarIp', () => {
  test('mapeada, corchetes, zona y basura', () => {
    expect(normalizarIp('::ffff:1.2.3.4')).toBe('1.2.3.4');
    expect(normalizarIp('[2001:DB8::1]')).toBe('2001:db8::1');
    expect(normalizarIp('fe80::1%eth0')).toBe('fe80::1');
    expect(normalizarIp('1.2.3.4, 5.6.7.8')).toBeNull();
    expect(normalizarIp('')).toBeNull();
    expect(normalizarIp(undefined)).toBeNull();
  });
});

describe('resolverCliente', () => {
  test('conexión directa: se ignora X-Forwarded-For falsificado', () => {
    const r = resolverCliente({ remota: '203.0.113.9', reenviadoPor: '1.1.1.1' }, caddy);
    expect(r).toEqual({ ip: '203.0.113.9', viaProxy: false });
  });
  test('sin ningún proxy configurado, siempre la conexión', () => {
    expect(resolverCliente({ remota: '172.29.80.2', reenviadoPor: '198.51.100.4' }, nadie).ip).toBe('172.29.80.2');
  });
  test('desde el proxy de confianza: lo que añadió el proxy', () => {
    const r = resolverCliente({ remota: '172.29.80.2', reenviadoPor: '198.51.100.4' }, caddy);
    expect(r).toEqual({ ip: '198.51.100.4', viaProxy: true });
  });
  test('el cliente antepone una IP falsa: gana la de más a la derecha que no es de confianza', () => {
    const r = resolverCliente({ remota: '172.29.80.2', reenviadoPor: '1.1.1.1, 198.51.100.4' }, caddy);
    expect(r.ip).toBe('198.51.100.4');
  });
  test('cadena con varios proxies de confianza: se saltan', () => {
    const p = proxiesDeConfianza('172.29.80.2, 10.9.9.9');
    expect(resolverCliente({ remota: '172.29.80.2', reenviadoPor: '1.1.1.1, 198.51.100.4, 10.9.9.9' }, p).ip).toBe(
      '198.51.100.4',
    );
  });
  test('proxy sin cabecera o con basura: se queda con la conexión', () => {
    expect(resolverCliente({ remota: '172.29.80.2', reenviadoPor: undefined }, caddy).ip).toBe('172.29.80.2');
    expect(resolverCliente({ remota: '172.29.80.2', reenviadoPor: 'basura' }, caddy).ip).toBe('172.29.80.2');
  });
  test('sin dirección de conexión, sin IP', () => {
    expect(resolverCliente({ remota: undefined, reenviadoPor: '1.1.1.1' }, caddy)).toEqual({
      ip: null,
      viaProxy: false,
    });
  });
});

describe('sanearCabeceras', () => {
  test('desde fuera: se borran las de proxy y Cloudflare, también la interna falsificada', () => {
    const h: Record<string, string | string[] | undefined> = {
      'x-forwarded-for': '1.1.1.1',
      'x-forwarded-host': 'evil.test',
      'x-forwarded-proto': 'https',
      'cf-connecting-ip': '2.2.2.2',
      [CABECERA_IP_NODE]: '3.3.3.3',
      host: 'localhost',
    };
    sanearCabeceras(h, { ip: '203.0.113.9', viaProxy: false });
    expect(h).toEqual({ host: 'localhost', [CABECERA_IP_NODE]: '203.0.113.9', 'x-forwarded-for': '203.0.113.9' });
  });
  test('desde el proxy: se conservan proto y host, la IP es la resuelta', () => {
    const h: Record<string, string | string[] | undefined> = {
      'x-forwarded-for': '1.1.1.1, 198.51.100.4',
      'x-forwarded-host': 'taller.test',
      'x-forwarded-proto': 'https',
    };
    sanearCabeceras(h, { ip: '198.51.100.4', viaProxy: true });
    expect(h['x-forwarded-for']).toBe('198.51.100.4');
    expect(h[CABECERA_IP_NODE]).toBe('198.51.100.4');
    expect(h['x-forwarded-host']).toBe('taller.test');
    expect(h['x-forwarded-proto']).toBe('https');
  });
});
