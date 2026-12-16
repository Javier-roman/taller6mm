import path from 'node:path';
import { BaseDeDatosNode, migrarCarpeta } from '@taller6mm/platform/node';
import { bateriaAuth } from './baterias/auth.ts';

const migraciones = path.join(import.meta.dirname, '..', '..', 'db', 'migrations', 'core');

bateriaAuth('Node (node:sqlite)', async () => {
  const bd = new BaseDeDatosNode();
  migrarCarpeta(bd, migraciones);
  return bd;
});
