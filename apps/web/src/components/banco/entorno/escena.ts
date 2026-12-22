// Escena 2D del Banco: capas horneadas que se recomponen sobre el fondo, en dos juegos de luz. El juego «plena» va encima del de
// penumbra con una máscara redonda: es el haz del flexo, que sigue a la ranura o a la pieza que se está mirando.
import { type Capa, desplaza, type Luz, type Manifiesto, type Punto } from './geometria';

const LUCES: readonly Luz[] = ['penumbra', 'plena'];
type Par = Record<Luz, HTMLImageElement>;

export interface Escena {
  /** Capa fija (réplica, pieza montada). `null` la retira con un fundido. */
  fija(clave: string, laminas: Partial<Record<Luz, Capa>> | null, orden?: number): void;
  /** Pieza suelta: se mueve entera (con su sombra) hasta `destino`. */
  suelta(clave: string, slug: string, destino: Punto, estado: 'visible' | 'hueco' | 'oculta'): Capa | null;
  quitarSueltas(menos: ReadonlySet<string>): void;
  realza(clave: string | null): void;
  foco(p: Punto | null): void;
  /** Resuelve cuando las imágenes fijas están decodificadas. */
  listas(): Promise<void>;
}

export function crearEscena(
  raiz: HTMLElement,
  manifiesto: Manifiesto,
  url: (archivo: string) => string | null,
): Escena {
  const capas = Object.fromEntries(
    LUCES.map((l) => [l, raiz.querySelector(`[data-capas="${l}"]`) as unknown as HTMLElement]),
  ) as Record<Luz, HTMLElement>;
  const fijas = new Map<string, Par>();
  const sueltas = new Map<string, Par>();
  const pendientes = new Set<Promise<unknown>>();

  const crea = (laminas: Partial<Record<Luz, Capa>>, clase: string): Par | null => {
    const par = {} as Par;
    for (const luz of LUCES) {
      const capa = laminas[luz];
      const src = capa && url(capa.archivo);
      if (!capa || !src) return null;
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.draggable = false;
      img.className = clase;
      const [x, y, w, h] = capa.caja;
      Object.assign(img.style, { left: pct(x), top: pct(y), width: pct(w), height: pct(h) });
      img.src = src;
      par[luz] = img;
    }
    return par;
  };
  const cada = (par: Par, f: (img: HTMLImageElement, luz: Luz) => void) => {
    for (const luz of LUCES) f(par[luz], luz);
  };
  const retira = (par: Par) =>
    cada(par, (img) => {
      img.classList.add('bt-se-va');
      const fuera = () => img.remove();
      img.addEventListener('transitionend', fuera, { once: true });
      setTimeout(fuera, 900);
    });

  return {
    fija(clave, laminas, orden = 1) {
      const actual = fijas.get(clave);
      if (!laminas) {
        if (actual) retira(actual);
        fijas.delete(clave);
        return;
      }
      if (actual) return;
      const par = crea(laminas, 'bt-capa bt-fija bt-entra');
      if (!par) return;
      fijas.set(clave, par);
      cada(par, (img, luz) => {
        img.style.zIndex = String(orden);
        capas[luz].appendChild(img);
        const lista = img.decode().catch(() => undefined);
        pendientes.add(lista);
        void lista.then(() => {
          pendientes.delete(lista);
          requestAnimationFrame(() => img.classList.remove('bt-entra'));
        });
      });
    },
    suelta(clave, slug, destino, estado) {
      const ficha = manifiesto.piezas[slug];
      const laminas = ficha?.suelta;
      const capa = laminas?.penumbra;
      if (!laminas || !capa) return null;
      let par = sueltas.get(clave);
      if (!par) {
        const nuevo = crea(laminas, 'bt-capa bt-suelta bt-entra');
        if (!nuevo) return null;
        // El hueco es la huella de la pieza, no la de su sombra: se recorta al cuerpo.
        const [x, y, w, h] = capa.caja;
        const [a, b, c, d] = capa.cuerpo;
        const huella = [(b - y) / h, (x + w - a - c) / w, (y + h - b - d) / h, (a - x) / w].map(pct).join(' ');
        cada(nuevo, (img) => img.style.setProperty('--huella', `inset(${huella})`));
        par = nuevo;
        sueltas.set(clave, par);
        cada(par, (img, luz) => {
          capas[luz].appendChild(img);
          void img.decode().then(
            () => requestAnimationFrame(() => img.classList.remove('bt-entra')),
            () => undefined,
          );
        });
      }
      const [dx, dy] = desplaza(capa, destino);
      cada(par, (img) => {
        img.classList.remove('bt-se-va');
        img.style.setProperty('--dx', dx.toFixed(5));
        img.style.setProperty('--dy', dy.toFixed(5));
        img.dataset['estado'] = estado;
      });
      return capa;
    },
    quitarSueltas(menos) {
      for (const [k, par] of sueltas) {
        if (menos.has(k)) continue;
        retira(par);
        sueltas.delete(k);
      }
    },
    realza(clave) {
      for (const [k, par] of sueltas) cada(par, (img) => img.classList.toggle('bt-alzada', k === clave));
    },
    foco(p) {
      const [x, y] = p ?? [0.45, 0.4];
      raiz.style.setProperty('--fx', x.toFixed(4));
      raiz.style.setProperty('--fy', y.toFixed(4));
    },
    async listas() {
      await Promise.all([...pendientes]);
    },
  };
}

const pct = (v: number) => `${(v * 100).toFixed(3)}%`;
