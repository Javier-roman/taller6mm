// Expresiones cron de 5 campos (minuto hora día-del-mes mes día-de-la-semana), siempre en UTC como las de Cloudflare.
// Sintaxis admitida: `*`, `n`, `a-b`, `*/n`, `a-b/n` y listas separadas por comas. Sin nombres (`MON`) ni `@hourly`:
// los crons del proyecto son pocos y se escriben en números (ADR-0008). Lógica pura: sin reloj ni E/S.

export interface Cron {
  readonly expresion: string;
  readonly minutos: ReadonlySet<number>;
  readonly horas: ReadonlySet<number>;
  readonly dias: ReadonlySet<number>;
  readonly meses: ReadonlySet<number>;
  readonly semana: ReadonlySet<number>;
  /** Como en cron clásico: si día-del-mes Y día-de-la-semana están restringidos, basta con que case uno de los dos. */
  readonly diasRestringidos: boolean;
  readonly semanaRestringida: boolean;
}

const CAMPOS = [
  { nombre: 'minuto', min: 0, max: 59 },
  { nombre: 'hora', min: 0, max: 23 },
  { nombre: 'día del mes', min: 1, max: 31 },
  { nombre: 'mes', min: 1, max: 12 },
  { nombre: 'día de la semana', min: 0, max: 7 }, // 7 = domingo, igual que 0
] as const;

const ENTERO = /^\d{1,2}$/;

function parsearCampo(texto: string, c: (typeof CAMPOS)[number]): Set<number> {
  const valores = new Set<number>();
  for (const parte of texto.split(',')) {
    const [rango, paso, ...resto] = parte.split('/');
    if (rango === undefined || resto.length > 0) throw new Error(`cron: «${parte}» no es válido (${c.nombre})`);
    let desde: number;
    let hasta: number;
    if (rango === '*') {
      desde = c.min;
      hasta = c.max;
    } else {
      const [a, b, ...extra] = rango.split('-');
      if (a === undefined || !ENTERO.test(a) || (b !== undefined && !ENTERO.test(b)) || extra.length > 0) {
        throw new Error(`cron: «${parte}» no es válido (${c.nombre})`);
      }
      desde = Number(a);
      hasta = b === undefined ? (paso === undefined ? desde : c.max) : Number(b);
    }
    if (desde < c.min || hasta > c.max || desde > hasta)
      throw new Error(`cron: «${parte}» fuera de rango (${c.nombre})`);
    if (paso !== undefined && (!/^\d{1,2}$/.test(paso) || Number(paso) < 1))
      throw new Error(`cron: paso «${paso}» no válido`);
    const salto = paso === undefined ? 1 : Number(paso);
    for (let v = desde; v <= hasta; v += salto) valores.add(c.nombre === 'día de la semana' && v === 7 ? 0 : v);
  }
  return valores;
}

export function parsearCron(expresion: string): Cron {
  const partes = expresion.trim().split(/\s+/);
  if (partes.length !== 5) throw new Error(`cron: se esperaban 5 campos y hay ${partes.length}`);
  const [m, h, d, mes, s] = partes as [string, string, string, string, string];
  return {
    expresion: partes.join(' '),
    minutos: parsearCampo(m, CAMPOS[0]),
    horas: parsearCampo(h, CAMPOS[1]),
    dias: parsearCampo(d, CAMPOS[2]),
    meses: parsearCampo(mes, CAMPOS[3]),
    semana: parsearCampo(s, CAMPOS[4]),
    diasRestringidos: d !== '*',
    semanaRestringida: s !== '*',
  };
}

function casaDia(cron: Cron, f: Date): boolean {
  const dia = cron.dias.has(f.getUTCDate());
  const sem = cron.semana.has(f.getUTCDay());
  if (cron.diasRestringidos && cron.semanaRestringida) return dia || sem;
  return dia && sem;
}

/** Primer instante (ms, minuto exacto) ESTRICTAMENTE posterior a `desdeMs` que cumple la expresión. */
export function proximaEjecucion(cron: Cron, desdeMs: number): number {
  const f = new Date(Math.floor(desdeMs / 60_000) * 60_000 + 60_000);
  // Tope de seguridad: 8 años de saltos cubre `29 de febrero`; más allá la expresión no se cumple nunca (p. ej. 31 de abril).
  const limite = f.getTime() + 8 * 366 * 86_400_000;
  while (f.getTime() <= limite) {
    if (!cron.meses.has(f.getUTCMonth() + 1)) {
      f.setUTCMonth(f.getUTCMonth() + 1, 1);
      f.setUTCHours(0, 0, 0, 0);
    } else if (!casaDia(cron, f)) {
      f.setUTCDate(f.getUTCDate() + 1);
      f.setUTCHours(0, 0, 0, 0);
    } else if (!cron.horas.has(f.getUTCHours())) {
      f.setUTCHours(f.getUTCHours() + 1, 0, 0, 0);
    } else if (!cron.minutos.has(f.getUTCMinutes())) {
      f.setUTCMinutes(f.getUTCMinutes() + 1, 0, 0);
    } else {
      return f.getTime();
    }
  }
  throw new Error(`cron: «${cron.expresion}» no se cumple nunca`);
}
