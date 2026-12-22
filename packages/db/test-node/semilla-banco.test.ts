// Integridad de `catalogo/banco-m4-sopmod.json`: referencias que existen, fuentes solo de fabricante y nada inventado.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { loadCatalog } from '../src/seed/load.ts';
import {
  esDominioOficial,
  SemillaBancoSchema,
  SemillaM4Tanda1Schema,
  SemillaM4Tanda2Schema,
} from '../src/seed/sources.ts';

const catalog = loadCatalog(path.join(import.meta.dirname, '..', '..', '..', 'catalogo'));
const b = SemillaBancoSchema.parse(catalog.semillaBanco);
const t1 = SemillaM4Tanda1Schema.parse(catalog.semillaM4Tanda1);
const t2 = SemillaM4Tanda2Schema.parse(catalog.semillaM4Tanda2);
const piezas = new Map([...t1.accesorios, ...t2.accesorios, ...b.accesorios].map((a) => [a.id, a]));
const interfaces = new Set([
  ...(catalog.interfaces as { interfaces: { id: string }[] }).interfaces.map((i) => i.id),
  ...t2.interfaces_propuestas.map((i) => i.id),
  ...b.interfaces_propuestas.map((i) => i.id),
]);
const hoy = new Date().toISOString().slice(0, 10);

describe('semilla del Banco', () => {
  test('la réplica, las piezas y las interfaces citadas existen y ningún id se repite', () => {
    expect(t1.replicas.some((r) => r.id === b.replica)).toBe(true);
    expect(piezas.size).toBe(t1.accesorios.length + t2.accesorios.length + b.accesorios.length);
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
});
