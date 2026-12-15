// La batería compartida contra las implementaciones de Node.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';
import {
  colaDeCloudflare,
  colaEnBaseDeDatos,
  crearEsquemaCola,
  mensajesDeLote,
  relojManual,
  relojSistema,
} from '../src/index.ts';
import { almacenObjetosEnFicheros, BaseDeDatosNode } from '../src/node/index.ts';
import { type BancoCola, MensajeTareaSchema, probarCola } from './baterias/cola.ts';
import { probarAlmacenDatos } from './baterias/datos.ts';
import { probarAlmacenObjetos } from './baterias/objetos.ts';
import { probarReloj } from './baterias/reloj.ts';
import { dobleCloudflareQueue } from './doble-cola.ts';

const directorios: string[] = [];
afterAll(async () => {
  for (const d of directorios) await rm(d, { recursive: true, force: true });
});

probarAlmacenDatos('SQLite de Node', async () => new BaseDeDatosNode());
probarAlmacenObjetos('sistema de ficheros', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'taller6mm-objetos-'));
  directorios.push(dir);
  return almacenObjetosEnFicheros(dir);
});
probarReloj('sistema', relojSistema);
probarReloj('manual', relojManual());

const maxIntentos = 3;
const arrendamientoSeg = 30;
probarCola('base de datos (SQLite de Node)', async (): Promise<BancoCola> => {
  const db = new BaseDeDatosNode();
  await crearEsquemaCola(db);
  const reloj = relojManual();
  const cola = colaEnBaseDeDatos(db, MensajeTareaSchema, { nombre: 'tareas', maxIntentos, arrendamientoSeg }, reloj);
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
