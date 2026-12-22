// Ficha de réplica, plataforma o accesorio (Fase 2, C3). Se renderiza en el servidor, sin isla: es HTML
// puro (SEO, rendimiento, teclado). Reglas de honestidad (ADR-0011): el nivel del asset siempre se ve,
// los datos de ejemplo llevan DEMO, lo desconocido lo dice y ninguna cota aparece sin su fuente.

import type { ActivoVista, FichaPieza, FichaPlataforma, FichaReplica, InterfazVista } from '@taller6mm/db/consultas';
import type { CotaVista } from '@taller6mm/domain';
import { fidelityLabel } from '@taller6mm/domain';
import {
  Aviso,
  Chip,
  IconoModelo,
  InsigniaCompatibilidad,
  InsigniaFidelidad,
  Placa,
  Rotulo,
  Tabla,
} from '@taller6mm/ui/componentes';
import type { ReactNode } from 'react';
import { CONFIANZA, fechaCorta, nombreDeFuente } from './formato';

export type Ficha = FichaPieza | FichaPlataforma | FichaReplica;

const TIPO = { part: 'Accesorio', platform: 'Plataforma', replica: 'Réplica' } as const;
const LISTADO = {
  part: { href: '/buscar?tipo=part', texto: 'Accesorios' },
  platform: { href: '/buscar?tipo=platform', texto: 'Plataformas' },
  replica: { href: '/buscar?tipo=replica', texto: 'Réplicas' },
} as const;

/** Chip de datos de ejemplo: todo lo `is_demo` lo lleva (principio 2). */
export function InsigniaDemo() {
  return (
    <Chip tono="aviso" sinIcono>
      Demo<span className="t6-sr"> (datos de ejemplo)</span>
    </Chip>
  );
}

const Desconocido = ({ children = 'Desconocido' }: { children?: ReactNode }) => (
  <Chip tono="desconocido">{children}</Chip>
);

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-acero py-3 tablet:grid-cols-[1fr_3fr] tablet:gap-6">
      <dt className="text-s text-niebla">{etiqueta}</dt>
      <dd className="min-w-0 text-hueso">{children}</dd>
    </div>
  );
}

function Fecha({ iso }: { iso: string }) {
  const f = fechaCorta(iso);
  return f ? <time dateTime={iso}>{f}</time> : <span>{iso}</span>;
}

function CeldaValor({ c }: { c: CotaVista }) {
  if (!c.conocida) {
    return (
      <span data-cota="desconocida" className="flex flex-col gap-1">
        <Desconocido>Desconocida</Desconocido>
        {c.nota ? <span className="text-xs text-niebla">{c.nota}</span> : null}
      </span>
    );
  }
  return (
    <span data-cota="conocida" className="font-datos text-hueso">
      {c.texto}
      {c.estado === 'cited' ? <span className="t6-sr"> (citada, sin comprobar sobre la pieza)</span> : null}
      {c.nota ? <span className="mt-1 block font-interfaz text-xs text-niebla">{c.nota}</span> : null}
    </span>
  );
}

/** Nota que `conCotasEsperadas` pone a las cotas que nadie ha registrado: no añade nada, así que se resumen en una línea. */
const SIN_DATO = 'Sin dato con fuente en el catálogo.';

/**
 * Lo que se sabe va en la tabla; también lo pendiente con una explicación propia. Lo que falta sin más se nombra en una sola
 * línea: ni se esconde ni ocupa media ficha con filas de «Desconocida».
 */
function Cotas({ cotas, vacio }: { cotas: CotaVista[]; vacio: string }) {
  const faltan = cotas.filter((c) => !c.conocida && c.nota === SIN_DATO);
  const resto = cotas.filter((c) => !faltan.includes(c)).sort((a, b) => Number(b.conocida) - Number(a.conocida));
  return (
    <>
      {resto.length > 0 || faltan.length === 0 ? <TablaCotas cotas={resto} vacio={vacio} /> : null}
      {faltan.length > 0 ? (
        <p className="t6-mensaje t6-mensaje--desconocido" data-cotas-sin-dato={faltan.length}>
          {resto.length > 0 ? 'Todavía desconocidas' : 'Todas desconocidas por ahora'}, sin ninguna fuente que citar:{' '}
          {faltan.map((c) => c.etiqueta.toLowerCase()).join(', ')}.
        </p>
      ) : null}
    </>
  );
}

