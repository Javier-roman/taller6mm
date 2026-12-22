/*! Cargador del configurador Taller6mm (El Banco), protocolo v1. Sin dependencias; ver docs/banco/embebido.md */
(() => {
  const TAG = 'taller6mm-banco';
  const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
  const script = document.currentScript;
  let base;
  try {
    // Un `<img name="currentScript">` en el HTML de la página suplantaría a `document.currentScript` (DOM clobbering).
    if (!(script instanceof HTMLScriptElement)) return;
    base = new URL(script.src);
  } catch {
    return;
  }
  // Solo https; http únicamente si la página anfitriona es ella misma local (desarrollo). Nunca localhost en producción.
  const dev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && dev && location.protocol === 'http:')) {
    console.warn('Taller6mm: el configurador solo se carga por https');
    return;
  }

  const mount = (el, o = {}) => {
    const attr = (n) => o[n] ?? el.getAttribute(`data-${n}`);
    const socio = attr('socio');
    if (!SLUG.test(socio || '') || el.taller6mmBanco) return null;
    const url = (lang) => {
      const u = new URL('/embed/banco', base.origin);
      u.searchParams.set('socio', socio);
      const plataforma = attr('plataforma');
      if (SLUG.test(plataforma || '')) u.searchParams.set('plataforma', plataforma);
      u.searchParams.set('lang', lang === 'en' ? 'en' : 'es');
      return u.href;
    };
    const f = document.createElement('iframe');
    f.src = url(attr('lang'));
    f.title = attr('title') || 'Configurador de réplicas de airsoft';
    f.loading = 'lazy';
    f.referrerPolicy = 'no-referrer';
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    f.style.cssText = 'width:100%;height:640px;border:0;display:block';
    el.appendChild(f);

    let ready = false;
    // Último mensaje de cada tipo: lo enviado antes de `ready`, o antes de recargar el iframe, sale al estar listo.
    const pending = {};
    const listeners = [];
    const post = (m) => f.contentWindow?.postMessage({ origen: TAG, v: 1, ...m }, base.origin);
    const send = (m) => {
      pending[m.type] = m;
      if (ready) post(m);
    };
    const emit = (type, d) => el.dispatchEvent(new CustomEvent(`taller6mm:${type}`, { detail: d }));
    const hello = () => post({ type: 'hello' });
    f.addEventListener('load', () => {
      ready = false;
      hello();
      setTimeout(() => ready || hello(), 1500);
      setTimeout(() => ready || !f.isConnected || emit('error', { reason: 'no-ready' }), 10000);
    });

    const onMessage = (ev) => {
      const d = ev.data;
      if (ev.origin !== base.origin || ev.source !== f.contentWindow) return;
      if (!d || d.origen !== TAG || d.v !== 1 || typeof d.type !== 'string') return;
      switch (d.type) {
        case 'ready':
          ready = true;
          for (const m of Object.values(pending)) post(m);
          emit('ready', d);
          break;
        case 'resize':
          if (Number.isInteger(d.height) && d.height >= 0 && d.height <= 20000) f.style.height = `${d.height}px`;
          break;
        case 'build-changed':
          pending['set-build'] = { type: 'set-build', build: d.build };
          for (const cb of [...listeners]) {
            try {
              cb(d);
            } catch (e) {
              console.error(e);
            }
          }
          emit(d.type, d);
          break;
        case 'go-to-shop':
        case 'add-to-cart':
          if (typeof d.url === 'string' && d.url.startsWith('https://')) emit(d.type, d);
          break;
      }
    };
    addEventListener('message', onMessage);

    const api = {
      iframe: f,
      onBuildChanged(cb) {
        listeners.push(cb);
        return () => listeners.splice(listeners.indexOf(cb) >>> 0, 1);
      },
      setLocale(lang) {
        if (lang === 'es' || lang === 'en') f.src = url(lang);
      },
      setBuild: (build) => send({ type: 'set-build', build }),
      setTheme: (theme) => send({ type: 'set-theme', theme }),
      destroy() {
        removeEventListener('message', onMessage);
        f.remove();
        el.taller6mmBanco = undefined;
      },
    };
    el.taller6mmBanco = api;
    return api;
  };

  const auto = () => {
    for (const el of document.querySelectorAll('[data-taller6mm-banco]')) mount(el);
  };
  window.Taller6mmBanco = { mount, version: 1 };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
})();
