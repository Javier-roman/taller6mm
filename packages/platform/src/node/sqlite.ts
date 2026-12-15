// Almacén de datos de Node sobre `node:sqlite` (sin dependencias nuevas). Imita a D1: mismas formas de resultado,
// `first()` devuelve `null`, filas como objetos planos, `batch` en transacción y enlaces estrictos.
// Ojo: en Node 26 `node:sqlite` está en «release candidate» (1.2), no estable; por eso el resto del código solo ve
// `AlmacenDatos` y se puede cambiar por better-sqlite3 tocando solo este archivo.
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { AlmacenDatos, ResultadoEjecucion, ResultadoLote, SentenciaEnlazada, ValorSql } from '../contratos.ts';

function valorValido(v: unknown): v is ValorSql {
  return (
    v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint' || v instanceof Uint8Array
  );
}
function comprobar(valores: unknown[]): ValorSql[] {
  for (const v of valores) {
    if (!valorValido(v)) throw new TypeError(`Valor no enlazable (${v === undefined ? 'undefined' : typeof v})`);
  }
  return valores as ValorSql[];
}
const plana = <T>(fila: unknown): T => ({ ...(fila as object) }) as T;

class Enlazada implements SentenciaEnlazada {
  // Sin «parameter properties»: Node ejecuta este archivo tal cual (strip-types) desde los scripts de arranque.
  readonly bd: BaseDeDatosNode;
  readonly sentencia: StatementSync;
  readonly valores: ValorSql[];
  constructor(bd: BaseDeDatosNode, sentencia: StatementSync, valores: ValorSql[]) {
    this.bd = bd;
    this.sentencia = sentencia;
    this.valores = valores;
  }
  async all<T = unknown>() {
    return { results: this.sentencia.all(...this.valores).map((f) => plana<T>(f)) };
  }
  async first<T = unknown>(columna?: string): Promise<T | null> {
    const fila = this.sentencia.get(...this.valores);
    if (fila === undefined) return null;
    const plano = plana<Record<string, unknown>>(fila);
    if (columna === undefined) return plano as T;
    // D1 lanza si la columna no existe; aquí también (no se devuelve undefined en silencio).
    if (!(columna in plano)) throw new Error(`No existe la columna ${columna}`);
    return plano[columna] as T;
  }
  async run(): Promise<ResultadoEjecucion> {
    return this.ejecutar();
  }
  /** Síncrono: lo usa `batch` para que nada se intercale dentro de la transacción. */
  ejecutar(): ResultadoLote {
    if (this.sentencia.columns().length > 0) {
      const results = this.sentencia.all(...this.valores).map((f) => plana<unknown>(f));
      return { success: true, meta: { changes: 0, last_row_id: 0 }, results };
    }
    const r = this.sentencia.run(...this.valores);
    return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) }, results: [] };
  }
}

class Preparada extends Enlazada {
  constructor(bd: BaseDeDatosNode, sentencia: StatementSync) {
    super(bd, sentencia, []);
  }
  bind(...valores: unknown[]): SentenciaEnlazada {
    return new Enlazada(this.bd, this.sentencia, comprobar(valores));
  }
}

export class BaseDeDatosNode implements AlmacenDatos {
  readonly #db: DatabaseSync;

  /** `ruta` por defecto en memoria. En producción, un archivo con WAL (lo configura el borde, no esta clase). */
  constructor(ruta = ':memory:') {
    this.#db = new DatabaseSync(ruta);
    this.#db.exec('PRAGMA foreign_keys = ON');
    // Varios procesos (web, herramientas) pueden abrir el mismo archivo: esperar al bloqueo en vez de fallar al instante.
    this.#db.exec('PRAGMA busy_timeout = 5000');
  }

  prepare(consulta: string) {
    return new Preparada(this, this.#db.prepare(consulta));
  }

  async batch(sentencias: SentenciaEnlazada[]): Promise<ResultadoLote[]> {
    for (const s of sentencias) if (!(s instanceof Enlazada) || s.bd !== this) throw new TypeError('Sentencia ajena');
    this.#db.exec('BEGIN');
    try {
      const salida = sentencias.map((s) => (s as Enlazada).ejecutar());
      this.#db.exec('COMMIT');
      return salida;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Varias sentencias seguidas (migraciones, semillas). No forma parte del contrato: D1 las aplica con `wrangler`. */
  exec(sql: string): void {
    this.#db.exec(sql);
  }

  /** Filas de una consulta sin parámetros, síncrono (para herramientas de arranque como las migraciones). */
  consultar<T = unknown>(sql: string): T[] {
    return this.#db
      .prepare(sql)
      .all()
      .map((f) => ({ ...(f as object) }) as T);
  }

  close(): void {
    this.#db.close();
  }
}
