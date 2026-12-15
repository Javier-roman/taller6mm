// Compila el servidor Node (src/servidor/node.ts) a un solo archivo, dist-node/servidor-node/node.mjs, con las dependencias
// empaquetadas dentro (los módulos `node:*` quedan fuera). Lo envuelve el handler de Astro (dist-node/server/entry.mjs), que
// se importa en ejecución. Uso: `pnpm --filter @taller6mm/web build:node` (después de `build` con TALLER6MM_TARGET=node).
import { defineConfig } from 'vite';

export default defineConfig({
  logLevel: 'warn',
  publicDir: false,
  build: {
    ssr: 'src/servidor/node.ts',
    outDir: 'dist-node/servidor-node',
    emptyOutDir: true,
    target: 'node26',
    minify: false,
    rollupOptions: { output: { entryFileNames: 'node.mjs', format: 'es' } },
  },
  ssr: { noExternal: true, target: 'node' },
});
