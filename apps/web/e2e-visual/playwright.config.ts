// Regresión visual (rebanada S4): capturas a 1440 px contra la build servida en workerd.
// Se ejecuta SIEMPRE dentro de la imagen oficial de Playwright (scripts/visual.mjs): las líneas base son PNG de
// Linux y los píxeles de texto cambian entre sistemas. El servidor lo arranca el script en el anfitrión.
// No forma parte de `pnpm e2e` (otro directorio y otra configuración).
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.VR_BASE_URL;
if (!baseURL) throw new Error('Falta VR_BASE_URL: usa `pnpm vr` (scripts/visual.mjs), no playwright a pelo.');

export default defineConfig({
  testDir: '.',
  testMatch: '*.vr.ts',
  // Las líneas base viven junto a la prueba y no llevan sufijo de plataforma: solo existen las de Linux.
  snapshotPathTemplate: '{testDir}/linea-base/{arg}{ext}',
  outputDir: process.env.VR_OUT ? `${process.env.VR_OUT}/test-results` : 'test-results',
  // Un solo trabajador: el orden y la carga de CPU no influyen en el render.
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: process.env.VR_OUT ? `${process.env.VR_OUT}/informe` : 'informe' }],
  ],
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      // Margen por antialiasing del texto: 0,05 % de una captura de 1440x900 son ~650 px (una línea de 1 px de
      // borde ocupa ~1.400 px y un botón entero, más), así que un cambio real de aspecto sigue fallando.
      maxDiffPixelRatio: 0.0005,
      threshold: 0.2,
    },
  },
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: 'es-ES',
    timezoneId: 'UTC',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  projects: [{ name: 'escritorio-1440' }],
});
