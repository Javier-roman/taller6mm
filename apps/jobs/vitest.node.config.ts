import { defineConfig } from 'vitest/config';

// Pruebas del proceso Node (cron, consumidor, API interna): sin workerd, con SQLite en memoria y reloj falso.
// hookTimeout: el gancho que limpia los procesos hijos espera su salida; en un runner lento 10 s (por defecto) se quedaban cortos.
export default defineConfig({
  test: { include: ['test-node/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 30_000 },
});
