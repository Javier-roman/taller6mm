// Constructor de la instantánea del catálogo del Banco (B1, ADR-0015 §3): lee `core` y devuelve un `CatalogSnapshot` de una
// plataforma. Solo lectura, determinista (todo `ORDER BY id`, sin fechas de generación) y SIN JOIN entre bases: no toca
// `busqueda` ni `mercado`. Reglas de honestidad (principios 1-3):
//   - una cota que no cumple las reglas de fuente/confianza/fecha sale como `pending` y sin número;
//   - la disponibilidad de vista sale de los activos y respeta la visibilidad del entorno (`soloPublico`): en producción solo
//     cuenta lo `publico` y `publishable`; nunca una referencia de terceros;
//   - una regla que apunta a una interfaz dada de baja se omite (el snapshot no tiene referencias rotas);
//   - las piezas sin familia, o de una familia que no sirve a la plataforma, no entran: aplicabilidad desconocida no es aplicable.
// Límite de D1: 100 parámetros por sentencia, de ahí las subconsultas y `json_each` en vez de listas largas de `?`.
import {
  type CatalogSnapshot,
  type CatalogSnapshotBody,
  catalogEpochOf,
  type FactConfidence,
  HttpsUrlSchema,
  SnapshotAdapterSchema,
  SnapshotExclusionSchema,
  SnapshotMountSchema,
  SnapshotOverrideSchema,
  SnapshotSlotSchema,
} from '@taller6mm/compat';
import { DimensionSchema, fidelityLabel, MARCA_DESCONOCIDA, nombrePieza } from '@taller6mm/domain';
import type { LectorDatos } from '@taller6mm/platform';
import { type Entorno, soloPublico } from './consultas.ts';

type Db = LectorDatos;
const rows = async <T>(db: Db, sql: string, ...values: unknown[]): Promise<T[]> =>
  (
    await db
      .prepare(sql)
      .bind(...values)
      .all<T>()
  ).results;

/**
 * Activos que respaldan una vista. Visibles solo si NO son de terceros, el binario existe (`r2_key` y `sha256`) y, si la
 * licencia es CC, tienen su atribución. En producción cuenta solo lo `publico` y `publishable`; fuera, también `preview`.
 */
const activosVisibles = (entorno: Entorno | undefined) => `
  license_status <> 'third-party-reference' AND r2_key IS NOT NULL AND sha256 IS NOT NULL
  AND (license_status NOT IN ('cc-by','cc0') OR attribution IS NOT NULL)
  AND (${
    soloPublico(entorno)
      ? "publication_state = 'publico' AND publishable = 1"
      : "(publication_state = 'publico' AND publishable = 1) OR publication_state = 'preview'"
  })`;

/** Réplica con modelo publicado: en producción solo estas se listan (misma regla que las fichas, `consultas.ts`). */
/**
 * Réplica retirada de las fichas: tiene modelo, pero ninguno se puede enseñar ni en preview (`interno`, p. ej. tras un «no» de
 * revisor-fidelidad). Tampoco se ofrece en el Banco. Una réplica SIN modelo sí se ofrece fuera de producción (ADR-0016 §1).
 */
const REPLICA_NO_RETIRADA = `(NOT EXISTS (SELECT 1 FROM assets a WHERE a.replica_id = r.id) OR EXISTS (SELECT 1 FROM assets a WHERE a.replica_id = r.id AND a.license_status <> 'third-party-reference' AND (a.publication_state = 'preview' OR (a.publication_state = 'publico' AND a.publishable = 1))))`;
const REPLICA_PUBLICA = `EXISTS (SELECT 1 FROM assets a WHERE a.replica_id = r.id AND a.publication_state = 'publico' AND a.publishable = 1 AND a.license_status <> 'third-party-reference')`;

interface FilaActivo {
  id: string;
  part_id: string | null;
  replica_id: string | null;
  view: '2d' | '3d';
  level: 'T0' | 'T1' | 'T2' | 'T3';
  license_status: 'own' | 'ceded' | 'cc0' | 'cc-by';
  attribution: string | null;
  derivation: string | null;
  publication_state: 'interno' | 'preview' | 'publico';
}
type Views = Pick<CatalogSnapshotBody['parts'][number], 'view2d' | 'view3d'>;

