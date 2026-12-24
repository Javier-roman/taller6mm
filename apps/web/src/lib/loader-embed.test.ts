// Cargador del socio (`public/embed/loader.js`, ADR-0015): corre en la página de OTRO con todos sus permisos, así que se prueba tal
// cual se sirve, en un contexto aparte (`node:vm`) con el DOM mínimo que usa. Sin dependencias nuevas.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test, vi } from 'vitest';

const CODIGO = readFileSync(new URL('../../public/embed/loader.js', import.meta.url), 'utf8');
const BANCO = 'https://banco.example';
const TAG = { origen: 'taller6mm-banco', v: 1 };

interface Enviado {
  m: Record<string, unknown>;
  to: string;
}
class Elemento {
  attrs: Record<string, string> = {};
  hijos: Elemento[] = [];
  eventos: { type: string; detail: unknown }[] = [];
  oyentes: Record<string, () => void> = {};
  style: Record<string, string> = {};
  src = '';
  isConnected = true;
  enviados: Enviado[] = [];
  contentWindow = { postMessage: (m: Record<string, unknown>, to: string) => this.enviados.push({ m, to }) };
  taller6mmBanco?: Api | undefined;
  constructor(readonly tagName = 'DIV') {}
  getAttribute(n: string) {
    return this.attrs[n] ?? null;
  }
  setAttribute(n: string, v: string) {
    this.attrs[n] = v;
  }
  appendChild(e: Elemento) {
    this.hijos.push(e);
  }
  addEventListener(t: string, f: () => void) {
    this.oyentes[t] = f;
  }
  dispatchEvent(e: { type: string; detail: unknown }) {
    this.eventos.push(e);
  }
  remove() {
    this.isConnected = false;
  }
}
class ScriptElemento extends Elemento {}
interface Api {
  iframe: Elemento;
  onBuildChanged(cb: (d: unknown) => void): () => void;
  setLocale(l: string): void;
  setBuild(b: unknown): void;
  destroy(): void;
}

function pagina(currentScript?: Elemento) {
  const script = new ScriptElemento('SCRIPT');
  script.src = `${BANCO}/embed/loader.js`;
  const el = new Elemento();
  el.attrs['data-socio'] = 'tienda-ficticia';
  const mensajes: ((e: unknown) => void)[] = [];
  const ventana: Record<string, unknown> = {
    HTMLScriptElement: ScriptElemento,
    URL,
    console: { warn: vi.fn(), error: vi.fn() },
    CustomEvent: class {
      detail: unknown;
      constructor(
        readonly type: string,
        o: { detail: unknown },
      ) {
        this.detail = o.detail;
      }
    },
    location: { hostname: 'tienda-ficticia.example', protocol: 'https:' },
    setTimeout,
    addEventListener: (_t: string, f: (e: unknown) => void) => mensajes.push(f),
    removeEventListener: () => {},
    document: {
      currentScript: currentScript ?? script,
      readyState: 'complete',
      createElement: (t: string) => new Elemento(t.toUpperCase()),
      querySelectorAll: () => [el],
      addEventListener: () => {},
    },
  };
  ventana['window'] = ventana;
  runInNewContext(CODIGO, ventana);
  const iframe = el.hijos[0];
  const recibe = (d: Record<string, unknown>, origin = BANCO, source: unknown = iframe?.contentWindow) => {
    for (const f of mensajes) f({ origin, source, data: { ...TAG, ...d } });
  };
  const carga = () => iframe?.oyentes['load']?.();
  return { el, iframe: iframe as Elemento, recibe, carga, api: el.taller6mmBanco as Api };
}
const tipos = (e: Elemento) => e.enviados.map((x) => x.m['type']);

describe('cargador del socio', () => {
  test('crea el iframe del origen del script, aislado, y saluda solo a ese origen', () => {
    const { iframe, carga } = pagina();
    expect(iframe.src).toBe(`${BANCO}/embed/banco?socio=tienda-ficticia&lang=es`);
    expect(iframe.attrs['sandbox']).toBe('allow-scripts allow-same-origin');
    carga();
    expect(iframe.enviados).toEqual([{ m: { ...TAG, type: 'hello' }, to: BANCO }]);
  });

  test('un <img name="currentScript"> en la página (HTML de una reseña) no puede cambiar de dónde sale el iframe', () => {
    const img = new Elemento('IMG');
    img.src = 'https://malo.example/x.png';
    expect(pagina(img).el.hijos).toHaveLength(0);
  });

  test('ignora mensajes de otro origen o de otra ventana', () => {
    const { el, recibe } = pagina();
    recibe({ type: 'ready' }, 'https://malo.example');
    recibe({ type: 'ready' }, BANCO, {});
    expect(el.eventos).toHaveLength(0);
    recibe({ type: 'ready' });
    expect(el.eventos.map((e) => e.type)).toEqual(['taller6mm:ready']);
  });

  test('`setBuild` antes de `ready` (la tienda restaura un montaje guardado) no se pierde', () => {
    const { api, iframe, carga, recibe } = pagina();
    api.setBuild({ guardado: 1 });
    api.setBuild({ guardado: 2 });
    expect(iframe.enviados).toHaveLength(0);
    carga();
    recibe({ type: 'ready' });
    expect(iframe.enviados.slice(1)).toEqual([{ m: { ...TAG, type: 'set-build', build: { guardado: 2 } }, to: BANCO }]);
  });

  test('al cambiar de idioma (recarga) se reenvía el último montaje conocido', () => {
    const { api, iframe, carga, recibe } = pagina();
    carga();
    recibe({ type: 'ready' });
    recibe({ type: 'build-changed', build: { actual: 1 } });
    api.setLocale('en');
    carga();
    recibe({ type: 'ready' });
    expect(tipos(iframe)).toEqual(['hello', 'hello', 'set-build']);
    expect(iframe.enviados.at(-1)?.m['build']).toEqual({ actual: 1 });
  });

  test('darse de baja dentro del propio aviso no se salta a los demás oyentes', () => {
    const { api, recibe } = pagina();
    const vistos: string[] = [];
    const baja = api.onBuildChanged(() => {
      vistos.push('uno');
      baja();
    });
    api.onBuildChanged(() => vistos.push('dos'));
    recibe({ type: 'build-changed', build: {} });
    expect(vistos).toEqual(['uno', 'dos']);
  });

  test('si el Banco no responde (caído, socio de baja, CSP), la tienda recibe un `error` y puede ocultar el hueco', () => {
    vi.useFakeTimers();
    try {
      const { el, carga } = pagina();
      carga();
      vi.advanceTimersByTime(20_000);
      expect(el.eventos.map((e) => e.type)).toEqual(['taller6mm:error']);

      const sano = pagina();
      sano.carga();
      sano.recibe({ type: 'ready' });
      const quitado = pagina();
      quitado.carga();
      quitado.api.destroy();
      vi.advanceTimersByTime(20_000);
      expect(sano.el.eventos.map((e) => e.type)).toEqual(['taller6mm:ready']);
      expect(quitado.el.eventos).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
