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
      {c.estado === 'cited' ? <span className="t6-sr"> (citada, no oficial)</span> : null}
      {c.nota ? <span className="mt-1 block font-interfaz text-xs text-niebla">{c.nota}</span> : null}
    </span>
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
        El catálogo todavía no cita ninguna fuente para decir qué interfaz lleva cada plataforma o pieza: puede haber
        errores hasta que se verifique una a una. La fuente que ves en cada norma es la de la norma, no la de la
        relación.
      </Aviso>
      {[...grupos].map(([grupo, items]) => (
        <section key={grupo} aria-label={grupo} data-grupo-interfaz={grupo}>
          <h3 className="mb-2 font-rotulo text-s uppercase tracking-rotulo text-fde">{grupo}</h3>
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
                  <Chip tono="desconocido">Relación sin fuente</Chip>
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

/** Hueco del visor: honesto. Aún no hay modelo 3D publicable; cuando exista se enchufa aquí sin tocar la ficha. */
/** Texto con sus URL https como enlaces (la atribución CC lleva la ficha del modelo y la licencia). Nada se interpreta como HTML. */
function TextoConEnlaces({ texto }: { texto: string }) {
  const partes = texto.split(/(https:\/\/[^\s)»"]+)/);
  return (
    <>
      {partes.map((parte, i) => {
        if (!/^https:\/\//.test(parte)) return parte;
        const url = parte.replace(/[.,;]+$/, '');
        const cola = parte.slice(url.length);
        return (
          <span key={i}>
            <a href={url} rel="noopener noreferrer nofollow" target="_blank" className="break-all">
              {url}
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

/** Procedencia visible del modelo 3D de una réplica: licencia, atribución exacta y «derivada de…». Solo con el activo visible. */
function OrigenDelModelo({ activo }: { activo: ActivoVista }) {
  return (
    <section aria-label="Origen y licencia del modelo" className="flex flex-col gap-3" data-origen-modelo>
      <h3 className="font-rotulo text-s uppercase tracking-rotulo text-fde">Origen y licencia del modelo</h3>
      <dl className="m-0">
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
            <span data-derivada>{activo.derivada}</span>
          </Dato>
        ) : null}
      </dl>
    </section>
  );
}

/** Aviso, estado de publicación y procedencia del modelo 3D de una réplica: debajo del visor, a todo el ancho. */
function SeccionModelo({ activo }: { activo: ActivoVista }) {
  return (
    <section aria-labelledby="modelo" className="flex flex-col gap-4" data-seccion-modelo>
      <h2 id="modelo" className="font-grabado text-2xl tracking-grabado text-hueso">
        Sobre el modelo 3D
      </h2>
      <Aviso tipo="provisional" titulo="Modelo ilustrativo">
        Proporciones aproximadas, sin medidas: es una forma ilustrativa a partir de un modelo 3D de licencia abierta, no
        la réplica exacta de ningún fabricante ni modelo comercial. No mostramos ninguna cota que no tenga fuente.
      </Aviso>
      {activo.estado === 'preview' ? (
        <p className="max-w-lectura text-niebla" data-estado-publicacion="preview">
          <Chip tono="aviso" sinIcono>
            Solo en la versión de pruebas
          </Chip>{' '}
          Este modelo está pendiente de la revisión de su procedencia y aún no se publica.
        </p>
      ) : null}
      <OrigenDelModelo activo={activo} />
    </section>
  );
}

function Visor({ ficha, children }: { ficha: Ficha; children?: ReactNode }) {
  const nivel = ficha.tipo === 'platform' ? null : ficha.nivel;
  const activo = ficha.tipo === 'platform' ? null : ficha.activo;
  // Con modelo servible (estado visible en este entorno) el visor sustituye al hueco «próximamente».
  const conModelo = ficha.tipo === 'replica' && activo?.visible === true && children != null;
  return (
    <Placa as="div" titulo="Visor" nivelTitulo={2} codigo="VIS-01" className="h-full">
      {conModelo ? (
        children
      ) : (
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
              : 'Todavía no hay un modelo de esta pieza. No mostramos una forma genérica haciéndola pasar por la real.'}
          </p>
        </div>
      )}
      <div className="flex flex-col items-start gap-3">
        <InsigniaFidelidad nivel={nivel} />
        {nivel ? (
          // Un solo vocabulario (ADR-0011): código + etiqueta de `fidelityLabel`; la descripción larga va en la insignia.
          <p className="text-s text-niebla" data-etiqueta-nivel={fidelityLabel(nivel)}>
            Representación {fidelityLabel(nivel)}.
          </p>
        ) : (
          <p className="text-s text-niebla">Sin representación verificada de esta plataforma.</p>
        )}
        {conModelo ? (
          <p className="text-s text-niebla" data-aviso-ilustrativo>
            Modelo ilustrativo: proporciones aproximadas, sin medidas.
          </p>
        ) : null}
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
      <Rotulo tinta="laton" tamano="s" as="p">
        {TIPO[ficha.tipo]}
      </Rotulo>
      <h1 className="font-grabado text-3xl tracking-grabado text-hueso tablet:text-4xl">{ficha.nombre}</h1>
      <div className="flex flex-wrap items-center gap-2">
        {ficha.isDemo ? <InsigniaDemo /> : null}
        {ficha.tipo === 'platform' ? <Chip sinIcono>{ficha.familia}</Chip> : null}
        {ficha.tipo === 'replica' ? (
          <>
            {ficha.marca ? <Chip sinIcono>{ficha.marca}</Chip> : <Desconocido>Marca desconocida</Desconocido>}
            <Chip sinIcono>{ficha.plataforma.nombre}</Chip>
          </>
        ) : null}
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
          <Dato etiqueta="Marca">{ficha.marca ?? <Desconocido />}</Dato>
          <Dato etiqueta="Modelo">{ficha.modelo}</Dato>
          <Dato etiqueta="Plataforma">
            <a href={`/plataformas/${ficha.plataforma.id}`}>{ficha.plataforma.nombre}</a>
          </Dato>
          <Dato etiqueta="Mecanismo">{ficha.mecanismo ?? <Desconocido />}</Dato>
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

export function FichaCatalogo({ ficha, children }: { ficha: Ficha; children?: ReactNode }) {
  const interfaces = ficha.tipo === 'replica' ? null : ficha.interfaces;
  return (
    <div className="mx-auto flex max-w-pagina flex-col gap-12 px-4 py-8 tablet:px-8 tablet:py-12">
      <Cabecera ficha={ficha} />

      {ficha.isDemo ? (
        <Aviso tipo="provisional" titulo="Datos de ejemplo">
          Esta ficha sale del catálogo de demostración. Las cotas llevan su fuente, pero ninguna se ha verificado a
          calibre sobre la pieza real.
        </Aviso>
      ) : null}

      <div className="grid gap-8 escritorio:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Visor ficha={ficha}>{children}</Visor>
        <Placa as="section" titulo="Datos" nivelTitulo={2} codigo="DAT-01">
          <DatosGenerales ficha={ficha} />
        </Placa>
      </div>

      {ficha.tipo === 'replica' && ficha.activo?.visible && children != null ? (
        <SeccionModelo activo={ficha.activo} />
      ) : null}

      <section aria-labelledby="cotas" className="flex flex-col gap-4">
        <h2 id="cotas" className="font-grabado text-2xl tracking-grabado text-hueso">
          Cotas
        </h2>
        <p className="max-w-lectura text-niebla">
          Solo mostramos una medida si tiene fuente, confianza y fecha de comprobación. Lo que no sabemos aparece como
          desconocido: nunca lo rellenamos.
        </p>
        <TablaCotas
          cotas={ficha.cotas}
          vacio="Esta ficha todavía no tiene cotas registradas: todas sus medidas son desconocidas."
        />
      </section>

      {ficha.tipo === 'platform' ? (
        <section aria-labelledby="replicas" className="flex flex-col gap-4">
          <h2 id="replicas" className="font-grabado text-2xl tracking-grabado text-hueso">
            Réplicas de fabricante
          </h2>
          {ficha.replicas.length ? (
            <ul className="flex flex-col gap-2">
              {ficha.replicas.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3">
                  <a href={`/replicas/${r.id}`}>{r.titulo}</a>
                  <InsigniaFidelidad nivel={r.nivel} compacta />
                </li>
              ))}
            </ul>
          ) : (
            <p className="t6-mensaje t6-mensaje--desconocido">
              Todavía no hay modelos concretos de fabricante catalogados para esta plataforma. Se añadirán cuando cada
              uno tenga su fuente.
            </p>
          )}
        </section>
      ) : null}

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
          motivo="El motor de compatibilidad aún no está activo: no afirmamos que encaje ni que no encaje."
          fuente={{ nombre: 'Taller6mm, motor pendiente' }}
          confianza="baja"
        />
      </section>

      {ficha.notas && ficha.tipo !== 'part' ? (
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