/** Elige el activo de cada vista de un dueño: el `publico` antes que el `preview`, y a igualdad, el de menor id. Sin activo: 2D esquemática T0 y sin 3D. */
function vistasDe(activos: FilaActivo[] | undefined): Views {
  const mejor = (vista: '2d' | '3d') =>
    (activos ?? [])
      .filter((a) => a.view === vista)
      .sort((a, b) =>
        a.publication_state === b.publication_state
          ? a.id < b.id
            ? -1
            : 1
          : a.publication_state === 'publico'
            ? -1
            : 1,
      )[0];
  const base = (a: FilaActivo) => ({
    level: a.level,
    license: a.license_status,
    attribution: a.attribution,
    derivation: a.derivation,
  });
  const d2 = mejor('2d');
  const d3 = mejor('3d');
  return {
    view2d: d2 ? { kind: 'render', ...base(d2) } : { kind: 'esquematica', level: 'T0' },
    view3d: d3
      ? { kind: d3.publication_state === 'publico' ? 'publica' : 'preview', ...base(d3) }
      : { kind: 'ninguna' },
  };
}

const parseList = (raw: string): string[] => {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
};

type Conf = FactConfidence;
/** URL de fuente solo si cumple el contrato (https, sin credenciales): un dato sucio de la base no tumba el snapshot. */
const urlSana = (u: string | null): string | null => (u && HttpsUrlSchema.safeParse(u).success ? u : null);
/**
 * Las reglas se validan una a una: la que no cumple el contrato se OMITE (el motor tratará esa relación como desconocida)
 * y se avisa sin datos. Así una fila sucia, editada desde la Trastienda, no deja sin Banco a toda la plataforma.
 */
/** Lo mínimo de un esquema: el contrato usa `zod/mini`, que no comparte tipo con `zod`. */
type Esquema<T> = { safeParse(x: unknown): { success: true; data: T } | { success: false } };
function sanas<T>(schema: Esquema<T>, items: unknown[], tabla: string): T[] {
  const ok = items.flatMap((x) => {
    const r = schema.safeParse(x);
    return r.success ? [r.data] : [];
  });
  if (ok.length !== items.length)
    console.warn(`banco: ${items.length - ok.length} regla(s) de ${tabla} omitidas por no cumplir el contrato`);
  return ok;
}
/**
 * El nombre para la pantalla, sin la aclaración en japonés que la ficha oficial lleva entre paréntesis: «SOPMOD M4 (Next
 * Generation, 次世代電動ガン)» → «SOPMOD M4 (Next Generation)». Fuera de un paréntesis no se toca nada: ahí es el nombre.
 */
export function sinJapones(nombre: string): string {
  const japones = /[\u3040-\u30ff\u4e00-\u9fff]/;
  return nombre.replace(/ ?\(([^()]*)\)/g, (todo, dentro: string) => {
    if (!japones.test(dentro)) return todo;
    const queda = dentro.split(', ').filter((t) => !japones.test(t));
    return queda.length > 0 ? ` (${queda.join(', ')})` : '';
  });
}

const dia = (s: string | null): string | null => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

interface FilaRanura {
  slot_key: string;
  accepts_interface_id: string;
  cardinality: 'one' | 'many';
  required: number;
  position_x: number | null;
  position_y: number | null;
  position_status: 'ilustrativa' | 'citada';
}
interface FilaRegla {
  is_demo: number;
  source_kind: 'estandar' | 'fabricante' | 'manual';
  source_urls: string;
  source_checked_on: string;
  confidence: Conf;
}
const hecho = (r: FilaRegla) => ({
  isDemo: r.is_demo === 1,
  sourceKind: r.source_kind,
  sources: parseList(r.source_urls),
  checkedOn: r.source_checked_on,
  confidence: r.confidence,
});

