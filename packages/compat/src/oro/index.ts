// GENERADO a partir de los JSON de esta carpeta (un import por caso: el motor no lee disco ni siquiera en los tests).
// Al añadir un caso, añade aquí su línea. El test comprueba que no falta ninguno.
import type { TNode, TSpec } from '../engine/testkit.ts';

import ak_a2 from './ak-a2.json' with { type: 'json' };
import ak_b1 from './ak-b1.json' with { type: 'json' };
import ak_b2 from './ak-b2.json' with { type: 'json' };
import ak_b3 from './ak-b3.json' with { type: 'json' };
import ak_b4 from './ak-b4.json' with { type: 'json' };
import ak_b5 from './ak-b5.json' with { type: 'json' };
import ak_b6 from './ak-b6.json' with { type: 'json' };
import ak_c1 from './ak-c1.json' with { type: 'json' };
import ak_g3 from './ak-g3.json' with { type: 'json' };
import ak_m5 from './ak-m5.json' with { type: 'json' };
import ak_o3 from './ak-o3.json' with { type: 'json' };
import ak_p4 from './ak-p4.json' with { type: 'json' };
import ak_r1 from './ak-r1.json' with { type: 'json' };
import ak_r5 from './ak-r5.json' with { type: 'json' };
import m4_b1 from './m4-b1.json' with { type: 'json' };
import m4_b3 from './m4-b3.json' with { type: 'json' };
import m4_b5 from './m4-b5.json' with { type: 'json' };
import m4_c2 from './m4-c2.json' with { type: 'json' };
import m4_e3 from './m4-e3.json' with { type: 'json' };
import m4_g1 from './m4-g1.json' with { type: 'json' };
import m4_m2 from './m4-m2.json' with { type: 'json' };
import m4_m5 from './m4-m5.json' with { type: 'json' };
import m4_o1 from './m4-o1.json' with { type: 'json' };
import m4_o2 from './m4-o2.json' with { type: 'json' };
import m4_o3 from './m4-o3.json' with { type: 'json' };
import m4_o4 from './m4-o4.json' with { type: 'json' };
import m4_o5 from './m4-o5.json' with { type: 'json' };
import m4_o7 from './m4-o7.json' with { type: 'json' };
import m4_p3 from './m4-p3.json' with { type: 'json' };
import m4_s3 from './m4-s3.json' with { type: 'json' };

export interface OroCase {
  id: string;
  /** Ids de los casos candidatos de B5 de los que sale (AK-B2, M4-O3…). */
  casos: string;
  titulo: string;
  spec: TSpec;
  root: { platform: string; replica: string };
  nodes: { n: number; parent: number | 'root'; slot: string; part: string }[];
  expected: { n: number; verdict: string; confidence: 'high' | 'medium' | 'low' | null; sourceIncludes?: string }[];
  evidencia: string;
  nota?: string;
}
export type { TNode };

export const ORO: OroCase[] = [
  ak_a2 as unknown as OroCase,
  ak_b1 as unknown as OroCase,
  ak_b2 as unknown as OroCase,
  ak_b3 as unknown as OroCase,
  ak_b4 as unknown as OroCase,
  ak_b5 as unknown as OroCase,
  ak_b6 as unknown as OroCase,
  ak_c1 as unknown as OroCase,
  ak_g3 as unknown as OroCase,
  ak_m5 as unknown as OroCase,
  ak_o3 as unknown as OroCase,
  ak_p4 as unknown as OroCase,
  ak_r1 as unknown as OroCase,
  ak_r5 as unknown as OroCase,
  m4_b1 as unknown as OroCase,
  m4_b3 as unknown as OroCase,
  m4_b5 as unknown as OroCase,
  m4_c2 as unknown as OroCase,
  m4_e3 as unknown as OroCase,
  m4_g1 as unknown as OroCase,
  m4_m2 as unknown as OroCase,
  m4_m5 as unknown as OroCase,
  m4_o1 as unknown as OroCase,
  m4_o2 as unknown as OroCase,
  m4_o3 as unknown as OroCase,
  m4_o4 as unknown as OroCase,
  m4_o5 as unknown as OroCase,
  m4_o7 as unknown as OroCase,
  m4_p3 as unknown as OroCase,
  m4_s3 as unknown as OroCase,
];
