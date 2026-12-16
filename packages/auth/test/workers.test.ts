// La batería de autenticación contra D1 en workerd (Cloudflare). El almacén se comparte entre pruebas y `audit_log` no se puede
// vaciar (esa es su gracia): la batería usa datos nuevos en cada prueba y filtra por request_id.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { bateriaAuth } from './baterias/auth.ts';

bateriaAuth('Cloudflare (D1 en workerd)', async () => {
  await applyD1Migrations(env.CORE, env.CORE_MIGRATIONS);
  return env.CORE;
});
