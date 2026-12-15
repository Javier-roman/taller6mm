// Tablas propias del proceso `jobs` en Node (base `jobs.sqlite`). En Cloudflare no existen: allí el estado del cron y de la
// cola es de la plataforma. Aquí viven junto a `cola_mensajes` para que UN volcado consistente cubra todo (copias, M3b).
// Sin migración numerada: son tablas internas, `IF NOT EXISTS` y aditivas; si cambian, se añade una sentencia nueva a la lista.
import { type AlmacenDatos, crearEsquemaCola } from '@taller6mm/platform';

export const ESQUEMA_JOBS: readonly string[] = [
  // Una fila por cron: cuándo tocó la última vez (`programada`, el hueco del reloj, no cuándo arrancó) y cómo acabó.
  `CREATE TABLE IF NOT EXISTS cron_ejecuciones (
    trabajo TEXT PRIMARY KEY,
    expresion TEXT NOT NULL,
    programada INTEGER NOT NULL,
    inicio INTEGER,
    fin INTEGER,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en_curso', 'ok', 'error', 'interrumpido')),
    error TEXT,
    ejecuciones INTEGER NOT NULL DEFAULT 0
  )`,
  // Anti-reenvío de la API interna: un nonce solo se acepta una vez dentro de la ventana de la marca de tiempo.
  `CREATE TABLE IF NOT EXISTS ingesta_nonces (
    nonce TEXT PRIMARY KEY,
    caduca INTEGER NOT NULL
  ) WITHOUT ROWID`,
  // Idempotencia: la misma clave con el mismo cuerpo no vuelve a encolarse; con otro cuerpo es un conflicto.
  `CREATE TABLE IF NOT EXISTS ingesta_claves (
    clave TEXT PRIMARY KEY,
    huella TEXT NOT NULL,
    creada INTEGER NOT NULL
  ) WITHOUT ROWID`,
  // Recibo de lo procesado por el consumidor (clave de idempotencia única: reprocesar un mensaje no duplica nada).
  // La escritura en `mercado` llega con la ingesta real (Fase 4); hoy el consumidor solo deja este recibo.
  `CREATE TABLE IF NOT EXISTS ingesta_recibida (
    clave TEXT PRIMARY KEY,
    fuente TEXT NOT NULL,
    elementos INTEGER NOT NULL,
    recibida TEXT NOT NULL,
    procesada INTEGER NOT NULL
  ) WITHOUT ROWID`,
];

export async function prepararBaseJobs(db: AlmacenDatos): Promise<void> {
  await crearEsquemaCola(db);
  for (const sql of ESQUEMA_JOBS) await db.prepare(sql).run();
}
