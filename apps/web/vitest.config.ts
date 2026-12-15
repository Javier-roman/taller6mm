import { defineConfig } from 'vitest/config';

// Tests unitarios de la lógica de la web (lo que no necesita workerd). El e2e va con Playwright.
// `hookTimeout` holgado: en el runner de Windows del CI (disco lento) un `beforeAll` que solo crea ficheros temporales
// llegó a pasar de los 10 s por defecto sin que hubiera ningún fallo real.
export default defineConfig({ test: { include: ['src/**/*.test.{ts,tsx}'], hookTimeout: 30_000 } });