/** Piezas que sirven a la plataforma: su familia sirve a la familia de la plataforma, o a todas. Sin poses. */
const PIEZAS_EN_ALCANCE = `FROM parts p JOIN part_families f ON f.id = p.part_family_id
  WHERE p.pose_of IS NULL AND (f.applies_to_all = 1 OR EXISTS (
    SELECT 1 FROM part_family_platform_families x WHERE x.part_family_id = f.id AND x.platform_family_id = ?))`;

export async function construirSnapshot(
  core: Db,
  plataforma: string,
  entorno?: Entorno,
): Promise<CatalogSnapshot | null> {
  const p = await core
    .prepare(
      `SELECT id, name, family_id, mechanisms, status, source_url, source_checked_on, confidence, is_demo
       FROM platforms WHERE id = ?`,
    )
    .bind(plataforma)
    .first<{
      id: string;
      name: string;
      family_id: string;
      mechanisms: string;
      status: string;
      source_url: string | null;
      source_checked_on: string | null;
      confidence: Conf | null;
      is_demo: number;
    }>();
  if (!p) return null;
  const fam = p.family_id;
  // Defensa en profundidad: en producción no sale ninguna regla de ejemplo aunque llegara a la base.
  const demo = soloPublico(entorno) ? ' AND is_demo = 0' : '';

  const [
    filasReplicas,
    filasPiezas,
    filasInterfacesPieza,
    filasSlots,
    filasMonturas,
    filasAdaptadores,
    filasExcepciones,
    filasRanurasReplica,
    filasExclusiones,
  ] = await Promise.all([
    rows<{
      id: string;
      model: string;
      mechanism: string | null;
      level: 'T0' | 'T1' | 'T2' | 'T3';
      source_url: string | null;
      source_checked_on: string | null;
      is_demo: number;
      brand_id: string;
      brand: string;
    }>(
      core,
      // Producción: solo réplicas publicadas (como el resto de la web). Fuera de producción, todas menos las retiradas: el Banco monta sobre la
      // silueta 2D esquemática aunque la réplica aún no tenga modelo (ADR-0016 §1).
      `SELECT r.id, r.model, r.mechanism, r.level, r.source_url, r.source_checked_on, r.is_demo, b.id AS brand_id, b.name AS brand
         FROM replicas r JOIN brands b ON b.id = r.brand_id WHERE r.platform_id = ? AND ${soloPublico(entorno) ? REPLICA_PUBLICA : REPLICA_NO_RETIRADA} ORDER BY r.id`,
      plataforma,
    ),
    rows<{
      id: string;
      name: string;
      display_name: string | null;
      kind: 'part' | 'accessory' | 'consumable';
      level: 'T0' | 'T1' | 'T2' | 'T3';
      part_family_id: string;
      is_demo: number;
    }>(
      core,
      `SELECT p.id, p.name, p.display_name, p.kind, p.level, p.part_family_id, p.is_demo
         ${PIEZAS_EN_ALCANCE} ORDER BY p.id`,
      fam,
    ),
    rows<{ part_id: string; interface_id: string; role: 'offers' | 'requires' }>(
      core,
      `SELECT pi.part_id, pi.interface_id, pi.role FROM part_interfaces pi
         WHERE pi.part_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE})
         ORDER BY pi.part_id, pi.interface_id, pi.role`,
      fam,
    ),
    rows<
      FilaRegla &
        FilaRanura & {
          id: string;
          platform_id: string | null;
          part_id: string | null;
        }
    >(
      core,
      `SELECT * FROM slots WHERE deleted_at IS NULL${demo} AND (platform_id = ? OR part_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE})) ORDER BY id`,
      plataforma,
      fam,
    ),
    rows<
      FilaRegla & {
        id: string;
        part_id: string;
        slot_class: string;
        required_interface_id: string;
        rail_footprint_slots: number | null;
        footprint_status: 'cited' | 'pending';
      }
    >(
      core,
      `SELECT * FROM mounts WHERE deleted_at IS NULL${demo} AND part_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE}) ORDER BY id`,
      fam,
    ),
    rows<FilaRegla & { id: string; from_interface_id: string; to_interface_id: string; part_id: string }>(
      core,
      `SELECT * FROM adapters WHERE deleted_at IS NULL${demo} AND part_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE}) ORDER BY id`,
      fam,
    ),
    rows<
      FilaRegla & {
        id: string;
        part_id: string;
        target_platform_id: string | null;
        target_replica_id: string | null;
        target_part_id: string | null;
        slot_key: string | null;
        verdict: CatalogSnapshotBody['overrides'][number]['verdict'];
        reason: string;
      }
    >(
      core,
      `SELECT * FROM compat_overrides WHERE deleted_at IS NULL${demo}
           AND part_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE})
           AND (target_platform_id = ?
             OR target_replica_id IN (SELECT id FROM replicas WHERE platform_id = ?)
             OR target_part_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE}))
         ORDER BY id`,
      fam,
      plataforma,
      plataforma,
      fam,
    ),
    rows<FilaRegla & FilaRanura & { id: string; replica_id: string }>(
      core,
      `SELECT * FROM replica_slots WHERE deleted_at IS NULL${demo}
           AND replica_id IN (SELECT id FROM replicas WHERE platform_id = ?) ORDER BY id`,
      plataforma,
    ),
    rows<FilaRegla & { id: string; slot_interface_id: string; part_interface_id: string }>(
      core,
      `SELECT * FROM interface_exclusions WHERE deleted_at IS NULL${demo} ORDER BY id`,
    ),
  ]);
  const pieza = new Set(filasPiezas.map((x) => x.id));
  const replicaIds = new Set(filasReplicas.map((x) => x.id));

  const filasActivos = await rows<FilaActivo>(
    core,
    `SELECT id, part_id, replica_id, view, level, license_status, attribution, derivation, publication_state FROM assets
     WHERE ${activosVisibles(entorno)}
       AND (replica_id IN (SELECT id FROM replicas WHERE platform_id = ?) OR part_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE}))
     ORDER BY id`,
    plataforma,
    fam,
  );
  const activosDe = new Map<string, FilaActivo[]>();
  for (const a of filasActivos) {
    const k = a.part_id ?? a.replica_id ?? '';
    activosDe.set(k, [...(activosDe.get(k) ?? []), a]);
  }

  // Interfaces: las que citan piezas y reglas vigentes. Una dada de baja desaparece y con ella las reglas que la usan.
  const citadas = new Set<string>();
  for (const x of filasInterfacesPieza) citadas.add(x.interface_id);
  for (const x of filasSlots) citadas.add(x.accepts_interface_id);
  for (const x of filasRanurasReplica) citadas.add(x.accepts_interface_id);
  for (const x of filasMonturas) citadas.add(x.required_interface_id);
  for (const x of filasAdaptadores) {
    citadas.add(x.from_interface_id);
    citadas.add(x.to_interface_id);
  }
  const filasInterfaces = await rows<{
    id: string;
    name: string;
    kind: string | null;
    status: 'verified' | 'pending' | 'proposed';
    source_url: string | null;
    source_checked_on: string | null;
    confidence: Conf | null;
  }>(
    core,
    `SELECT id, name, kind, status, source_url, source_checked_on, confidence FROM interfaces
     WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?)) ORDER BY id`,
    JSON.stringify([...citadas].sort()),
  );
  const interfaces = new Set(filasInterfaces.map((x) => x.id));

  const filasCotas = await rows<{
    subject_type: 'interface' | 'platform' | 'part' | 'replica';
    subject_id: string;
    key: string;
    value: number | null;
    value_min: number | null;
    value_max: number | null;
    unit: 'mm' | 'count';
    status: 'verified' | 'cited' | 'pending';
    sources: string;
    confidence: Conf | null;
    checked_on: string | null;
  }>(
    core,
    `SELECT subject_type, subject_id, key, value, value_min, value_max, unit, status, sources, confidence, checked_on
     FROM dimensions
     WHERE (subject_type = 'platform' AND subject_id = ?)
        OR (subject_type = 'replica' AND subject_id IN (SELECT id FROM replicas WHERE platform_id = ?))
        OR (subject_type = 'interface' AND subject_id IN (SELECT value FROM json_each(?)))
        OR (subject_type = 'part' AND subject_id IN (SELECT p.id ${PIEZAS_EN_ALCANCE}))
     ORDER BY subject_type, subject_id, key`,
    plataforma,
    plataforma,
    JSON.stringify([...interfaces].sort()),
    fam,
  );

  const dimensions = filasCotas.map((c) => {
    const candidata = {
      subjectType: c.subject_type,
      subjectId: c.subject_id,
      key: c.key,
      value: c.value,
      min: c.value_min,
      max: c.value_max,
      unit: c.unit,
      status: c.status,
      sources: parseList(c.sources),
      confidence: c.confidence,
      checkedOn: c.checked_on,
      note: null,
    };
    // Sin fuente, confianza y fecha no sale ningún número: la cota se enseña como desconocida (principio 2).
    const ok = DimensionSchema.safeParse(candidata).success;
    return {
      subjectType: c.subject_type,
      subjectSlug: c.subject_id,
      key: c.key,
      value: ok ? c.value : null,
      min: ok ? c.value_min : null,
      max: ok ? c.value_max : null,
      unit: c.unit,
      status: ok ? c.status : ('pending' as const),
      sources: ok ? candidata.sources : [],
      confidence: ok ? c.confidence : null,
      checkedOn: ok ? c.checked_on : null,
    };
  });

  const porPieza = new Map<string, { interfaceSlug: string; role: 'offers' | 'requires' }[]>();
  for (const x of filasInterfacesPieza) {
    if (!interfaces.has(x.interface_id)) continue;
    const l = porPieza.get(x.part_id) ?? [];
    l.push({ interfaceSlug: x.interface_id, role: x.role });
    porPieza.set(x.part_id, l);
  }

  const ranura = (s: FilaRegla & FilaRanura) => ({
    slotKey: s.slot_key,
    acceptsInterface: s.accepts_interface_id,
    cardinality: s.cardinality,
    required: s.required === 1,
    position: s.position_x !== null && s.position_y !== null ? { x: s.position_x, y: s.position_y } : null,
    positionStatus: s.position_status,
    ...hecho(s),
  });
  // Una exclusión entre interfaces que nadie usa en esta plataforma no sale: el motor no la podría aplicar.
  // Un adaptador que no parte de ninguna ranura de esta plataforma, y que una fuente dice que no encaja en ella, aquí no adapta
  // nada: va como una pieza más. El Banco no ofrece los adaptadores sueltos, así que si no se perdería el motivo de por qué
  // no vale (la montura para Glock, en la Hi-Capa).
  const aceptadas = new Set([...filasSlots, ...filasRanurasReplica].map((s) => s.accepts_interface_id));
  const alcanzables = new Set([...aceptadas, ...filasAdaptadores.map((a) => a.to_interface_id)]);
  const adaptaAqui = (desde: string) =>
    alcanzables.has(desde) ||
    !filasExclusiones.some((x) => x.part_interface_id === desde && aceptadas.has(x.slot_interface_id));

  const exclusiones = sanas(
    SnapshotExclusionSchema,
    filasExclusiones
      .filter((e) => interfaces.has(e.slot_interface_id) && interfaces.has(e.part_interface_id))
      .map((e) => ({ slotInterface: e.slot_interface_id, partInterface: e.part_interface_id, ...hecho(e) })),
    'interface_exclusions',
  );

  const body: CatalogSnapshotBody = {
    schemaVersion: 1,
    platform: {
      slug: p.id,
      name: p.name,
      mechanisms: parseList(p.mechanisms),
      isDemo: p.is_demo === 1,
      source:
        p.status === 'verified' && urlSana(p.source_url) && dia(p.source_checked_on) && p.confidence
          ? { url: p.source_url as string, checkedOn: dia(p.source_checked_on) as string, confidence: p.confidence }
          : null,
    },
    replicas: filasReplicas.map((r) => {
      const sinMarca = r.brand_id === MARCA_DESCONOCIDA.id;
      return {
        slug: r.id,
        name: sinJapones(sinMarca ? r.model : `${r.brand} ${r.model}`),
        brand: sinMarca ? null : r.brand,
        mechanism: r.mechanism,
        level: r.level,
        fidelity: fidelityLabel(r.level),
        ...vistasDe(activosDe.get(r.id)),
        isDemo: r.is_demo === 1,
        source:
          urlSana(r.source_url) && dia(r.source_checked_on)
            ? { url: r.source_url as string, checkedOn: dia(r.source_checked_on) as string }
            : null,
      };
    }),
    parts: filasPiezas.map((x) => ({
      slug: x.id,
      name: sinJapones(x.display_name ?? nombrePieza(x.name)),
      kind: x.kind,
      familySlug: x.part_family_id,
      level: x.level,
      fidelity: fidelityLabel(x.level),
      ...vistasDe(activosDe.get(x.id)),
      isDemo: x.is_demo === 1,
      interfaces: porPieza.get(x.id) ?? [],
    })),
    interfaces: filasInterfaces.map((i) => ({
      slug: i.id,
      name: i.name,
      kind: i.kind,
      status: i.status,
      source:
        i.status === 'verified' && urlSana(i.source_url) && dia(i.source_checked_on) && i.confidence
          ? { url: i.source_url as string, checkedOn: dia(i.source_checked_on) as string, confidence: i.confidence }
          : null,
    })),
    dimensions,
    slots: sanas(
      SnapshotSlotSchema,
      [
        ...filasSlots
          .filter((s) => interfaces.has(s.accepts_interface_id))
          .map((s) => ({
            owner: s.platform_id
              ? { type: 'platform' as const, slug: s.platform_id }
              : { type: 'part' as const, slug: s.part_id ?? '' },
            ...ranura(s),
          })),
        // Ranuras de una réplica: solo si esa réplica sale en el snapshot (en producción, las publicadas).
        ...filasRanurasReplica
          .filter((s) => interfaces.has(s.accepts_interface_id) && replicaIds.has(s.replica_id))
          .map((s) => ({
            owner: { type: 'platform' as const, slug: p.id },
            replicaSlug: s.replica_id,
            ...ranura(s),
          })),
      ],
      'slots',
    ),
    mounts: sanas(
      SnapshotMountSchema,
      filasMonturas
        .filter((m) => interfaces.has(m.required_interface_id))
        .map((m) => ({
          partSlug: m.part_id,
          slotClass: m.slot_class,
          requiresInterface: m.required_interface_id,
          railFootprintSlots: m.footprint_status === 'cited' ? m.rail_footprint_slots : null,
          ...hecho(m),
        })),
      'mounts',
    ),
    adapters: sanas(
      SnapshotAdapterSchema,
      filasAdaptadores
        .filter((a) => interfaces.has(a.from_interface_id) && interfaces.has(a.to_interface_id))
        .filter((a) => adaptaAqui(a.from_interface_id))
        .map((a) => ({
          fromInterface: a.from_interface_id,
          toInterface: a.to_interface_id,
          partSlug: a.part_id,
          ...hecho(a),
        })),
      'adapters',
    ),
    overrides: sanas(
      SnapshotOverrideSchema,
      filasExcepciones.flatMap((o) => {
        const target = o.target_platform_id
          ? { type: 'platform' as const, slug: o.target_platform_id }
          : o.target_replica_id && replicaIds.has(o.target_replica_id)
            ? { type: 'replica' as const, slug: o.target_replica_id }
            : o.target_part_id && pieza.has(o.target_part_id)
              ? { type: 'part' as const, slug: o.target_part_id }
              : null;
        return target
          ? [{ partSlug: o.part_id, target, slotKey: o.slot_key, verdict: o.verdict, reason: o.reason, ...hecho(o) }]
          : [];
      }),
      'compat_overrides',
    ),
    // Opcional en el contrato: sin exclusiones no aparece la clave.
    ...(exclusiones.length > 0 ? { interfaceExclusions: exclusiones } : {}),
  };
  return { ...body, catalogEpoch: await catalogEpochOf(body) };
}