function TablaCotas({ cotas, vacio }: { cotas: CotaVista[]; vacio: string }) {
  return (
    <Tabla
      titulo="Cotas"
      mensaje={vacio}
      columnas={[
        { id: 'cota', titulo: 'Cota' },
        { id: 'valor', titulo: 'Valor' },
        { id: 'fuente', titulo: 'Fuente' },
        { id: 'confianza', titulo: 'Confianza' },
        { id: 'fecha', titulo: 'Comprobada' },
      ]}
      filas={cotas.map((c) => ({
        id: c.clave,
        celdas: {
          cota: c.etiqueta,
          valor: <CeldaValor c={c} />,
          fuente: c.fuentes.length ? (
            <ul className="flex flex-col gap-1">
              {c.fuentes.map((u) => (
                <li key={u}>
                  <a href={u} rel="noopener noreferrer nofollow" target="_blank">
                    {nombreDeFuente(u)}
                    <span className="t6-sr"> (se abre en otra pestaña)</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            '—'
          ),
          confianza: c.confianza ? CONFIANZA[c.confianza] : '—',
          fecha: c.consultadaEl ? <Fecha iso={c.consultadaEl} /> : '—',
        },
      }))}
    />
  );
}

/** Grupo visible de cada tipo de interfaz (`interfaces.kind`); lo que no encaja va a «Otras». */
const GRUPO_INTERFAZ: Readonly<Record<string, string>> = {
  raíl: 'Montaje',
  anclaje: 'Montaje',
  'ranura-guardamanos': 'Montaje',
  rosca: 'Boca',
  'tubo-culata': 'Culata',
  'montaje-culata': 'Culata',
  interno: 'Internos',
  'pozo-cargador': 'Cargador',
  consumible: 'Consumible',
  óptica: 'Óptica',
  batería: 'Batería',
  pistola: 'Pistola',
};

const ESTADO_NORMA = {
  verified: 'Norma con fuente',
  pending: 'Norma citada de fuente secundaria o sin fuente: pendiente de fuente primaria',
  proposed: 'Norma propuesta, sin ficha',
} as const;

function CotasDeNorma({ interfaz }: { interfaz: InterfazVista }) {
  const conocidas = interfaz.cotas.filter((c) => c.conocida);
  if (conocidas.length === 0) return null;
  return (
    <details className="mt-2 text-s">
      <summary className="cursor-pointer text-niebla">Cotas de la norma ({conocidas.length})</summary>
      <table className="mt-2 w-full text-left text-s" data-cotas-norma={interfaz.id}>
        <caption className="t6-sr">Cotas de la norma {interfaz.nombre}</caption>
        <thead>
          <tr className="text-niebla">
            <th scope="col">Cota</th>
            <th scope="col">Valor</th>
            <th scope="col">Cifra original</th>
            <th scope="col">Fuente</th>
            <th scope="col">Confianza</th>
          </tr>
        </thead>
        <tbody>
          {conocidas.map((c) => (
            <tr key={c.clave}>
              <th scope="row" className="font-regular">
                {c.etiqueta}
              </th>
              <td data-cota="conocida" className="font-datos">
                {c.texto}
              </td>
              <td>{c.nota ?? '—'}</td>
              <td>
                {c.fuentes.map((u) => (
                  <a key={u} href={u} rel="noopener noreferrer nofollow" target="_blank">
                    {nombreDeFuente(u)}
                    <span className="t6-sr"> (se abre en otra pestaña)</span>
                  </a>
                ))}
                {c.consultadaEl ? (
                  <>
                    {' '}
                    · <Fecha iso={c.consultadaEl} />
                  </>
                ) : null}
              </td>
              <td>{c.confianza ? CONFIANZA[c.confianza] : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function Interfaces({ lista }: { lista: InterfazVista[] }) {
  if (lista.length === 0)
    return (
      <p className="t6-mensaje t6-mensaje--desconocido">
        Interfaces desconocidas: el catálogo todavía no dice qué ofrece o requiere.
      </p>
    );
  const grupos = new Map<string, InterfazVista[]>();
  for (const i of lista) {
    const g = (i.tipo ? GRUPO_INTERFAZ[i.tipo] : undefined) ?? 'Otras';
    grupos.set(g, [...(grupos.get(g) ?? []), i]);
  }
  const verbo = { offers: 'Ofrece', requires: 'Requiere' } as const;
  return (
    <div className="flex flex-col gap-6">
      {/* Una afirmación solo es un hecho si tiene fuente: la relación pieza/plataforma–interfaz no la tiene todavía. */}
      <Aviso tipo="provisional" titulo="Relaciones sin fuente">
        Una interfaz es un punto de unión: un raíl, una rosca, un tubo de culata. Qué interfaz lleva cada plataforma o
        pieza es, de momento, conocimiento general sin fuente citada: puede haber errores. La fuente que ves en cada
        norma es la de la norma, no la de la relación.
      </Aviso>
      {[...grupos].map(([grupo, items]) => (
        <section key={grupo} aria-label={grupo} data-grupo-interfaz={grupo}>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <h3 className="font-rotulo text-s uppercase tracking-rotulo text-fde">{grupo}</h3>
            <Chip tono="desconocido">{items.length === 1 ? 'Relación sin fuente' : 'Relaciones sin fuente'}</Chip>
          </div>
          <ul className="flex flex-col">
            {items.map((i) => (
              <li key={`${i.id}-${i.rol}`} className="border-b border-acero py-3">
                <div className="flex flex-wrap items-center gap-3">
                  {i.rol in verbo ? <span className="text-niebla">{verbo[i.rol as keyof typeof verbo]}</span> : null}
                  {i.fuenteNorma ? (
                    <a
                      href={i.fuenteNorma}
                      rel="noopener noreferrer nofollow"
                      target="_blank"
                      title={ESTADO_NORMA[i.estado]}
                    >
                      {i.nombre}
                      <span className="t6-sr"> (norma; se abre en otra pestaña)</span>
                    </a>
                  ) : (
                    <span className="text-hueso" title={ESTADO_NORMA[i.estado]}>
                      {i.nombre}
                    </span>
                  )}
                  {i.nota ? <span className="text-s text-niebla">{i.nota}</span> : null}
                </div>
                <CotasDeNorma interfaz={i} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Texto del enlace de una URL de atribución: descriptivo, no la URL desnuda (WCAG 2.4.4). */
function etiquetaEnlace(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname === 'creativecommons.org') {
      if (u.pathname.startsWith('/publicdomain/zero/')) return 'texto de la licencia CC0 1.0';
      const m = /^\/licenses\/([a-z-]+)\/([\d.]+)/.exec(u.pathname);
      if (m?.[1] && m[2]) return `texto de la licencia CC ${m[1].toUpperCase()} ${m[2]}`;
      return 'texto de la licencia';
    }
    if (u.hostname.endsWith('opengameart.org')) return 'ficha del modelo en OpenGameArt';
    if (u.hostname.endsWith('sketchfab.com')) return 'ficha del modelo en Sketchfab';
    return `enlace a ${u.hostname}`;
  } catch {
    return 'enlace';
  }
}

/** Texto con sus URL https como enlaces de texto descriptivo (la atribución CC lleva la ficha del modelo y la licencia). */
function TextoConEnlaces({ texto }: { texto: string }) {
  const partes = texto.split(/(https:\/\/[^\s)»"]+)/);
  return (
    <>
      {partes.map((parte, i) => {
        if (!/^https:\/\//.test(parte)) return parte;
        const url = parte.replace(/[.,;]+$/, '');
        const cola = parte.slice(url.length);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: partes fijas de un texto, sin reordenar
          <span key={i}>
            <a href={url} rel="noopener noreferrer nofollow" target="_blank">
              {etiquetaEnlace(url)}
              <span className="t6-sr"> (se abre en otra pestaña)</span>
            </a>
            {cola}
          </span>
        );
      })}
    </>
  );
}

const LICENCIA = {
  cc0: 'CC0 1.0 (dedicación al dominio público)',
  'cc-by': 'CC BY 4.0 (reconocimiento)',
  own: 'Modelo propio',
  ceded: 'Cedido al proyecto',
} as const;

/** «Derivada de «X» de Autor (LIC): a; b; c.» => cabecera y viñetas con cada cambio. Si no encaja, el texto tal cual. */
function Derivada({ texto }: { texto: string }) {
  const corte = texto.indexOf(': ');
  if (corte < 0) return <span data-derivada>{texto}</span>;
  const cambios = texto
    .slice(corte + 2)
    .replace(/\.$/, '')
    .split('; ')
    .map((c) => c.trim())
    .filter(Boolean);
  return (
    <div data-derivada>
      <p className="m-[0]">{texto.slice(0, corte + 1)}</p>
      <ul className="mt-2 list-disc pl-5 text-niebla">
        {cambios.map((c) => (
          <li key={c}>{c.charAt(0).toUpperCase() + c.slice(1)}.</li>
        ))}
      </ul>
    </div>
  );
}

/** Autor del modelo de origen, sacado del «Derivada de «X» de Autor (LIC)» (la base no tiene un campo aparte). */
const autorDeOrigen = (derivada: string | null): string | null =>
  /^Derivada de «[^»]+» de (.+?) \(/.exec(derivada ?? '')?.[1] ?? null;

/** Procedencia visible del modelo 3D de una réplica: licencia, atribución exacta y «derivada de…». Solo con el activo visible. */
function OrigenDelModelo({ activo }: { activo: ActivoVista }) {
  return (
    <dl className="m-[0] max-w-lectura" data-origen-modelo>
      {activo.licenciaModelo ? <Dato etiqueta="Licencia">{LICENCIA[activo.licenciaModelo]}</Dato> : null}
      {activo.atribucion ? (
        <Dato etiqueta="Atribución">
          <span data-atribucion>
            <TextoConEnlaces texto={activo.atribucion} />
          </span>
        </Dato>
      ) : null}
      {activo.derivada ? (
        <Dato etiqueta="Derivada de">
          <Derivada texto={activo.derivada} />
        </Dato>
      ) : null}
    </dl>
  );
}

/** Procedencia del modelo 3D: el ÚNICO aviso de «modelo ilustrativo» de la ficha, con el estado de publicación dentro. */
function SeccionModelo({ activo }: { activo: ActivoVista }) {
  return (
    <section aria-labelledby="procedencia" className="flex scroll-mt-8 flex-col gap-4" data-seccion-modelo>
      <h2 id="procedencia" className="font-grabado text-2xl tracking-grabado text-hueso">
        Procedencia del modelo
      </h2>
      <div className="max-w-lectura" data-aviso-ilustrativo>
        <Aviso tipo="provisional" titulo="Modelo ilustrativo">
          <p className="m-[0]">
            Proporciones aproximadas, sin medidas: una forma ilustrativa a partir de un modelo 3D de licencia abierta,
            no la réplica exacta de ningún fabricante. No mostramos ninguna cota que no tenga fuente.
          </p>
          {activo.estado === 'preview' ? (
            <p className="mt-2 mb-[0]" data-estado-publicacion="preview">
              <Chip tono="aviso" sinIcono>
                Solo en pruebas
              </Chip>{' '}
              Pendiente de la revisión de su procedencia: aún no se publica.
            </p>
          ) : null}
        </Aviso>
      </div>
      <OrigenDelModelo activo={activo} />
    </section>
  );
}

/** Columna derecha de una réplica con modelo: nivel, licencia, autor y salto a la procedencia completa. */
function Representacion({ nivel, activo }: { nivel: FichaReplica['nivel']; activo: ActivoVista }) {
  const autor = autorDeOrigen(activo.derivada);
  return (
    <Placa as="section" titulo="Representación" nivelTitulo={2} codigo="REP-01">
      <dl className="m-[0]">
        <Dato etiqueta="Nivel">
          {nivel} · {fidelityLabel(nivel)}
        </Dato>
        {activo.licenciaModelo ? <Dato etiqueta="Licencia">{LICENCIA[activo.licenciaModelo]}</Dato> : null}
        {autor ? <Dato etiqueta="Autor">{autor}</Dato> : null}
      </dl>
      <a href="#procedencia" className="text-s">
        Ver procedencia y atribución completas
      </a>
    </Placa>
  );
}

function Visor({ ficha }: { ficha: Ficha }) {
  const nivel = ficha.tipo === 'platform' ? null : ficha.nivel;
  const activo = ficha.tipo === 'platform' ? null : ficha.activo;
  // Hueco honesto: aún no hay modelo que enseñar en este entorno.
  return (
    <Placa as="div" titulo="Visor" nivelTitulo={2} codigo="VIS-01" className="h-full">
      <div
        className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-m border border-dashed border-trazo-fuerte bg-negro-pavonado p-6 text-center"
        data-visor="proximamente"
      >
        <span className="text-laton" aria-hidden="true">
          <IconoModelo />
        </span>
        <Rotulo tinta="laton" tamano="s" as="p">
          Modelo 3D próximamente
        </Rotulo>
        <p className="max-w-entradilla text-s text-niebla">
          {activo
            ? `Hay un modelo ${activo.vista.toUpperCase()} interno en preparación. Todavía no se publica.`
            : `Todavía no hay imagen ni modelo de esta ${ficha.tipo === 'part' ? 'pieza' : ficha.tipo === 'replica' ? 'réplica' : 'plataforma'}. No mostramos una forma genérica haciéndola pasar por la real.`}
        </p>
      </div>
      <div className="flex flex-col items-start gap-3">
        <InsigniaFidelidad nivel={nivel} />
        {nivel ? (
          // Un solo vocabulario (ADR-0011): código + etiqueta de `fidelityLabel`; la descripción larga va en la insignia.
          <p className="text-s text-niebla" data-etiqueta-nivel={fidelityLabel(nivel)}>
            {activo
              ? `Representación ${fidelityLabel(nivel)}.`
              : `Nivel ${nivel}: cuando haya imagen, será ${fidelityLabel(nivel)}.`}
          </p>
        ) : (
          <p className="text-s text-niebla">Sin representación verificada de esta plataforma.</p>
        )}
      </div>
    </Placa>
  );
}

function Cabecera({ ficha }: { ficha: Ficha }) {
  const l = LISTADO[ficha.tipo];
  const marca = ficha.tipo === 'platform' ? null : ficha.marca;
  return (
    <header className="flex flex-col gap-4">
      <nav aria-label="Migas de pan" className="text-s text-niebla">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <a href="/">La Armería</a>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <a href={l.href}>{l.texto}</a>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-hueso">
            {ficha.nombre}
          </li>
        </ol>
      </nav>
      {ficha.tipo === 'replica' ? null : (
        <Rotulo tinta="laton" tamano="s" as="p">
          {TIPO[ficha.tipo]}
        </Rotulo>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-grabado text-3xl tracking-grabado text-hueso">{ficha.nombre}</h1>
        {ficha.isDemo ? <InsigniaDemo /> : null}
      </div>
      {ficha.tipo === 'replica' && ficha.notas ? (
        <p className="max-w-entradilla text-niebla" data-entradilla>
          {ficha.notas}
        </p>
      ) : null}
      <div className={ficha.tipo === 'replica' ? 'hidden' : 'flex flex-wrap items-center gap-2'}>
        {ficha.tipo === 'platform' ? <Chip sinIcono>{ficha.familia}</Chip> : null}
        {ficha.tipo === 'part' ? (
          marca ? (
            <Chip sinIcono>{marca}</Chip>
          ) : (
            <Desconocido>Marca desconocida</Desconocido>
          )
        ) : null}
      </div>
    </header>
  );
}

function DatosGenerales({ ficha }: { ficha: Ficha }) {
  return (
    <dl className="m-0">
      {ficha.tipo === 'platform' ? (
        <>
          <Dato etiqueta="Familia">{ficha.familia}</Dato>
          <Dato etiqueta="Mecanismos">{ficha.mecanismos.length ? ficha.mecanismos.join(' · ') : <Desconocido />}</Dato>
          <Dato etiqueta="Variantes">{ficha.variantes.length ? ficha.variantes.join(' · ') : <Desconocido />}</Dato>
          <Dato etiqueta="Fabricantes">
            {ficha.marcas.length ? (
              <>
                {ficha.marcas.join(' · ')}
                <span className="mt-1 block text-xs text-niebla">
                  Conocimiento general del sector; sin fuente por modelo todavía.
                </span>
              </>
            ) : (
              <Desconocido />
            )}
          </Dato>
        </>
      ) : null}
      {ficha.tipo === 'replica' ? (
        <>
          <Dato etiqueta="Plataforma">
            <a href={`/plataformas/${ficha.plataforma.id}`}>{ficha.plataforma.nombre}</a>
          </Dato>
          <Dato etiqueta="Mecanismo">{ficha.mecanismo ?? <Desconocido />}</Dato>
          <Dato etiqueta="Marca">{ficha.marca ?? <Desconocido />}</Dato>
        </>
      ) : null}
      {ficha.tipo === 'part' ? (
        <>
          <Dato etiqueta="Marca">{ficha.marca ?? <Desconocido />}</Dato>
          <Dato etiqueta="Familia de piezas">{ficha.familia ?? <Desconocido />}</Dato>
          <Dato etiqueta="Plataformas compatibles">
            <Desconocido>Desconocida</Desconocido>
          </Dato>
          {ficha.poses.length ? (
            <Dato etiqueta="Poses del modelo">{ficha.poses.map((p) => p.etiqueta).join(' · ')}</Dato>
          ) : null}
        </>
      ) : null}
      {ficha.nombreOriginal ? <Dato etiqueta="Nombre del fabricante">{ficha.nombreOriginal}</Dato> : null}
      {ficha.tipo !== 'part' && ficha.fuente ? (
        <Dato etiqueta="Fuente de la ficha">
          <a href={ficha.fuente.url} rel="noopener noreferrer nofollow" target="_blank">
            {nombreDeFuente(ficha.fuente.url)}
            <span className="t6-sr"> (se abre en otra pestaña)</span>
          </a>
          {ficha.fuente.consultadaEl ? (
            <>
              {' '}
              · comprobada el <Fecha iso={ficha.fuente.consultadaEl} />
            </>
          ) : null}
        </Dato>
      ) : null}
    </dl>
  );
}

/** Qué es de ejemplo y qué no: con datos citados se dice de dónde salen; sin ellos, que la ficha está por completar. */
function AvisoDemo({ ficha }: { ficha: Ficha }) {
  const citadas = ficha.cotas.filter((c) => c.conocida).length;
  return (
    <Aviso tipo="provisional" titulo="Datos de ejemplo">
      {citadas > 0
        ? `Catálogo de demostración. ${citadas === 1 ? 'El dato de esta ficha está copiado de la fuente que cita' : `Los ${citadas} datos con valor de esta ficha están copiados de la fuente que cita cada uno`}; nadie los ha comprobado todavía a calibre sobre la pieza real.`
        : 'Catálogo de demostración. Esta ficha está por completar: aún no tiene ninguna medida propia con fuente.'}
    </Aviso>
  );
}

export function FichaCatalogo({ ficha, children }: { ficha: Ficha; children?: ReactNode }) {
  const interfaces = ficha.tipo === 'replica' ? null : ficha.interfaces;
  // Réplica con modelo servible en este entorno: el escenario manda (2/3 del ancho, por encima del pliegue).
  const conModelo = ficha.tipo === 'replica' && ficha.activo?.visible === true && children != null;
  return (
    <div className="mx-auto flex max-w-pagina flex-col gap-8 px-4 py-8 tablet:px-8">
      <Cabecera ficha={ficha} />

      {ficha.isDemo && !conModelo ? <AvisoDemo ficha={ficha} /> : null}

      {conModelo && ficha.tipo === 'replica' && ficha.activo ? (
        <div className="grid items-start gap-6 escritorio:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {children}
          <div className="flex flex-col gap-6">
            <Placa as="section" titulo="Datos" nivelTitulo={2} codigo="DAT-01">
              <DatosGenerales ficha={ficha} />
            </Placa>
            <Representacion nivel={ficha.nivel} activo={ficha.activo} />
          </div>
        </div>
      ) : (
        <div className="grid gap-8 escritorio:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Visor ficha={ficha} />
          <Placa as="section" titulo="Datos" nivelTitulo={2} codigo="DAT-01">
            <DatosGenerales ficha={ficha} />
          </Placa>
        </div>
      )}

      {conModelo && ficha.tipo === 'replica' && ficha.activo ? <SeccionModelo activo={ficha.activo} /> : null}

      {ficha.tipo === 'platform' ? (
        <section aria-labelledby="replicas" className="flex flex-col gap-4">
          <h2 id="replicas" className="font-grabado text-2xl tracking-grabado text-hueso">
            Réplicas del catálogo
          </h2>
          {ficha.replicas.length ? (
            <ul className="flex flex-col gap-2">
              {ficha.replicas.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <a href={`/replicas/${r.id}`}>{r.titulo}</a>
                  <InsigniaFidelidad nivel={r.nivel} compacta />
                  {r.descripcion ? <span className="text-s text-niebla">{r.descripcion}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="t6-mensaje t6-mensaje--desconocido">
              Todavía no hay réplicas catalogadas para esta plataforma. Se añadirán cuando cada una tenga su fuente.
            </p>
          )}
        </section>
      ) : null}

      <section aria-labelledby="cotas" className="flex flex-col gap-4">
        <h2 id="cotas" className="font-grabado text-2xl tracking-grabado text-hueso">
          Cotas
        </h2>
        <p className="max-w-lectura text-niebla">
          Solo mostramos una medida si tiene fuente, confianza y fecha de comprobación. Lo que no sabemos aparece como
          desconocido: nunca lo rellenamos.
        </p>
        <Cotas
          cotas={ficha.cotas}
          vacio="Esta ficha todavía no tiene cotas registradas: todas sus medidas son desconocidas."
        />
      </section>

      {interfaces ? (
        <section aria-labelledby="interfaces" className="flex flex-col gap-4">
          <h2 id="interfaces" className="font-grabado text-2xl tracking-grabado text-hueso">
            Interfaces
          </h2>
          <Interfaces lista={interfaces} />
        </section>
      ) : null}

      <section aria-labelledby="compatibilidad" className="flex flex-col gap-4">
        <h2 id="compatibilidad" className="font-grabado text-2xl tracking-grabado text-hueso">
          Compatibilidad
        </h2>
        <InsigniaCompatibilidad
          veredicto="desconocido"
          motivo="Las fichas todavía no calculan la compatibilidad: no afirmamos que encaje ni que no encaje."
          fuente={{ nombre: 'Taller6mm, motor pendiente' }}
          confianza="baja"
        />
      </section>

      {ficha.isDemo && conModelo ? <AvisoDemo ficha={ficha} /> : null}

      {ficha.notas && ficha.tipo !== 'part' && ficha.tipo !== 'replica' ? (
        <section aria-labelledby="notas" className="flex flex-col gap-3">
          <h2 id="notas" className="font-grabado text-2xl tracking-grabado text-hueso">
            Nota del catálogo
          </h2>
          <p className="max-w-lectura text-niebla">{ficha.notas}</p>
        </section>
      ) : null}
    </div>
  );
}
