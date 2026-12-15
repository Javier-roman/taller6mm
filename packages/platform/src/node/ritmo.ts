// Límite de ritmo respaldado por SQLite (ADR-0013): ventana FIJA por (limitador, clave), compartida por todos los procesos
// que abran la misma base y que sobrevive a un reinicio. Sustituye, en el servidor propio, al contador en memoria del
// isolate. Lo que NO es (frente a un Durable Object o a una regla del borde de Cloudflare):
//   - no es global entre máquinas: es por base SQLite, es decir, por servidor (basta con un único nodo web);
//   - ventana fija, no deslizante: en el cambio de ventana puede colarse hasta 2× el límite en una ráfaga;
//   - una escritura a disco por petición limitada (WAL y `synchronous=NORMAL` la dejan en microsegundos, pero no es gratis);
//   - sin coordinación de reloj: usa el `ahora` que se le pasa (el del proceso que consulta).
// Usa una base propia (`ritmo.sqlite`) para no competir por el bloqueo de escritura con `core`. Sin datos personales:
// la clave que llega ya es un HMAC diario de la IP agrupada (apps/web/src/lib/ritmo.ts).
import type { AlmacenDatos, LimitadorRitmo, VentanaRitmo, VeredictoRitmo } from '../contratos.ts';

const CREAR = `CREATE TABLE IF NOT EXISTS ritmo (
  limitador TEXT NOT NULL,
  clave TEXT NOT NULL,
  inicio INTEGER NOT NULL,
  usos INTEGER NOT NULL,
  PRIMARY KEY (limitador, clave)
) WITHOUT ROWID`;

// Una sola sentencia atómica: crea la ventana, la reinicia si caducó o suma un uso. En SQLite todo el lado derecho
// de un UPDATE se evalúa contra la fila antigua, así que `inicio` y `usos` ven el mismo estado previo.
const CONTAR = `INSERT INTO ritmo (limitador, clave, inicio, usos) VALUES (?, ?, ?, 1)
  ON CONFLICT (limitador, clave) DO UPDATE SET
    inicio = CASE WHEN ? - inicio >= ? THEN ? ELSE inicio END,
    usos = CASE WHEN ? - inicio >= ? THEN 1 ELSE usos + 1 END
  RETURNING inicio, usos`;

/** Cada cuántas comprobaciones se borran las ventanas caducadas (acota el tamaño de la tabla). */
const PURGA_CADA = 500;

export class LimitadorRitmoSqlite implements LimitadorRitmo {
  readonly #bd: AlmacenDatos;
  readonly #nombre: string;
  readonly #ventana: VentanaRitmo;
  #listo: Promise<unknown> | undefined;
  #llamadas = 0;

  constructor(bd: AlmacenDatos, nombre: string, ventana: VentanaRitmo) {
    this.#bd = bd;
    this.#nombre = nombre;
    this.#ventana = ventana;
  }

  async comprobar(clave: string, ahora: number): Promise<VeredictoRitmo> {
    const { limite, duracionMs } = this.#ventana;
    this.#listo ??= this.#bd.prepare(CREAR).run();
    await this.#listo;
    const fila = await this.#bd
      .prepare(CONTAR)
      .bind(this.#nombre, clave, ahora, ahora, duracionMs, ahora, ahora, duracionMs)
      .first<{ inicio: number; usos: number }>();
    if (!fila) throw new Error('ritmo: la base no devolvió el contador');
    if (++this.#llamadas % PURGA_CADA === 0) await this.#purgar(ahora);
    return {
      permitido: fila.usos <= limite,
      restantes: Math.max(0, limite - fila.usos),
      reintentarEn: Math.max(1, Math.ceil((fila.inicio + duracionMs - ahora) / 1000)),
    };
  }

  async #purgar(ahora: number): Promise<void> {
    await this.#bd
      .prepare('DELETE FROM ritmo WHERE limitador = ? AND inicio <= ?')
      .bind(this.#nombre, ahora - this.#ventana.duracionMs)
      .run();
  }
}
