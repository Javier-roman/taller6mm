// Motor de compatibilidad v1 (docs/03 §5, docs/banco/motor.md). TS puro, sin E/S, determinista.
//
// INVARIANTE CENTRAL (ADR-0016 §6, política de «no sé»):
//   · `compatible` exige evidencia positiva y CON FUENTE en cada eslabón; cualquier dato nulo o ausente → `desconocido`.
//   · `incompatible` / `requiere_modificacion` exigen una regla o excepción con fuente.
//   · `compatible_con_adaptador` exige el adaptador con fuente.
//   · Que algo no figure en una lista no lo hace incompatible: es `desconocido`.
// `finish()` lo impone al final como última barrera: un veredicto distinto de `desconocido` sin ninguna fuente no sale.
import type { BuildNode, BuildTree } from '../contract/build-tree.ts';
import type { CatalogSnapshot } from '../contract/catalog-snapshot.ts';
import { overallVerdict, type Verdict, verdictSeverity } from '../verdict.ts';
import {
  type Adapter,
  type Compiled,
  compile,
  type Dimension,
  type Mount,
  type Override,
  type Part,
  type Slot,
} from './compile.ts';
import {
  dedupe,
  dimensionEvidence,
  interfaceEvidence,
  minOf,
  rankOf,
  ruleEvidence,
  weakest,
  weakestSourced,
} from './evidence.ts';
import { classMatches, clean, isRailKey, limit, slotLabel } from './text.ts';
import {
  type AdapterProposal,
  type EmptyRequiredSlot,
  ENGINE_VERSION,
  type EvaluationReport,
  type Evidence,
  type NewSlot,
  type NodeReport,
  type RuleId,
} from './types.ts';

