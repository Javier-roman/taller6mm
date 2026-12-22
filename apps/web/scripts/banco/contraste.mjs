#!/usr/bin/env node
// Contraste real del texto impreso sobre la escena: axe no sabe medir sobre imágenes. Fotografía el fondo sin el texto y compara
// el color de cada texto con el percentil 90 de luminosidad que tiene detrás (el peor caso realista para texto claro).
// Uso, con la web en marcha: node scripts/banco/contraste.mjs [estado,estado…]   (sale con 1 si algo baja de 4,5:1)
import { chromium } from '@playwright/test';

const estados = (process.argv[2] ?? 'principal,luz,ranura,no-encaja,no-se,adaptador,lista,vacio,error,cargando').split(
  ',',
);
const base = process.env.TALLER6MM_WEB ?? 'http://127.0.0.1:4321';
const navegador = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
const pagina = await navegador.newPage({ viewport: { width: 1440, height: 900 } });
let fallos = 0;
for (const pedido of estados) {
  const [estado, luz] =
    pedido === 'luz' ? ['', true] : pedido.endsWith('+luz') ? [pedido.slice(0, -4), true] : [pedido, false];
  await pagina.goto('about:blank');
  await pagina.goto(`${base}/demo/banco${estado && estado !== 'principal' ? `?estado=${estado}` : ''}`);
  await pagina.waitForTimeout(2200);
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
      if (e.closest(':disabled, [aria-disabled="true"]')) continue; // los controles inactivos quedan fuera de WCAG 1.4.3
      const r = document.createRange();
      r.selectNodeContents(w.currentNode);
      const b = r.getBoundingClientRect();
      if (b.width < 2 || b.bottom > innerHeight || b.top < 0) continue;
      out.push({ t, color: getComputedStyle(e).color, x: b.x, y: b.y, w: b.width, h: b.height });
    }
    return out;
  });
  const estilo = await pagina.addStyleTag({
    content:
      '[data-banco] *{color:transparent!important;text-decoration-color:transparent!important}astro-dev-toolbar{display:none}',
  });
  await pagina.waitForTimeout(300);
  const png = (await pagina.screenshot()).toString('base64');
  await estilo.evaluate((e) => e.remove());
  const medidos = await pagina.evaluate(
    async ([datos, lista]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${datos}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true });
      const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const lum = (r, g, b) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
      const color = (s) => {
        c.fillStyle = s;
        c.fillRect(0, 0, 1, 1);
        return lum(...c.getImageData(0, 0, 1, 1).data);
      };
      return lista.map((q) => {
        const texto = color(q.color);
        c.drawImage(img, 0, 0);
        const d = c.getImageData(q.x, q.y, Math.ceil(q.w), Math.ceil(q.h)).data;
        const ls = [];
        for (let i = 0; i < d.length; i += 4) ls.push(lum(d[i], d[i + 1], d[i + 2]));
        ls.sort((a, b) => a - b);
        const k = (f) => (Math.max(texto, f) + 0.05) / (Math.min(texto, f) + 0.05);
        return { t: q.t, k: Math.min(k(ls[Math.floor(ls.length * 0.9)]), k(ls[Math.floor(ls.length * 0.1)])) };
      });
    },
    [png, textos],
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
