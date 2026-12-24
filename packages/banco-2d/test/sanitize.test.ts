import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sanitizeSvgFragment } from '../src/sanitize.ts';
import { infracciones } from './helpers.ts';

const opts = { idPrefix: 'x-' };

describe('sanitizeSvgFragment', () => {
  it('acepta un fragmento limpio y lo re-serializa con ids con prefijo', () => {
    const r = sanitizeSvgFragment(
      '<svg viewBox="0 0 10 20" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path d="M0 0 L10 10 Z" fill="url(#a)" stroke="#000" stroke-width="1.5"/></svg>',
      opts,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.viewBox).toEqual([0, 0, 10, 20]);
    expect(r.markup).toContain('id="x-a"');
    expect(r.markup).toContain('fill="url(#x-a)"');
    expect(r.markup).not.toContain('xmlns');
  });

  it('sin <svg> raíz asume un marco 0 0 100 100', () => {
    const r = sanitizeSvgFragment('<rect x="1" y="1" width="5" height="5"/>', opts);
    expect(r).toMatchObject({ ok: true, viewBox: [0, 0, 100, 100] });
  });

  const rechazos: [string, string][] = [
    ['script', '<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>'],
    ['foreignObject', '<svg viewBox="0 0 1 1"><foreignObject><div/></foreignObject></svg>'],
    ['on* en minúsculas', '<svg viewBox="0 0 1 1"><rect width="1" height="1" onload="x()"/></svg>'],
    ['on* con mayúsculas', '<svg viewBox="0 0 1 1"><rect width="1" height="1" OnClick="x()"/></svg>'],
    ['href externo', '<svg viewBox="0 0 1 1"><use href="https://e.example/a.svg#x"/></svg>'],
    ['use local', '<svg viewBox="0 0 1 1"><use href="#a"/></svg>'],
    ['a con javascript', '<svg viewBox="0 0 1 1"><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>'],
    ['image', '<svg viewBox="0 0 1 1"><image href="data:image/png;base64,AA"/></svg>'],
    ['style (elemento)', '<svg viewBox="0 0 1 1"><style>rect{fill:url(http://e/x)}</style></svg>'],
    ['style (atributo)', '<svg viewBox="0 0 1 1"><rect width="1" height="1" style="fill:red"/></svg>'],
    ['url externa', '<svg viewBox="0 0 1 1"><rect width="1" height="1" fill="url(https://e.example/x)"/></svg>'],
    [
      'url con protocolo relativo',
      '<svg viewBox="0 0 1 1"><rect width="1" height="1" fill="url(//e.example/x)"/></svg>',
    ],
    ['url local sin definir', '<svg viewBox="0 0 1 1"><rect width="1" height="1" fill="url(#nada)"/></svg>'],
    ['comentario', '<svg viewBox="0 0 1 1"><!-- x --><rect width="1" height="1"/></svg>'],
    ['CDATA', '<svg viewBox="0 0 1 1"><![CDATA[x]]></svg>'],
    [
      'DOCTYPE con entidad',
      '<!DOCTYPE svg [<!ENTITY a "b">]><svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>',
    ],
    ['instrucción de proceso', '<?xml version="1.0"?><svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>'],
    ['entidad en atributo', '<svg viewBox="0 0 1 1"><rect width="1" height="1" fill="&#x23;fff"/></svg>'],
    ['animate', '<svg viewBox="0 0 1 1"><rect width="1" height="1"><animate attributeName="x" to="2"/></rect></svg>'],
    ['set', '<svg viewBox="0 0 1 1"><rect width="1" height="1"><set attributeName="onclick" to="x()"/></rect></svg>'],
    ['texto suelto', '<svg viewBox="0 0 1 1">hola<rect width="1" height="1"/></svg>'],
    ['trazo con letras raras', '<svg viewBox="0 0 1 1"><path d="M0 0 javascript"/></svg>'],
    ['transformación rara', '<svg viewBox="0 0 1 1"><g transform="foo(1)"><rect width="1" height="1"/></g></svg>'],
    ['svg anidado', '<svg viewBox="0 0 1 1"><svg viewBox="0 0 1 1"/></svg>'],
    ['atributo repetido', '<svg viewBox="0 0 1 1"><rect width="1" width="2"/></svg>'],
    ['viewBox negativo', '<svg viewBox="0 0 -1 1"><rect width="1" height="1"/></svg>'],
    ['etiqueta sin cerrar', '<svg viewBox="0 0 1 1"><rect width="1" height="1">'],
    ['on* en el <svg> raíz', '<svg viewBox="0 0 1 1" onload="x()"><rect width="1" height="1"/></svg>'],
    ['style en el <svg> raíz', '<svg viewBox="0 0 1 1" style="fill:red"><rect width="1" height="1"/></svg>'],
    [
      'href externo en el <svg> raíz',
      '<svg viewBox="0 0 1 1" href="https://e.example/x"><rect width="1" height="1"/></svg>',
    ],
    ['elemento dentro de title', '<svg viewBox="0 0 1 1"><title><rect width="1" height="1"/></title></svg>'],
    ['elemento dentro de desc', '<svg viewBox="0 0 1 1"><desc>a<g/></desc><rect width="1" height="1"/></svg>'],
    ['svg anidado en profundidad', '<svg viewBox="0 0 1 1"><g><svg><rect width="1" height="1"/></svg></g></svg>'],
    ['svg suelto dentro de un grupo', '<g><svg><rect width="1" height="1"/></svg></g>'],
    ['número desmedido', '<rect width="100001" height="1"/>'],
    ['número desmedido con exponente', '<rect width="1e99" height="1"/>'],
    ['número desmedido en d', '<path d="M0 0 L9e9 1"/>'],
    ['número desmedido en points', '<polygon points="0,0 1,1 -200000,3"/>'],
    ['número desmedido en transform', '<g transform="scale(1e9)"><rect width="1" height="1"/></g>'],
    ['transform sin paréntesis', '<g transform="scale 2"><rect width="1" height="1"/></g>'],
    ['número mal formado en d', '<path d="M0 0 L1e 1"/>'],
    ['id duplicado', '<g id="a"/><g id="a"/><rect width="1" height="1"/>'],
    [
      'ciclo de href entre degradados',
      '<defs><linearGradient id="a" href="#b"/><linearGradient id="b" href="#a"/></defs><rect width="1" height="1" fill="url(#a)"/>',
    ],
    ['degradado que se referencia a sí mismo', '<linearGradient id="a" xlink:href="#a"/>'],
    [
      'recorte que se recorta a sí mismo',
      '<clipPath id="a"><rect width="1" height="1" clip-path="url(#a)"/></clipPath>',
    ],
    ['relleno que apunta a un recorte', '<clipPath id="a"><g/></clipPath><rect width="1" height="1" fill="url(#a)"/>'],
    ['marca bidi en title', '<svg viewBox="0 0 1 1"><title>a\u202Eb</title><rect width="1" height="1"/></svg>'],
    ['aislante bidi', '<svg viewBox="0 0 1 1"><desc>\u2066a</desc><rect width="1" height="1"/></svg>'],
    ['ancho cero', '<svg viewBox="0 0 1 1"><title>a\u200Bb</title><rect width="1" height="1"/></svg>'],
    ['sustituto suelto', '<svg viewBox="0 0 1 1"><title>\uD83D</title><rect width="1" height="1"/></svg>'],
    ['id __proto__', '<g id="__proto__"/><rect width="1" height="1"/>'],
    ['entidad con nombre heredado', '<svg viewBox="0 0 1 1"><title>&at;</title><rect width="1" height="1"/></svg>'],
    ['vacío', ''],
  ];
  it.each(rechazos)('rechaza: %s', (_n, src) => {
    expect(sanitizeSvgFragment(src, opts).ok).toBe(false);
  });

  it('rechaza lo que no es texto, lo demasiado grande y lo demasiado profundo', () => {
    expect(sanitizeSvgFragment(null, opts).ok).toBe(false);
    expect(sanitizeSvgFragment(42, opts).ok).toBe(false);
    expect(sanitizeSvgFragment(`<g>${'<rect width="1" height="1"/>'.repeat(2000)}</g>`, opts).ok).toBe(false);
    expect(sanitizeSvgFragment('<g>'.repeat(30) + '</g>'.repeat(30), opts).ok).toBe(false);
    expect(sanitizeSvgFragment('<rect width="1" height="1"/>', { idPrefix: 'x-', maxLength: 5 }).ok).toBe(false);
  });

  it('admite un par sustituto completo, ids con nombre de propiedad heredada y cadenas de href sin ciclo', () => {
    const r = sanitizeSvgFragment(
      '<svg viewBox="0 0 9 9"><title>\u{1F527} ok</title><defs><linearGradient id="constructor"><stop offset="50%"/></linearGradient><linearGradient id="b" href="#constructor"/></defs><path d="M0,0a1 1 0 01 2-3.5.5Z" fill="url(#b)" transform="translate(1 2) rotate(-4.5)"/></svg>',
      opts,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.markup).toContain('href="#x-constructor"');
  });

  it('propiedad: ningún número de la salida pasa del máximo', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (n) => {
        const r = sanitizeSvgFragment(`<rect width="${n}" height="1"/>`, opts);
        if (r.ok) expect(Math.abs(n)).toBeLessThanOrEqual(100_000);
      }),
    );
  });

  it('descarta atributos inofensivos desconocidos y los cuenta', () => {
    const r = sanitizeSvgFragment('<rect width="1" height="1" class="a" data-x="1" tabindex="0"/>', opts);
    expect(r).toMatchObject({ ok: true, descartados: 3 });
    if (r.ok) expect(r.markup).toBe('<rect width="1" height="1"/>');
  });

  it('propiedad: ninguna entrada hostil deja elementos o atributos prohibidos en la salida', () => {
    const trozos = fc.oneof(
      fc.constantFrom(
        '<script>x</script>',
        '<foreignObject>',
        '<svg onload="x">',
        '<use href="http://e/x">',
        '<image href="data:,">',
        '<a href="javascript:x">',
        '<style>',
        '<rect style="x"/>',
        '<rect fill="url(http://e/x)"/>',
        '<!-- c -->',
        '<![CDATA[x]]>',
        '<?x?>',
        '<!DOCTYPE x>',
        '<animate/>',
        '<set/>',
        '<rect width="1" height="1"/>',
        '<g>',
        '</g>',
        '<path d="M0 0 L1 1"/>',
        '<linearGradient id="a"><stop offset="0"/></linearGradient>',
        '<rect fill="url(#a)"/>',
        '&lt;',
        '"',
        '>',
        '<',
      ),
      fc.string({ maxLength: 12 }),
    );
    fc.assert(
      fc.property(fc.array(trozos, { maxLength: 12 }), fc.boolean(), (partes, conRaiz) => {
        const cuerpo = partes.join('');
        const src = conRaiz ? `<svg viewBox="0 0 10 10">${cuerpo}</svg>` : cuerpo;
        const r = sanitizeSvgFragment(src, opts);
        if (r.ok) {
          expect(infracciones(`<svg>${r.markup}</svg>`).filter((x) => !x.startsWith('elemento fuera'))).toEqual([]);
        }
      }),
      { numRuns: 400 },
    );
  });
});
