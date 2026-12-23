#!/usr/bin/env node
// Contraste real del texto impreso sobre la escena: axe no sabe medir sobre imágenes. Fotografía la pantalla con y sin el texto (el
// halo se queda) y compara el color de cada texto con los píxeles pegados a sus letras (a 2 px), en su percentil 90 más desfavorable.
// Uso, con la web en marcha: node scripts/banco/contraste.mjs [estado,estado…]   (`real` = los de la SOPMOD; sale con 1 si algo baja de 4,5:1)
import { chromium } from '@playwright/test';
import { abrirReal, ESTADOS_REAL } from './estados-real.mjs';

const estados = (
  (process.argv[2] === 'real' ? ESTADOS_REAL.join(',') : process.argv[2]) ??
  'principal,luz,ranura,no-encaja,no-se,adaptador,lista,vacio,error,cargando,3d,3d-ranura,3d-girada'
).split(',');
const base = process.env.TALLER6MM_WEB ?? 'http://127.0.0.1:4321';
const navegador = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
// Sin CSP: el truco de esconder el texto necesita inyectar un estilo, y la build de producción lo bloquearía.
const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true });
const pagina = await contexto.newPage();
let fallos = 0;
for (const pedido of estados) {
  const [estado, luz] =
    pedido === 'luz' ? ['', true] : pedido.endsWith('+luz') ? [pedido.slice(0, -4), true] : [pedido, false];
  await pagina.goto('about:blank');
  if (estado.startsWith('real-')) await abrirReal(pagina, base, estado);
  else
    await pagina.goto(
      `${base}/demo/banco${estado && estado !== 'principal' && !estado.startsWith('3d') ? `?estado=${estado}` : ''}`,
    );
  await pagina.waitForTimeout(2200);
  if (estado.startsWith('3d')) {
    await pagina.getByRole('button', { name: 'Vista 3D' }).click();
    await pagina.locator('[data-3d] canvas').waitFor({ timeout: 60_000 });
    await pagina.waitForTimeout(1500);
    if (estado === '3d-ranura') await pagina.locator('[data-foco="ranura:optic"]').click();
    if (estado === '3d-girada') {
      await pagina.mouse.move(700, 480);
      await pagina.mouse.down();
      await pagina.mouse.move(560, 300, { steps: 12 });
      await pagina.mouse.up();
    }
  }
  if (luz) await pagina.getByRole('button', { name: 'Más luz' }).click();
  await pagina.mouse.move(5, 5);
  await pagina.waitForTimeout(1200);
  const textos = await pagina.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.querySelector('[data-banco]'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode.textContent.trim();
      const e = w.currentNode.parentElement;
      if (
        !t ||
        !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        e.closest('.bt-oculto, .bt-vivo, noscript')
      )
        continue;
      if (getComputedStyle(e).clipPath === 'inset(50%)') continue; // solo para el lector de pantalla: no se ve
      if (e.closest(':disabled, [aria-disabled="true"]')) continue; // los controles inactivos quedan fuera de WCAG 1.4.3
      const r = document.createRange();
      r.selectNodeContents(w.currentNode);
      const b = r.getBoundingClientRect();
      if (b.width < 2 || b.bottom > innerHeight || b.top < 0) continue;
      out.push({ t, color: getComputedStyle(e).color, x: b.x, y: b.y, w: b.width, h: b.height });
    }
    return out;
  });
  const sinBarra = await pagina.addStyleTag({ content: 'astro-dev-toolbar{display:none}' });
  const conTexto = (await pagina.screenshot()).toString('base64');
  const estilo = await pagina.addStyleTag({
    content:
      '[data-banco] *{color:transparent!important;text-decoration-color:transparent!important}astro-dev-toolbar{display:none}',
  });
  await pagina.waitForTimeout(300);
  const png = (await pagina.screenshot()).toString('base64');
  await estilo.evaluate((e) => e.remove());
  await sinBarra.evaluate((e) => e.remove());
  const medidos = await pagina.evaluate(
    async ([datos, datosTexto, lista]) => {
      const lienzo = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const x = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0);
        return x;
      };
      const [fondo, frente] = [await lienzo(datos), await lienzo(datosTexto)];
      const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const lum = (r, g, b) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
      const color = (s) => {
        c.fillStyle = s;
        c.fillRect(0, 0, 1, 1);
        return lum(...c.getImageData(0, 0, 1, 1).data);
      };
      return lista.map((q) => {
        const texto = color(q.color);
        const [w, h] = [Math.ceil(q.w), Math.ceil(q.h)];
        const d = fondo.getImageData(q.x, q.y, w, h).data;
        const t = frente.getImageData(q.x, q.y, w, h).data;
        const letra = (x, y) => {
          if (x < 0 || y < 0 || x >= w || y >= h) return false;
          const i = (y * w + x) * 4;
          return Math.abs(t[i] - d[i]) + Math.abs(t[i + 1] - d[i + 1]) + Math.abs(t[i + 2] - d[i + 2]) > 90;
        };
        const ls = [];
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            let cerca = false;
            for (let a = -2; a <= 2 && !cerca; a++) for (let b = -2; b <= 2 && !cerca; b++) cerca = letra(x + a, y + b);
            const i = (y * w + x) * 4;
            if (cerca) ls.push(lum(d[i], d[i + 1], d[i + 2]));
          }
        ls.sort((a, b) => a - b);
        const k = (f) => (Math.max(texto, f) + 0.05) / (Math.min(texto, f) + 0.05);
        return { t: q.t, k: Math.min(k(ls[Math.floor(ls.length * 0.9)]), k(ls[Math.floor(ls.length * 0.1)])) };
      });
    },
    [png, conTexto, textos],
  );
  medidos.sort((a, b) => a.k - b.k);
  const malos = medidos.filter((m) => m.k < 4.5);
  fallos += malos.length;
  console.log(
    `${pedido}: ${medidos.length} textos, mínimo ${medidos[0]?.k.toFixed(2)} («${medidos[0]?.t.slice(0, 40)}»)`,
  );
  for (const m of malos) console.log(`   ${m.k.toFixed(2)}  ${m.t.slice(0, 60)}`);
}
await navegador.close();
process.exit(fallos ? 1 : 0);
