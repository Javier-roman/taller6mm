// Compila el proceso Node (src/servidor/node.ts) a un solo archivo, dist-node/node.mjs, con hono, zod y la capa de
// plataforma empaquetados dentro (los `node:*` quedan fuera): la imagen no necesita `node_modules`.
import { defineConfig } from 'vite';

export default defineConfig({
  logLevel: 'warn',
  publicDir: false,
  build: {
    ssr: 'src/servidor/node.ts',
    outDir: 'dist-node',
    emptyOutDir: true,
    target: 'node26',
    minify: false,
    rollupOptions: { output: { entryFileNames: 'node.mjs', format: 'es' } },
  },
  ssr: { noExternal: true, target: 'node' },
});
