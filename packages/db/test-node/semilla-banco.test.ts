// Integridad de `catalogo/banco-*.json` (una réplica montable por archivo): referencias que existen, fuentes solo de fabricante y nada inventado.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { BANCO_FILES, loadCatalog } from '../src/seed/load.ts';
import {
  esDominioOficial,
  SemillaAkTanda1Schema,
  SemillaBancoSchema,
  SemillaM4Tanda1Schema,
  SemillaM4Tanda2Schema,
} from '../src/seed/sources.ts';
import { SemillaTanda3Schema } from '../src/seed/tanda3.ts';
import { SemillaPistolasTanda4Schema } from '../src/seed/tanda4.ts';

const catalog = loadCatalog(path.join(import.meta.dirname, '..', '..', '..', 'catalogo'));
const bancos = (catalog.semillasBanco ?? []).map((x) => SemillaBancoSchema.parse(x));
const t1 = SemillaM4Tanda1Schema.parse(catalog.semillaM4Tanda1);
const t2 = SemillaM4Tanda2Schema.parse(catalog.semillaM4Tanda2);
const ak = SemillaAkTanda1Schema.parse(catalog.semillaAkTanda1);
const t3 = SemillaTanda3Schema.parse(catalog.semillaTanda3);
const t4 = SemillaPistolasTanda4Schema.parse(catalog.semillaPistolasTanda4);
/** Todas las tandas se siembran juntas en la misma tabla: un id repetido entre dos archivos tumba la semilla entera. */
const accesorios = [t1, ak, t2, t3, t4, ...bancos].flatMap((s) =>
  s.accesorios.map((a) => ({ id: a.id, marca: a.marca })),
);
const replicas = new Set([t1, ak, t3, t4].flatMap((s) => s.replicas.map((r) => r.id)));
const piezas = new Map(accesorios.map((a) => [a.id, a]));
const interfaces = new Set([
  ...(catalog.interfaces as { interfaces: { id: string }[] }).interfaces.map((i) => i.id),
  ...t2.interfaces_propuestas.map((i) => i.id),
  ...ak.interfaces_nuevas.map((i) => i.id),
  ...t4.interfaces_nuevas.map((i) => i.id),
  ...bancos.flatMap((b) => b.interfaces_propuestas.map((i) => i.id)),
]);
const hoy = new Date().toISOString().slice(0, 10);

describe('las semillas del Banco juntas', () => {
  // Todas van a las mismas tablas: una regla repetida en dos archivos tumba la semilla entera.
  test('ningún accesorio, interfaz, montura ni regla se repite entre archivos', () => {
    const claves = [
      ...accesorios.map((a) => `pieza ${a.id}`),
      ...bancos.flatMap((b) => [
        `réplica ${b.replica}`,
        ...b.interfaces_propuestas.map((i) => `interfaz ${i.id}`),
        ...b.ranuras_pieza.map((r) => `ranura ${r.pieza} ${r.clave}`),
        ...b.monturas.map((m) => `montura ${m.pieza} ${m.clase} ${m.interfaz}`),
        ...b.adaptadores.map((a) => `adaptador ${a.pieza} ${a.desde} ${a.hacia}`),
        ...b.exclusiones.map((e) => `exclusión ${e.ranura} ${e.pieza}`),
      ]),
    ];
    expect(claves.filter((c, i) => claves.indexOf(c) !== i)).toEqual([]);
  });
});

describe.each(bancos.map((b, i) => [BANCO_FILES[i], b] as const))('%s', (_archivo, b) => {
  test('la réplica, las piezas y las interfaces citadas existen', () => {
    expect(replicas.has(b.replica)).toBe(true);
    for (const x of [...b.monturas, ...b.adaptadores, ...b.ranuras_pieza])
      expect(piezas.has(x.pieza), x.pieza).toBe(true);
    const citadas = [
      ...b.ranuras.map((r) => r.interfaz),
      ...b.ranuras_pieza.map((r) => r.interfaz),
      ...b.monturas.map((m) => m.interfaz),
      ...b.adaptadores.flatMap((a) => [a.desde, a.hacia]),
      ...b.exclusiones.flatMap((e) => [e.ranura, e.pieza]),
    ];
    for (const i of citadas) expect(interfaces.has(i), i).toBe(true);
  });

  test('toda pieza nueva tiene montura: ninguna se siembra sin poder probarse', () => {
    const montables = new Set(b.monturas.map((m) => m.pieza));
    for (const a of b.accesorios) expect(montables.has(a.id), a.id).toBe(true);
  });

  test('cada regla cita solo dominios oficiales y una fecha pasada', () => {
    const reglas = [...b.ranuras, ...b.ranuras_pieza, ...b.monturas, ...b.adaptadores, ...b.exclusiones];
    for (const r of reglas) {
      expect(r.fecha_consulta <= hoy).toBe(true);
      const marca = 'pieza' in r ? (piezas.get(r.pieza)?.marca ?? 'Tokyo Marui') : 'Tokyo Marui';
      for (const f of r.fuentes) expect(esDominioOficial(marca, f), f).toBe(true);
    }
  });

  test('la huella en el raíl queda desconocida: ninguna ficha consultada la publica', () => {
    for (const m of b.monturas) expect(m.huella_ranuras, m.pieza).toBeNull();
  });

  test('no se guardan precios ni existencias', () => {
    expect(JSON.stringify(b)).not.toMatch(/¥|￥|€|\bJPY\b|precio|stock disponible/i);
  });

  // Las tablas de compatibilidad de Tokyo Marui (HTML y PDF) prohíben reutilizar su contenido: nada puede salir de ellas.
  test('ninguna regla cita las tablas de compatibilidad de Tokyo Marui', () => {
    expect(JSON.stringify(b)).not.toMatch(/option_supply|\/pdf\//);
  });
});