/** Resultado de una regla sobre un nodo. */
interface Check {
  rule: RuleId;
  verdict: Verdict;
  reason: string;
  evidence: Evidence[];
  adapters?: AdapterProposal[];
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const q = (name: string): string => {
  const n = clean(name);
  return n === '' ? 'esta pieza' : `«${n}»`;
};
const upperFirst = (s: string): string => (s === '' ? s : `${s.charAt(0).toUpperCase()}${s.slice(1)}`);

// --- Interfaz y adaptadores (reglas 1 y 7) ------------------------------------------------------------------------

/** Caminos de adaptadores de `from` a `to`, de 1 o 2 saltos, sin repetir pieza ni volver atrás. Orden determinista. */
function adapterPaths(c: Compiled, from: string, to: string): Adapter[][] {
  const paths: Adapter[][] = [];
  for (const a1 of c.adaptersFrom.get(from) ?? []) {
    if (a1.toInterface === to) {
      paths.push([a1]);
      continue;
    }
    if (a1.toInterface === from) continue;
    for (const a2 of c.adaptersFrom.get(a1.toInterface) ?? []) {
      if (a2.toInterface === to && a2.partSlug !== a1.partSlug) paths.push([a1, a2]);
    }
  }
  return paths;
}

function proposalOf(c: Compiled, path: Adapter[], slotIface: string, partIface: string): AdapterProposal {
  const evidence: Evidence[] = path.map((a) => ruleEvidence('adapter', a.partSlug, a));
  const ids = [slotIface, ...path.map((a) => a.toInterface)];
  if (!ids.includes(partIface)) ids.push(partIface);
  for (const id of ids) {
    const i = c.interfaces.get(id);
    if (i) evidence.push(interfaceEvidence(i));
  }
  const unique = dedupe(evidence);
  return {
    parts: path.map((a) => ({ partSlug: a.partSlug, name: clean(c.parts.get(a.partSlug)?.name ?? '') })),
    confidence: minOf(unique) ?? 'low',
    source: (weakestSourced(unique) ?? weakest(unique)) as Evidence,
    evidence: unique,
  };
}

const proposalKey = (p: AdapterProposal): string => p.parts.map((x) => x.partSlug).join('>');
const sortProposals = (list: AdapterProposal[]): AdapterProposal[] =>
  [...list].sort(
    (a, b) =>
      rankOf(b.confidence) - rankOf(a.confidence) ||
      a.parts.length - b.parts.length ||
      cmp(proposalKey(a), proposalKey(b)),
  );

interface Candidate {
  /** 0 compatible · 1 con adaptador · 2 desconocido · 3 incompatible (preferencia entre alternativas). */
  rank: number;
  check: Check;
}

function interfaceCheck(
  c: Compiled,
  build: BuildTree,
  part: Part,
  hostRef: HostRef,
  host: string,
  slotKey: string,
  slots: Slot[],
  mounts: Mount[],
): Check {
  const where = slotLabel(slotKey);
  const cands: Candidate[] = [];
  const allProposals = new Map<string, AdapterProposal>();

  for (const slot of slots) {
    for (const mount of mounts) {
      const slotEv = ruleEvidence('slot', `${slot.owner.slug}:${slot.slotKey}`, slot);
      const mountEv = ruleEvidence('mount', `${mount.partSlug}:${mount.slotClass}`, mount);
      const si = c.interfaces.get(slot.acceptsInterface);
      const pi = c.interfaces.get(mount.requiresInterface);
      if (!si || !pi) {
        cands.push({
          rank: 2,
          check: {
            rule: 'interfaz',
            verdict: 'desconocido',
            reason: `Falta la ficha de la interfaz con la que se monta ${q(part.name)}.`,
            evidence: [],
          },
        });
        continue;
      }
      const sEv = interfaceEvidence(si);
      const pEv = interfaceEvidence(pi);

      if (si.slug === pi.slug) {
        cands.push({
          rank: 0,
          check: {
            rule: 'interfaz',
            verdict: 'compatible',
            reason: `${q(part.name)} encaja en ${where} de ${q(host)}: ambos usan ${q(si.name)}.`,
            evidence: [slotEv, mountEv, sEv],
          },
        });
        continue;
      }

      const eq = c.equivalences.get(`${si.slug}|${pi.slug}`);
      const ex = c.exclusions.get(`${si.slug}|${pi.slug}`);
      if (eq && ex) {
        // Una fuente dice que encaja y otra que no: ninguna de las dos se puede creer hasta aclararlo.
        cands.push({
          rank: 2,
          check: {
            rule: 'interfaz',
            verdict: 'desconocido',
            reason: `Hay datos que se contradicen sobre si ${q(pi.name)} encaja en una ranura ${q(si.name)}: hasta aclararlo no podemos asegurar nada.`,
            evidence: [
              ruleEvidence('equivalence', `${si.slug}>${pi.slug}`, eq),
              ruleEvidence('exclusion', `${si.slug}>${pi.slug}`, ex),
            ],
          },
        });
        continue;
      }
      if (eq) {
        cands.push({
          rank: 0,
          check: {
            rule: 'interfaz',
            verdict: 'compatible',
            reason: `${q(part.name)} encaja en ${where} de ${q(host)}: una ranura ${q(si.name)} acepta piezas de ${q(pi.name)} (equivalencia declarada).`,
            evidence: [slotEv, mountEv, ruleEvidence('equivalence', `${si.slug}>${pi.slug}`, eq), sEv, pEv],
          },
        });
        continue;
      }

      const paths = adapterPaths(c, si.slug, pi.slug).filter((p) => !pathRuledOut(c, build, p, part, slotKey, hostRef));
      if (paths.length > 0) {
        const proposals = sortProposals(paths.map((p) => proposalOf(c, p, si.slug, pi.slug)));
        for (const p of proposals) allProposals.set(proposalKey(p), p);
        const best = proposals[0] as AdapterProposal;
        const names = best.parts.map((x) => q(x.name)).join(' y ');
        cands.push({
          rank: 1,
          check: {
            rule: 'adaptador',
            verdict: 'compatible_con_adaptador',
            reason: `${q(part.name)} necesita ${q(pi.name)} y ${where} de ${q(host)} ofrece ${q(si.name)}: encaja añadiendo ${names}.`,
            evidence: dedupe([slotEv, mountEv, ...best.evidence]),
          },
        });
        continue;
      }

      // Interfaces distintas, sin equivalencia ni adaptador. Que sean normas distintas NO prueba que no encajen (una
      // huella puede llamarse de dos maneras): solo una exclusión declarada con fuente da `incompatible`.
      if (ex) {
        cands.push({
          rank: 3,
          check: {
            rule: 'interfaz',
            verdict: 'incompatible',
            reason: `${q(part.name)} no encaja en ${where} de ${q(host)}: necesita ${q(pi.name)} y la ranura es ${q(si.name)}, y hay una fuente que lo descarta.`,
            evidence: [slotEv, mountEv, ruleEvidence('exclusion', `${si.slug}>${pi.slug}`, ex), sEv, pEv],
          },
        });
      } else {
        cands.push({
          rank: 2,
          check: {
            rule: 'interfaz',
            verdict: 'desconocido',
            reason: `No consta que ${q(pi.name)} encaje en una ranura ${q(si.name)}: no hay dato que lo confirme ni lo descarte.`,
            evidence: [],
          },
        });
      }
    }
  }

  // Alternativas (varias ranuras o varios montajes): gana la mejor; a igual preferencia, la de mayor confianza.
  let best = cands[0] as Candidate;
  for (const cand of cands) {
    if (
      cand.rank < best.rank ||
      (cand.rank === best.rank &&
        rankOf(minOf(cand.check.evidence) ?? 'low') > rankOf(minOf(best.check.evidence) ?? 'low'))
    )
      best = cand;
  }
  const out: Check = { ...best.check };
  if (allProposals.size > 0) out.adapters = sortProposals([...allProposals.values()]);
  return out;
}

// --- Excepciones (regla 5) ----------------------------------------------------------------------------------------

type HostRef = { kind: 'root' } | { kind: 'part'; part: Part };

/**
 * Prioridad de una excepción: primero el destino (pieza anfitriona > réplica > plataforma: lo más cercano a la pieza concreta
 * manda) y, a igual destino, la que fija la ranura. Una de plataforma nunca pisa a una de réplica.
 */
const specificity = (o: Override): number =>
  (o.target.type === 'part' ? 30 : o.target.type === 'replica' ? 20 : 10) + (o.slotKey !== null ? 1 : 0);

const POSITIVE = new Set<Verdict>(['compatible', 'requiere_modificacion']);

/** Excepciones que mandan sobre una pieza en un anfitrión (el grupo más específico). `slotKey: null` = ranura no conocida aún. */
function topOverrides(
  c: Compiled,
  build: BuildTree,
  partSlug: string,
  slotKey: string | null,
  host: HostRef,
): Override[] {
  const matching = (c.overrides.get(partSlug) ?? []).filter((o) => {
    if (o.slotKey !== null && o.slotKey !== slotKey) return false;
    const ofRoot =
      (o.target.type === 'platform' && o.target.slug === build.root.platformSlug) ||
      (o.target.type === 'replica' && o.target.slug === build.root.replicaSlug);
    if (host.kind === 'root') return ofRoot;
    // Una pieza anidada: aplican las excepciones de su anfitriona y, para que montarla sobre un adaptador no sirva de
    // atajo, las exclusiones (`incompatible`) de la réplica o la plataforma.
    return (o.target.type === 'part' && o.target.slug === host.part.slug) || (ofRoot && o.verdict === 'incompatible');
  });
  const top = Math.max(...matching.map(specificity));
  return matching.filter((o) => specificity(o) === top);
}

const NEGATIVE = new Set<Verdict>(['incompatible', 'requiere_modificacion']);

/**
 * ¿Algún eslabón del camino está descartado por una excepción con fuente? Proponer un adaptador que el propio catálogo dice que no
 * va en esta réplica (o en el que la pieza no va) sería recomendar una compra que sabemos mala.
 */
function pathRuledOut(
  c: Compiled,
  build: BuildTree,
  path: Adapter[],
  part: Part,
  slotKey: string,
  host: HostRef,
): boolean {
  let at = host;
  let key: string | null = slotKey;
  for (const slug of [...path.map((a) => a.partSlug), part.slug]) {
    if (topOverrides(c, build, slug, key, at).some((o) => NEGATIVE.has(o.verdict))) return true;
    const next = c.parts.get(slug);
    if (!next) return true;
    at = { kind: 'part', part: next };
    key = null;
  }
  return false;
}

function overrideCheck(c: Compiled, build: BuildTree, part: Part, slotKey: string, host: HostRef): Check | null {
  const group = topOverrides(c, build, part.slug, slotKey, host);
  if (group.length === 0) return null;
  const evidence = group.map((o) => ruleEvidence('override', `${o.partSlug}>${o.target.slug}`, o));
  const first = group[0] as Override;
  if (new Set(group.map((o) => o.verdict)).size > 1)
    return {
      rule: 'excepcion',
      verdict: 'desconocido',
      reason: `Hay datos que se contradicen sobre ${q(part.name)} aquí: hasta aclararlo no podemos asegurar nada.`,
      evidence,
    };
  // Una excepción «con adaptador» no nombra la pieza: sin adaptador con fuente no hay veredicto de adaptador.
  if (first.verdict === 'compatible_con_adaptador')
    return {
      rule: 'excepcion',
      verdict: 'desconocido',
      reason: `Se sabe que ${q(part.name)} necesita un adaptador, pero no cuál: no podemos proponerlo.`,
      evidence,
    };
  // Una excepción positiva sin ranura no dice dónde vale: faltaría el eslabón «esta pieza va en esta ranura».
  if (POSITIVE.has(first.verdict) && first.slotKey === null)
    return {
      rule: 'excepcion',
      verdict: 'desconocido',
      reason: `Hay un dato sobre ${q(part.name)}, pero no dice en qué posición vale: no podemos aplicarlo aquí.`,
      evidence,
    };
  return { rule: 'excepcion', verdict: first.verdict, reason: limit(first.reason), evidence };
}

// --- Geometría (regla 2) -----------------------------------------------------------------------------------------

const FITS = 'fits.';
/** Nombre de una medida para una frase; las que no conocemos salen como «una medida» (nunca la clave técnica). */
const MEASURE_LABELS: Readonly<Record<string, string>> = {
  barrel_outer_diameter: 'el diámetro exterior del cañón',
  barrel_diameter: 'el diámetro del cañón',
  barrel_length: 'la longitud del cañón',
};

function rangeOf(d: Dimension): [number, number] | null {
  const lo = d.min ?? d.value;
  const hi = d.max ?? d.value;
  if (lo === null || hi === null || lo > hi) return null;
  // El valor nominal fuera de su propio rango es un dato roto: no se usa (con un rango invertido salía `compatible`).
  return d.value !== null && (d.value < lo || d.value > hi) ? null : [lo, hi];
}

function geometryCheck(c: Compiled, part: Part, host: HostRef, hostName: string, replicaSlug: string): Check | null {
  const reqs = (c.dimensions.get(`part|${part.slug}`) ?? []).filter((d) => d.key.startsWith(FITS));
  if (reqs.length === 0) return null;
  const hostDims = c.dimensions.get(host.kind === 'root' ? `replica|${replicaSlug}` : `part|${host.part.slug}`) ?? [];
  const checks: Check[] = [];
  for (const req of [...reqs].sort((a, b) => cmp(a.key, b.key))) {
    const key = req.key.slice(FITS.length);
    const label = Object.hasOwn(MEASURE_LABELS, key) ? (MEASURE_LABELS[key] as string) : 'una medida';
    const reqRange = req.status === 'pending' ? null : rangeOf(req);
    const candidates = hostDims.filter((d) => d.key === key);
    const hostDim = candidates.length === 1 ? (candidates[0] as Dimension) : null;
    const hostRange = hostDim && hostDim.status !== 'pending' ? rangeOf(hostDim) : null;
    if (reqRange === null || hostDim === null || hostRange === null) {
      const who = reqRange === null ? q(part.name) : q(hostName);
      checks.push({
        rule: 'geometria',
        verdict: 'desconocido',
        reason: `Falta ${label} de ${who}: sin ese dato no se puede comprobar que quepa.`,
        evidence: [],
      });
      continue;
    }
    if (req.unit !== hostDim.unit) {
      checks.push({
        rule: 'geometria',
        verdict: 'desconocido',
        reason: `Las medidas de ${label} de ${q(part.name)} y de ${q(hostName)} están en unidades distintas.`,
        evidence: [],
      });
      continue;
    }
    const evidence = [dimensionEvidence(req), dimensionEvidence(hostDim)];
    const [lo, hi] = reqRange;
    const [hl, hh] = hostRange;
    if (hl >= lo && hh <= hi)
      checks.push({
        rule: 'geometria',
        verdict: 'compatible',
        reason: `${upperFirst(label)} de ${q(hostName)} está dentro de lo que admite ${q(part.name)}.`,
        evidence,
      });
    else if (hh < lo || hl > hi)
      checks.push({
        rule: 'geometria',
        verdict: 'incompatible',
        reason: `${upperFirst(label)} de ${q(hostName)} queda fuera de lo que admite ${q(part.name)}.`,
        evidence,
      });
    else
      checks.push({
        rule: 'geometria',
        verdict: 'desconocido',
        reason: `${upperFirst(label)} de ${q(hostName)} solo entra en parte de lo que admite ${q(part.name)}: no se puede asegurar.`,
        evidence,
      });
  }
  let worst = checks[0] as Check;
  for (const k of checks) if (verdictSeverity(k.verdict) > verdictSeverity(worst.verdict)) worst = k;
  if (worst.verdict !== 'compatible') return worst;
  return {
    rule: 'geometria',
    verdict: 'compatible',
    reason: checks.map((k) => k.reason).join(' '),
    evidence: dedupe(checks.flatMap((k) => k.evidence)),
  };
}

// --- Ranura y raíl (regla 3) -------------------------------------------------------------------------------------

function footprintOf(c: Compiled, partSlug: string, slotKey: string): { slots: number; mount: Mount } | null {
  const ms = (c.mounts.get(partSlug) ?? []).filter((m) => classMatches(m.slotClass, slotKey));
  const known = ms.filter((m) => m.railFootprintSlots !== null);
  const first = known[0];
  if (!first || known.length !== ms.length) return null;
  const n = first.railFootprintSlots as number;
  return known.every((m) => m.railFootprintSlots === n) ? { slots: n, mount: first } : null;
}

function occupancyCheck(c: Compiled, node: BuildNode, part: Part, slots: Slot[], siblings: BuildNode[]): Check | null {
  const others = siblings.filter((s) => s.id !== node.id);
  if (others.length === 0) return null;

  if (slots.length > 0 && slots.every((s) => s.cardinality === 'one'))
    return {
      rule: 'ranura',
      verdict: 'incompatible',
      reason: `${upperFirst(slotLabel(node.slotKey))} solo admite una pieza y ya hay otra montada.`,
      evidence: slots.map((s) => ruleEvidence('slot', `${s.owner.slug}:${s.slotKey}`, s)),
    };

  // Sin ranura descrita (la pieza entró por una excepción) o con filas que discrepan no se sabe cuántas piezas admite.
  if (slots.length === 0 || slots.some((s) => s.cardinality === 'one'))
    return {
      rule: 'ranura',
      verdict: 'desconocido',
      reason: `No sabemos si ${slotLabel(node.slotKey)} admite más de una pieza a la vez.`,
      evidence: [],
    };

  if (!isRailKey(node.slotKey)) return null;

  // Ocupación de raíl en índices de ranura. La base no guarda cuántas ranuras tiene el raíl ni dónde está el 0: solo se
  // detecta el solape entre piezas hermanas y solo si se conocen las dos huellas y las dos posiciones.
  const mine = footprintOf(c, part.slug, node.slotKey);
  const myIdx = node.placement?.railSlotIndex;
  let unknown = false;
  const evidence: Evidence[] = [];
  if (mine) evidence.push(ruleEvidence('mount', `${part.slug}:${mine.mount.slotClass}`, mine.mount));
  for (const o of [...others].sort((a, b) => cmp(a.id, b.id))) {
    const theirs = footprintOf(c, o.partSlug, o.slotKey);
    const idx = o.placement?.railSlotIndex;
    if (!mine || !theirs || myIdx === undefined || idx === undefined) {
      unknown = true;
      continue;
    }
    evidence.push(ruleEvidence('mount', `${o.partSlug}:${theirs.mount.slotClass}`, theirs.mount));
    if (myIdx <= idx + theirs.slots - 1 && idx <= myIdx + mine.slots - 1)
      return {
        rule: 'raíl',
        verdict: 'incompatible',
        reason: `${q(part.name)} ocupa el mismo tramo del raíl que ${q(c.parts.get(o.partSlug)?.name ?? '')}.`,
        evidence: dedupe(evidence),
      };
  }
  if (unknown)
    return {
      rule: 'raíl',
      verdict: 'desconocido',
      reason: 'Falta la posición o el tamaño en el raíl de alguna pieza vecina: no se puede comprobar que no se pisen.',
      evidence: [],
    };
  return {
    rule: 'raíl',
    verdict: 'compatible',
    reason: 'No se solapa con las demás piezas del raíl.',
    evidence: dedupe(evidence),
  };
}

// --- Ensamblado del informe de un nodo ----------------------------------------------------------------------------

function newSlotsOf(c: Compiled, partSlug: string): NewSlot[] {
  const byKey = c.slots.get(`part|${partSlug}`);
  if (!byKey) return [];
  return [...byKey.keys()].sort(cmp).map((slotKey) => {
    const rows = byKey.get(slotKey) as Slot[];
    return {
      slotKey,
      accepts: rows
        .map((r) => clean(c.interfaces.get(r.acceptsInterface)?.name ?? ''))
        .filter(Boolean)
        .join(' / '),
      cardinality: rows.every((r) => r.cardinality === 'one') ? 'one' : 'many',
      required: rows.some((r) => r.required),
    };
  });
}

function finish(c: Compiled, node: BuildNode, checks: Check[], adapters: AdapterProposal[]): NodeReport {
  let decisive = checks[0] as Check;
  for (const k of checks) if (verdictSeverity(k.verdict) > verdictSeverity(decisive.verdict)) decisive = k;
  const allGood = checks.every((k) => verdictSeverity(k.verdict) <= 1);

  let verdict: Verdict = decisive.verdict;
  let reason = decisive.reason;
  // Los hechos usados: todos si el nodo encaja; si no, los de la regla que decide.
  let used = allGood ? dedupe(checks.flatMap((k) => k.evidence)) : dedupe(decisive.evidence);
  if (allGood && checks.length > 1) reason = checks.map((k) => k.reason).join(' ');
  // Última barrera de la política de «no sé»: sin ninguna fuente real no hay veredicto distinto de `desconocido`.
  const sourced = used.some((e) => e.fact !== 'interface' && e.sources.length > 0);
  if (verdict !== 'desconocido' && !sourced) {
    verdict = 'desconocido';
    reason = 'No hay ninguna fuente que respalde un veredicto para esta pieza.';
    used = [];
  }
  const source = weakestSourced(used);
  return {
    nodeId: node.id,
    partSlug: node.partSlug,
    verdict,
    reason: limit(reason),
    confidence: verdict === 'desconocido' ? null : minOf(used),
    source: verdict === 'desconocido' ? null : source,
    evidence: used,
    adapters,
    newSlots: newSlotsOf(c, node.partSlug),
    rules: [...new Set(checks.map((k) => k.rule))],
    demo: used.some((e) => e.isDemo),
  };
}

function unknownReport(c: Compiled, node: BuildNode, reason: string): NodeReport {
  return {
    nodeId: node.id,
    partSlug: node.partSlug,
    verdict: 'desconocido',
    reason: limit(reason),
    confidence: null,
    source: null,
    evidence: [],
    adapters: [],
    newSlots: newSlotsOf(c, node.partSlug),
    rules: [],
    demo: false,
  };
}

function rootSlots(c: Compiled, platformSlug: string, replicaSlug: string, slotKey: string): Slot[] {
  const rows = c.slots.get(`platform|${platformSlug}`)?.get(slotKey) ?? [];
  const scoped = rows.filter((r) => r.replicaSlug === replicaSlug);
  return scoped.length > 0 ? scoped : rows.filter((r) => r.replicaSlug === undefined);
}

export function evaluate(snapshot: CatalogSnapshot, build: BuildTree): EvaluationReport {
  const c = compile(snapshot);
  const { platformSlug, replicaSlug } = build.root;
  const replica = c.replicas.get(replicaSlug);
  const byId = new Map(build.nodes.map((n) => [n.id, n]));
  const groups = new Map<string, BuildNode[]>();
  for (const n of build.nodes) {
    const k = `${n.parentId}|${n.slotKey}`;
    const g = groups.get(k);
    if (g) g.push(n);
    else groups.set(k, [n]);
  }

  const blocked =
    platformSlug !== snapshot.platform.slug
      ? 'Este montaje es de otra plataforma que la del catálogo cargado.'
      : replica === undefined
        ? 'La réplica de este montaje no está en el catálogo.'
        : null;

  const nodes: NodeReport[] = build.nodes.map((node) => {
    if (blocked) return unknownReport(c, node, blocked);
    const part = c.parts.get(node.partSlug);
    if (!part) return unknownReport(c, node, 'Esta pieza ya no está en el catálogo.');

    let host: HostRef;
    let hostName: string;
    if (node.parentId === 'root') {
      host = { kind: 'root' };
      hostName = replica?.name ?? '';
    } else {
      const parent = byId.get(node.parentId);
      const parentPart = parent ? c.parts.get(parent.partSlug) : undefined;
      if (!parentPart)
        return unknownReport(
          c,
          node,
          `${q(part.name)} cuelga de una pieza que no está en el montaje o en el catálogo.`,
        );
      host = { kind: 'part', part: parentPart };
      hostName = parentPart.name;
    }

    const slots =
      host.kind === 'root'
        ? rootSlots(c, platformSlug, replicaSlug, node.slotKey)
        : (c.slots.get(`part|${host.part.slug}`)?.get(node.slotKey) ?? []);
    const mounts = (c.mounts.get(part.slug) ?? []).filter((m) => classMatches(m.slotClass, node.slotKey));

    const checks: Check[] = [];
    let adapters: AdapterProposal[] = [];

    const override = overrideCheck(c, build, part, node.slotKey, host);
    if (override) {
      // Una excepción positiva y vaga no puede tapar un descarte con fuente de la regla de interfaz.
      const regla =
        POSITIVE.has(override.verdict) && slots.length > 0 && mounts.length > 0
          ? interfaceCheck(c, build, part, host, hostName, node.slotKey, slots, mounts)
          : null;
      checks.push(
        regla?.verdict === 'incompatible'
          ? {
              rule: 'excepcion',
              verdict: 'desconocido',
              reason: `Hay datos que se contradicen sobre ${q(part.name)} aquí: hasta aclararlo no podemos asegurar nada.`,
              evidence: [...override.evidence, ...regla.evidence],
            }
          : override,
      );
    } else if (slots.length === 0) {
      checks.push({
        rule: 'interfaz',
        verdict: 'desconocido',
        reason: `No tenemos descrita ${slotLabel(node.slotKey)} de ${q(hostName)}, así que no podemos comprobar ${q(part.name)}.`,
        evidence: [],
      });
    } else if (mounts.length === 0) {
      checks.push({
        rule: 'interfaz',
        verdict: 'desconocido',
        reason: `No tenemos datos de cómo se monta ${q(part.name)} en ${slotLabel(node.slotKey)}.`,
        evidence: [],
      });
    } else {
      const k = interfaceCheck(c, build, part, host, hostName, node.slotKey, slots, mounts);
      checks.push(k);
      adapters = k.adapters ?? [];
    }

    const geo = geometryCheck(c, part, host, hostName, replicaSlug);
    if (geo) checks.push(geo);
    const occupancy = occupancyCheck(c, node, part, slots, groups.get(`${node.parentId}|${node.slotKey}`) ?? []);
    if (occupancy) checks.push(occupancy);

    return finish(c, node, checks, adapters);
  });

  // Ranuras obligatorias vacías: las de la réplica y las que aportan las piezas montadas.
  const empty: EmptyRequiredSlot[] = [];
  if (!blocked) {
    const filled = new Set(build.nodes.map((n) => `${n.parentId}|${n.slotKey}`));
    for (const slotKey of c.slots.get(`platform|${platformSlug}`)?.keys() ?? []) {
      const rows = rootSlots(c, platformSlug, replicaSlug, slotKey);
      if (rows.some((r) => r.required) && !filled.has(`root|${slotKey}`))
        empty.push({ ownerNodeId: 'root', slotKey, label: slotLabel(slotKey) });
    }
    for (const n of build.nodes) {
      const p = c.parts.get(n.partSlug);
      if (!p) continue;
      for (const [slotKey, rows] of c.slots.get(`part|${p.slug}`) ?? [])
        if (rows.some((r) => r.required) && !filled.has(`${n.id}|${slotKey}`))
          empty.push({ ownerNodeId: n.id, slotKey, label: slotLabel(slotKey) });
    }
    empty.sort(
      (a, b) =>
        Number(b.ownerNodeId === 'root') - Number(a.ownerNodeId === 'root') ||
        cmp(a.ownerNodeId, b.ownerNodeId) ||
        cmp(a.slotKey, b.slotKey),
    );
  }

  return {
    engineVersion: ENGINE_VERSION,
    catalogEpoch: snapshot.catalogEpoch,
    epochMatches: build.catalogEpoch === snapshot.catalogEpoch,
    verdict: blocked ? 'desconocido' : nodes.length === 0 ? 'sin_piezas' : overallVerdict(nodes.map((n) => n.verdict)),
    nodes,
    emptyRequiredSlots: empty,
  };
}

/** Alias en español del nombre del plan («evaluar»). */
export const evaluar = evaluate;
