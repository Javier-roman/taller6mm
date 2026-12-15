// Contratos de la capa de plataforma (ADR-0013). Lógica pura y sin E/S: las implementaciones de Cloudflare viven
// en `cloudflare.ts` y las de Node en `node/` (nunca se importa `node:*` desde aquí, o el bundle del Worker se rompe).

// ── Almacén de datos ────────────────────────────────────────────────────────────────────────────────────────
// Tiene la forma de D1 a propósito: `D1Database` ya lo cumple tal cual (sin envoltorio ni cambio de comportamiento)
// y la implementación de Node (`node:sqlite`) imita a D1. Solo parámetros enlazados (`bind`), nunca concatenar SQL.

/** Valores que se pueden enlazar a un parámetro. Sin `undefined` ni booleanos: en D1 y en Node fallan o difieren. */
export type ValorSql = string | number | bigint | null | Uint8Array;

export interface MetaEjecucion {
  /** Filas modificadas por INSERT/UPDATE/DELETE. */
  readonly changes: number;
  readonly last_row_id: number;
}
export interface ResultadoEjecucion {
  readonly success: boolean;
  readonly meta: MetaEjecucion;
}
export interface ResultadoLote extends ResultadoEjecucion {
  readonly results: unknown[];
}

export interface SentenciaEnlazada {
  all<T = unknown>(): Promise<{ results: T[] }>;
  /** Primera fila, o `null` (nunca `undefined`) si no hay ninguna. */
  first<T = unknown>(): Promise<T | null>;
  /** Valor de una columna de la primera fila (como `first(columna)` de D1), o `null` si no hay fila. */
  first<T = unknown>(columna: string): Promise<T | null>;
  run(): Promise<ResultadoEjecucion>;
}
/** Lo mínimo que usan las consultas de solo lectura (facilita los dobles en los tests). */
export interface LectorDatos {
  prepare(consulta: string): {
    bind(...valores: unknown[]): Pick<SentenciaEnlazada, 'all' | 'first'>;
  };
}
export interface AlmacenDatos {
  prepare(consulta: string): { bind(...valores: unknown[]): SentenciaEnlazada } & SentenciaEnlazada;
  /** Ejecuta las sentencias en una sola transacción: o se aplican todas o ninguna. */
  batch(sentencias: SentenciaEnlazada[]): Promise<ResultadoLote[]>;
}

// ── Almacén de objetos ──────────────────────────────────────────────────────────────────────────────────────

/** Lo mínimo de un objeto leído: `R2ObjectBody` ya lo cumple. */
export interface ObjetoLeido {
  readonly body: ReadableStream<Uint8Array> | null;
  /** ETag HTTP entre comillas, estable mientras el contenido no cambie. */
  readonly httpEtag: string;
  readonly size: number;
}
export interface LectorObjetos {
  get(clave: string): Promise<ObjetoLeido | null>;
}
export interface MetaObjeto {
  readonly httpEtag: string;
  readonly size: number;
}
export interface AlmacenObjetos extends LectorObjetos {
  head(clave: string): Promise<MetaObjeto | null>;
  put(clave: string, valor: Uint8Array | string): Promise<void>;
  /** Idempotente: borrar una clave que no existe no es un error. */
  delete(clave: string): Promise<void>;
  /** Claves en orden lexicográfico. `truncada` indica que quedan más. */
  list(opciones?: { prefix?: string; limit?: number }): Promise<{ claves: string[]; truncada: boolean }>;
}

// ── Reloj ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface Reloj {
  /** Milisegundos desde la época Unix (UTC). */
  ahora(): number;
}

// ── Límite de ritmo ─────────────────────────────────────────────────────────────────────────────────────────

export interface VentanaRitmo {
  readonly limite: number;
  /** Duración de la ventana en ms. */
  readonly duracionMs: number;
}
export interface VeredictoRitmo {
  readonly permitido: boolean;
  readonly restantes: number;
  /** Segundos hasta que la ventana se reinicia (para `Retry-After`). */
  readonly reintentarEn: number;
}
/** Cuenta un uso de `clave` en `ahora` (ms desde la época). Puede ser síncrono (memoria) o asíncrono (SQLite). */
export interface LimitadorRitmo {
  comprobar(clave: string, ahora: number): VeredictoRitmo | Promise<VeredictoRitmo>;
}
