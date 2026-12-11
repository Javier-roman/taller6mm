// El script de subida (scripts/replicas/replicas.mjs) es la última barrera antes de R2: «interno» no se sube nunca y el
// bucket de producción solo admite «publico». Se prueba la lógica pura que exporta.
import { describe, expect, it } from 'vitest';

interface Entrada {
  slug: string;
  estado_publicacion: 'interno' | 'preview' | 'publico';
  web: { lod0: { archivo: string; sha256: string }; lod1: { archivo: string; sha256: string } };
  vistas_2d: { archivo: string; sha256: string }[];
}
interface Script {
  estadosPermitidos(bucket: string): string[];
  archivos(manifiesto: { replicas: Entrada[] }, estados?: string[]): { slug: string; clave: string }[];
}
const ruta = '../../scripts/replicas/replicas.mjs';
const { estadosPermitidos, archivos } = (await import(/* @vite-ignore */ ruta)) as Script;

const sha = (c: string) => c.repeat(64);
const entrada = (slug: string, estado: Entrada['estado_publicacion'], archivo = `${slug}.glb`): Entrada => ({
  slug,
  estado_publicacion: estado,
  web: {
    lod0: { archivo: `assets-src/web/replicas/${slug}/${archivo}`, sha256: sha('a') },
    lod1: { archivo: `assets-src/web/replicas/${slug}/${slug}-lod1.glb`, sha256: sha('b') },
  },
  vistas_2d: [{ archivo: `assets-src/web/replicas/${slug}/lateral.webp`, sha256: sha('c') }],
});

describe('estadosPermitidos', () => {
  it('local y preview admiten preview y publico; cualquier otro bucket cuenta como producción', () => {
    expect(estadosPermitidos('taller6mm-vistas-preview')).toEqual(['preview', 'publico']);
    expect(estadosPermitidos('taller6mm-vistas-local')).toEqual(['preview', 'publico']);
    expect(estadosPermitidos('taller6mm-vistas')).toEqual(['publico']);
    expect(estadosPermitidos('otro-bucket')).toEqual(['publico']);
  });
});

describe('archivos', () => {
  const m = {
    replicas: [entrada('a-interna', 'interno'), entrada('b-preview', 'preview'), entrada('c-publica', 'publico')],
  };

  it('«interno» no sale nunca, ni pidiéndolo expresamente', () => {
    expect(archivos(m, ['interno', 'preview', 'publico']).map((a) => a.slug)).not.toContain('a-interna');
  });

  it('en producción solo van las «publico»; en preview, preview y publico', () => {
    expect(new Set(archivos(m, estadosPermitidos('taller6mm-vistas')).map((a) => a.slug))).toEqual(
      new Set(['c-publica']),
    );
    expect(new Set(archivos(m, estadosPermitidos('taller6mm-vistas-preview')).map((a) => a.slug))).toEqual(
      new Set(['b-preview', 'c-publica']),
    );
  });

  it('rechaza nombres de archivo con «..», comillas, espacios o separadores', () => {
    for (const malo of ['x..glb', 'a"b.glb', "a'b.glb", 'a b.glb', '$(x).glb', '-x.glb'])
      expect(() => archivos({ replicas: [entrada('d-mala', 'preview', malo)] }), malo).toThrow(/no seguro/);
  });
});
