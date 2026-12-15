// Web de Taller6mm: Astro 7 con salida `server` en Cloudflare Workers (ADR-0001 y spike S1).
// - `session: false`: las sesiones las llevará Better Auth en D1 (sin KV).
// - Imágenes en modo `compile`: sin binding de Cloudflare Images.
// - El estado local de D1 se comparte con `wrangler dev` y `pnpm db:*` en <raíz>/.wrangler/state.
// - Seguridad (docs/08 §6.2): CSP de Astro con hashes, comprobación de origen en las mutaciones y
//   cabeceras en src/worker.ts y public/_headers (fuente única: src/lib/security-headers.ts).

import { fileURLToPath } from 'node:url';
import cloudflare from '@astrojs/cloudflare';
import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import securityHeaders from './integrations/security-headers.ts';
import { CSP_DIRECTIVES } from './src/lib/security-headers.ts';

// Destino de la build (ADR-0013, M2): Cloudflare Workers por defecto; `TALLER6MM_TARGET=node` genera el servidor Node
// (adaptador @astrojs/node en modo standalone) para el contenedor. El alias `#entorno` elige la composición de la
// plataforma (src/entorno/): así nada de Cloudflare entra en la build de Node ni al revés.
const target = process.env.TALLER6MM_TARGET === 'node' ? 'node' : 'cloudflare';
const entornoDe = (archivo) => fileURLToPath(new URL(`./src/entorno/${archivo}.ts`, import.meta.url));

export default defineConfig({
  output: 'server',
  // La build de Node va a su propia carpeta: no pisa la de Cloudflare (dist/), que cachea Turborepo.
  ...(target === 'node' ? { outDir: './dist-node' } : {}),
  adapter:
    target === 'node'
      ? node({ mode: 'standalone' })
      : cloudflare({
          imageService: 'compile',
          persistState: { path: '../../.wrangler/state' },
        }),
  // `security-headers` retoca el `_headers` de Cloudflare: en Node las cabeceras las pone el servidor (src/servidor/node.ts).
  integrations: target === 'node' ? [react()] : [react(), securityHeaders()],
  session: false,
  // Páginas prerenderizadas como `sistema.html`, sin barra final: Cloudflare sirve /sistema con 200 en
  // vez de redirigir a /sistema/ (una ida y vuelta menos; auditor-rendimiento, S5).
  build: { format: 'file' },
  trailingSlash: 'never',
  security: {
    checkOrigin: true,
    // Node: sin esto Astro ignora el Host de la petición y fabrica `http://localhost:4321` (canonical, JSON-LD, checkOrigin).
    // Se admite cualquier Host porque el servidor solo es alcanzable por Caddy, que filtra por dominio (infra/servidor-web);
    // en Workers lo decide Cloudflare al enrutar. Ver el informe de M2 (riesgos).
    ...(target === 'node' ? { allowedDomains: [{}] } : {}),
    csp: {
      algorithm: 'SHA-256',
      directives: [...CSP_DIRECTIVES],
      // 'wasm-unsafe-eval' NO va aquí: solo lo añade la ruta /replicas/[slug] (Astro.csp.insertScriptResource).
    },
  },
  server: { host: '127.0.0.1', port: 4321 },
  // Tailwind v4 sobre los tokens de @taller6mm/ui (src/styles/global.css).
  vite: {
    plugins: [tailwindcss()],
    resolve: { alias: { '#entorno': entornoDe(target) } },
    // Node: todo el servidor empaquetado (react, astro, three…): la imagen del contenedor no lleva node_modules.
    ...(target === 'node' ? { ssr: { noExternal: true } } : {}),
    // Vite incrusta en base64 los archivos de < 4 KB, incluidos subconjuntos pequeños de Fontsource.
    // La CSP solo admite `font-src 'self'`, así que las fuentes nunca se incrustan (sin `data:` en la CSP).
    build: { assetsInlineLimit: (file) => (/\.(?:woff2?|ttf|otf)$/i.test(file) ? false : undefined) },
  },
});
