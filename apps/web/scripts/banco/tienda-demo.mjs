#!/usr/bin/env node
// Tienda FICTICIA en http://localhost:4400 con el configurador incrustado, para ver el embebido como lo vería un socio
// Con `localhost` y no 127.0.0.1: el servidor de desarrollo de Astro rechaza scripts pedidos desde otro sitio.
// (`src/socios/demo/tienda-demo.json`). Necesita la web en marcha en 4321 (`pnpm dev`). Uso: node scripts/banco/tienda-demo.mjs
import { createServer } from 'node:http';

const web = process.env.TALLER6MM_WEB ?? 'http://localhost:4321';
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Tienda de demostración (ficticia)</title><style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#111;background:#fff}
header{display:flex;gap:2rem;align-items:center;padding:1rem 2.5rem;border-bottom:1px solid #ddd}
header b{font-size:1.25rem;color:#0b5cad}nav{display:flex;gap:1.5rem}nav a{color:#111;text-decoration:none}
h1{font-size:1.75rem;margin:1.5rem 2.5rem .25rem}p{margin:0 2.5rem 1.25rem;max-width:44rem}
#banco{display:block}
footer{padding:2rem 2.5rem;color:#555}</style></head><body>
<header><b>Tienda de demostración</b><nav><a href="#">Réplicas</a><a href="#">Accesorios</a><a href="#">Taller</a></nav></header>
<main><h1>Monta tu réplica</h1><p>Tienda ficticia para enseñar el configurador incrustado. Nada de lo que ves está a la venta.</p>
<div id="banco" data-taller6mm-banco data-socio="tienda-demo" data-plataforma="m4-ejemplo" data-title="Configurador de réplicas"></div></main>
<footer>Página de demostración.</footer><script src="${web}/embed/loader.js"></script></body></html>`;

createServer((_, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(html);
}).listen(4400, 'localhost', () => console.log('Tienda de demostración en http://localhost:4400'));
