// Las tres variantes de distribución. Cada una devuelve { index, 'no-encaja', 'no-se', embed, tienda }.
import { varianteA } from './var-a.mjs';
import { varianteB } from './var-b.mjs';
import { varianteC } from './var-c.mjs';
import { tiendaHtml } from './tienda.mjs';

export const variantes = {
  a: (u) => ({ ...varianteA(u), tienda: tiendaHtml(u, 'a') }),
  b: (u) => ({ ...varianteB(u), tienda: tiendaHtml(u, 'b') }),
  c: (u) => ({ ...varianteC(u), tienda: tiendaHtml(u, 'c') }),
};
