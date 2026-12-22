// Punto de entrada del proceso `jobs` en Node (servidor propio, ADR-0013 M3c). Variables de entorno:
//   DATA_DIR                   carpeta de datos (por defecto ./datos): jobs.sqlite (cola, cron, ingesta)
//   ENVIRONMENT                local | preview | production (sin valor, production: falla cerrado)
//   HOST / PORT                dónde escucha la API interna (127.0.0.1:8081 por defecto; en el contenedor, 0.0.0.0 en red interna)
//   INGEST_SECRET              clave HMAC de la API interna (≥ 32 caracteres). Sin ella, /internal/ingest responde 503.
//   INGEST_SECRET_PREVIOUS     la anterior, solo durante una rotación
//   JOBS_RELOJ_FACTOR          solo con ENVIRONMENT=local: acelera el reloj de la cola y del cron (pruebas)
//   JOBS_INTERVALO_CRON_MS     cada cuánto mira el planificador si toca algo (15 000 por defecto)
// SIGTERM/SIGINT: cierre ordenado (termina el lote en curso). Un trabajo que falla nunca tumba el proceso.
/// <reference types="node" />
import { arrancar, configDesdeEntorno, registroJson } from './arranque.ts';

// Los manejadores de señal se instalan ANTES de arrancar: `jobs_arrancado` se escribe dentro de `arrancar()`, y quien
// espera esa línea (el orquestador, o la prueba) puede mandar SIGTERM en cuanto la lee. Si el manejador aún no existe, Node
// aplica la acción por defecto y el proceso muere por señal (código `null`, no 0) en vez de cerrar ordenadamente.
let senal: string | undefined;
let alRecibirSenal: ((nombre: string) => void) | undefined;
const recibir = (nombre: string) => {
  if (senal) return;
  senal = nombre;
  alRecibirSenal?.(nombre); // aún no listo: `alRecibirSenal` se aplica nada más terminar de arrancar
};
process.on('SIGTERM', () => recibir('SIGTERM'));
process.on('SIGINT', () => recibir('SIGINT'));
// Una promesa suelta sin capturar no debe matar el proceso en silencio: se registra y se sigue.
process.on('unhandledRejection', (e) =>
  registroJson.error('unhandled_rejection', { error: e instanceof Error ? e.message : String(e) }),
);

try {
  const jobs = await arrancar(configDesdeEntorno(process.env));
  const cerrar = (nombre: string) => {
    registroJson.info('senal_recibida', { senal: nombre });
    // Si algo se cuelga, el orquestador acabaría enviando SIGKILL; este plazo propio deja el motivo en el registro.
    const limite = setTimeout(() => {
      registroJson.error('cierre_forzado');
      process.exit(1);
    }, 25_000);
    limite.unref();
    jobs.cerrar().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  alRecibirSenal = cerrar;
  if (senal) cerrar(senal); // llegó mientras arrancaba
} catch (e) {
  registroJson.error('arranque_fallido', { error: e instanceof Error ? e.message : String(e) });
  process.exit(1);
}
