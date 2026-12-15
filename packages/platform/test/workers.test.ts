// La MISMA batería contra Cloudflare real (workerd con D1 y R2 en memoria de miniflare).
import { env } from 'cloudflare:workers';
import { beforeAll } from 'vitest';
import {
  type AlmacenDatos,
  colaDeCloudflare,
  colaEnBaseDeDatos,
  crearEsquemaCola,
  desdeD1,
  desdeR2,
  mensajesDeLote,
  relojManual,
  relojSistema,
} from '../src/index.ts';
import { type BancoCola, MensajeTareaSchema, probarCola } from './baterias/cola.ts';
import { probarAlmacenDatos } from './baterias/datos.ts';
import { probarAlmacenObjetos } from './baterias/objetos.ts';
import { probarReloj } from './baterias/reloj.ts';
import { dobleCloudflareQueue } from './doble-cola.ts';

// Comprobación de tipos: D1Database cumple AlmacenDatos sin envoltorio (si deja de hacerlo, no compila).
const d1: AlmacenDatos = desdeD1(env.DB);

probarAlmacenDatos('D1 (workerd)', async () => d1);
probarAlmacenObjetos('R2 (workerd)', async () => desdeR2(env.BUCKET));
probarReloj('sistema (workerd)', relojSistema);
probarReloj('manual', relojManual());

const maxIntentos = 3;
const arrendamientoSeg = 30;
beforeAll(async () => {
  await crearEsquemaCola(d1);
});
probarCola('base de datos (D1)', async (): Promise<BancoCola> => {
  await d1.prepare('DELETE FROM cola_mensajes').run();
  const reloj = relojManual();
  const cola = colaEnBaseDeDatos(d1, MensajeTareaSchema, { nombre: 'tareas', maxIntentos, arrendamientoSeg }, reloj);
  return {
    cola,
    entregar: (max) => cola.recibir(max),
    avanzar: (s) => reloj.avanzar(s * 1000),
    muertos: () => cola.muertos(),
    maxIntentos,
    arrendamientoSeg,
  };
});
probarCola('adaptador de Cloudflare Queues (doble)', async (): Promise<BancoCola> => {
  const reloj = relojManual();
  const doble = dobleCloudflareQueue(() => reloj.ahora(), maxIntentos);
  return {
    cola: colaDeCloudflare(doble.queue, MensajeTareaSchema),
    entregar: async (max) => mensajesDeLote(doble.entregarLote(max), MensajeTareaSchema),
    avanzar: (s) => reloj.avanzar(s * 1000),
    muertos: async () => doble.muertos(),
    maxIntentos,
  };
});
