import { describe, expect, test } from 'vitest';
import {
  ARCHIVOS_SOCIOS,
  cargarSocios,
  configEmbebido,
  idiomaPedido,
  jsonSeguro,
  plataformaPedida,
  resolverSocio,
} from './embed-banco.ts';

const socio = (over: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  id: 'tienda-ficticia',
  name: 'Tienda Ficticia',
  allowedOrigins: ['https://tienda-ficticia.example', 'http://localhost:4400'],
  ...over,
});
const ruta = (n: string) => `../socios/${n}.json`;

describe('socios del embebido', () => {
  test('todos los archivos de socios del repositorio son válidos (si no, el CI lo dice)', () => {
    const cargados = cargarSocios(ARCHIVOS_SOCIOS, 'local');
    expect(cargados.size).toBe(Object.keys(ARCHIVOS_SOCIOS).length);
  });

  test('producción: sin demos, solo https y un socio sin orígenes https no existe', () => {
    const archivos = {
      [ruta('tienda-ficticia')]: socio(),
      [ruta('demo/solo-local')]: socio({ id: 'solo-local', allowedOrigins: ['http://localhost:4400'] }),
      [ruta('solo-http')]: socio({ id: 'solo-http', allowedOrigins: ['http://localhost:4400'] }),
    };
    const prod = cargarSocios(archivos, 'production');
    expect([...prod.keys()]).toEqual(['tienda-ficticia']);
    expect(prod.get('tienda-ficticia')?.origenes).toEqual(['https://tienda-ficticia.example']);
    const local = cargarSocios(archivos, 'local');
    expect([...local.keys()].sort()).toEqual(['solo-http', 'solo-local', 'tienda-ficticia']);
    expect(local.get('solo-local')?.demo).toBe(true);
    // Un entorno desconocido se trata como producción.
    expect(cargarSocios(archivos, undefined).size).toBe(1);
  });

  test('descarta archivos inválidos (comodines, campos extra, ids repetidos) sin lanzar', () => {
    const archivos = {
      [ruta('a')]: socio({ id: 'a', allowedOrigins: ['https://*.tienda.example'] }),
      [ruta('b')]: socio({ id: 'b', extra: 1 }),
      [ruta('c')]: socio({ id: 'c' }),
      [ruta('c2')]: socio({ id: 'c' }),
      [ruta('d')]: 'basura',
    };
    expect([...cargarSocios(archivos, 'local').keys()]).toEqual(['c']);
  });

  test('resolver: solo slugs que existen; nada de prototipos ni valores raros', () => {
    const s = cargarSocios({ [ruta('t')]: socio() }, 'local');
    expect(resolverSocio('tienda-ficticia', s)?.config.id).toBe('tienda-ficticia');
    for (const v of [
      '__proto__',
      'constructor',
      'Tienda-Ficticia',
      '',
      null,
      undefined,
      7,
      ['tienda-ficticia'],
      'x'.repeat(200),
    ])
      expect(resolverSocio(v, s)).toBeNull();
  });

  test('plataforma e idioma pedidos se validan; el socio puede limitar plataformas', () => {
    const s = cargarSocios({ [ruta('t')]: socio({ platforms: ['m4-ejemplo'] }) }, 'local').get('tienda-ficticia');
    if (!s) throw new Error('socio');
    expect(plataformaPedida('m4-ejemplo', s)).toBe('m4-ejemplo');
    expect(plataformaPedida('ak-ejemplo', s)).toBeNull();
    expect(plataformaPedida('MAL SLUG', s)).toBeNull();
    expect(idiomaPedido('en')).toBe('en');
    expect(idiomaPedido('fr')).toBe('es');
    expect(idiomaPedido(null)).toBe('es');
  });

  test('la configuración que viaja a la isla no lleva más que lo necesario y se serializa sin romper el HTML', () => {
    const s = cargarSocios({ [ruta('t')]: socio() }, 'local').get('tienda-ficticia');
    if (!s) throw new Error('socio');
    const cfg = configEmbebido(s, 'm4-ejemplo', 'es');
    expect(Object.keys(cfg.socio).sort()).toEqual(['id', 'name', 'platforms', 'skus', 'texts', 'theme']);
    const t = jsonSeguro({ x: '</script><script>alert(1)</script>\u2028' });
    expect(t).not.toContain('<');
    expect(JSON.parse(t).x).toContain('</script>');
  });
});
