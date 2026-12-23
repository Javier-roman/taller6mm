// Estados del Banco con la SOPMOD M4 de la semilla real, para capturarlos y medir su contraste. Se llega a cada uno pulsando, como
// un cliente: no hay atajos en la página.
const ranura = (p, clave) => p.locator(`[data-foco="ranura:${clave}"]`).click();
const pieza = async (p, slug) => {
  const boton = p.locator(`[data-foco="pieza:${slug}"]`);
  for (let i = 0; i < 4 && (await boton.count()) === 0; i++)
    await p.getByRole('button', { name: /^Ver otras/ }).click();
  await boton.click();
};
const cerrar = (p) => p.getByRole('button', { name: 'Cerrar' }).click();
const montar = async (p, clave, slug, boton) => {
  await ranura(p, clave);
  await pieza(p, slug);
  if (boton) await p.getByRole('button', { name: boton }).click();
  await cerrar(p);
};
const TM = 'tokyo-marui-';

const PASOS = {
  'real-elegir': null,
  'real-sin-piezas': async () => {},
  'real-ranura': (p) => ranura(p, 'rail.top'),
  'real-encaja': async (p) => {
    await ranura(p, 'rail.top');
    await pieza(p, `${TM}mtd-dot-sight`);
  },
  'real-adaptador': async (p) => {
    await ranura(p, 'magazine');
    await pieza(p, `${TM}twin-drum-magazine`);
  },
  'real-no-encaja': async (p) => {
    await ranura(p, 'muzzle');
    await pieza(p, `${TM}tactical-silencer-black`);
  },
  'real-no-se': async (p) => {
    await ranura(p, 'rail.top');
    await pieza(p, 'holosun-hs515cm');
  },
  'real-montada': async (p) => {
    await montar(p, 'rail.top', `${TM}mtd-dot-sight`);
    await montar(p, 'muzzle', `${TM}pro-silencer-short`);
    await montar(p, 'rail.bottom', `${TM}short-foregrip`);
    await montar(p, 'rail.side.r', `${TM}cq-flash`);
    await montar(p, 'stock', `${TM}vltor-emod-stock`);
    await montar(p, 'magazine', `${TM}twin-drum-magazine`, 'Montar con el adaptador');
  },
  'real-luz': async (p) => {
    await PASOS['real-montada'](p);
    await p.getByRole('button', { name: 'Más luz' }).click();
  },
  'real-lista': async (p) => {
    await PASOS['real-montada'](p);
    await p.getByRole('button', { name: 'Ver como lista' }).click();
  },
  'real-sin-datos': async (p) => {
    await p.getByRole('button', { name: 'Cambiar de réplica' }).click();
    await p.getByLabel('Réplica', { exact: true }).selectOption({ index: 1 });
    await p.getByRole('button', { name: 'Sacarla de la caja' }).click();
  },
};
// Las otras réplicas con ranuras no tienen esquema: se ven como lista.
const PLATAFORMAS = { 'real-ak': 'ak-tacticos', 'real-hicapa': 'hi-capa', 'real-glock': 'glock-17' };
export const ESTADOS_REAL = [...Object.keys(PASOS), ...Object.keys(PLATAFORMAS)];

export async function abrirReal(pagina, base, estado) {
  await pagina.goto('about:blank');
  await pagina.goto(`${base}/embed/banco?socio=tienda-demo&plataforma=${PLATAFORMAS[estado] ?? 'm4a1'}`, {
    waitUntil: 'load',
  });
  const sacar = pagina.getByRole('button', { name: 'Sacarla de la caja' });
  await sacar.waitFor();
  if (PASOS[estado] !== null) {
    await sacar.click();
    await PASOS[estado]?.(pagina);
  }
  await pagina.mouse.move(5, 5);
  await pagina.waitForTimeout(1500);
}
