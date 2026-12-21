// Reglas de arquitectura del paquete (ADR-0015 §2 y revisión de seguridad): el núcleo no importa de `apps/web`, no toca el
// DOM y no usa las construcciones que Semgrep bloquea en el CI.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const dir = fileURLToPath(new URL('.', import.meta.url));
const fuentes = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
// Sin comentarios: la documentación puede nombrar `window` o `eval`; el código, no.
const leer = (f: string) =>
  readFileSync(`${dir}${f}`, 'utf8')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l))
    .join('\n');

describe('arquitectura de @taller6mm/banco', () => {
  test('hay archivos que comprobar', () => expect(fuentes.length).toBeGreaterThan(5));

  test('no importa de apps/web ni de otros paquetes con E/S', () => {
    for (const f of fuentes) {
      const imports = [...leer(f).matchAll(/from\s+'([^']+)'/g)].map((m) => m[1] ?? '');
      for (const i of imports) {
        expect(i, f).not.toMatch(/apps\/web|@taller6mm\/web|\.\.\//);
        expect(i, f).not.toMatch(/^@taller6mm\/(db|auth|platform|ui|market)/);
      }
    }
  });

  test('sin DOM ni almacenamiento, eval, innerHTML ni RegExp armadas con texto', () => {
    for (const f of fuentes) {
      const src = leer(f);
      expect(src, f).not.toMatch(/\b(document|window|localStorage|sessionStorage|indexedDB)\s*[.[]/);
      expect(src, f).not.toMatch(
        /\beval\s*\(|new Function\s*\(|innerHTML|outerHTML|insertAdjacentHTML|document\.write/,
      );
      expect(src, f).not.toMatch(/new RegExp\s*\(/);
    }
  });
});
