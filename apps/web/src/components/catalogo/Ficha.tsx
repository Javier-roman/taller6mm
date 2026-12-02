// Ficha de réplica, plataforma o accesorio (Fase 2, C3). Se renderiza en el servidor, sin isla: es HTML
// puro (SEO, rendimiento, teclado). Reglas de honestidad (ADR-0011): el nivel del asset siempre se ve,
// los datos de ejemplo llevan DEMO, lo desconocido lo dice y ninguna cota aparece sin su fuente.

import type { FichaPieza, FichaPlataforma, FichaReplica, InterfazVista } from '@taller6mm/db/consultas';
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
    <div className="flex flex-col gap-1 border-b border-acero py-3 tablet:flex-row tablet:gap-6">
      <dt className="w-44 shrink-0 text-s text-niebla">{etiqueta}</dt>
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
    </span>
  );
}

function TablaCotas({ cotas, vacio }: { cotas: CotaVista[]; vacio: string }) {
  return (
    <Tabla
      titulo="Cotas con fuente"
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

function Interfaces({ lista }: { lista: InterfazVista[] }) {
  const rol = { offers: 'Ofrece', requires: 'Requiere', unspecified: 'Expone' } as const;
  const estado = {
    verified: <Chip tono="ok">Con fuente</Chip>,
    pending: <Chip tono="aviso">Pendiente de fuente</Chip>,
    proposed: <Chip tono="desconocido">Propuesta, sin ficha</Chip>,
  } as const;
  return lista.length === 0 ? (
    <p className="t6-mensaje t6-mensaje--desconocido">
      Interfaces desconocidas: el catálogo todavía no dice qué ofrece o requiere.
    </p>
  ) : (
    <ul className="flex flex-col gap-2">
      {lista.map((i) => (
        <li key={`${i.id}-${i.rol}`} className="flex flex-wrap items-center gap-3 border-b border-acero py-2">
          <span className="text-niebla">{rol[i.rol as keyof typeof rol] ?? 'Expone'}</span>
          <span className="text-hueso">{i.nombre}</span>
          {estado[i.estado]}
        </li>
      ))}
    </ul>
  );
}

/** Hueco del visor: honesto. Aún no hay modelo 3D publicable; cuando exista se enchufa aquí sin tocar la ficha. */
function Visor({ ficha }: { ficha: Ficha }) {
  const nivel = ficha.tipo === 'platform' ? null : ficha.nivel;
  const activo = ficha.tipo === 'platform' ? null : ficha.activo;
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
            ? `Hay un modelo ${activo.vista.toUpperCase()} interno (${activo.textoLicencia ?? activo.licencia}), pero todavía no se publica.`
            : 'Todavía no hay un modelo de esta pieza. No mostramos una forma genérica haciéndola pasar por la real.'}
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <InsigniaFidelidad nivel={nivel} />
        {nivel ? (
          <p className="text-s text-niebla" data-etiqueta-nivel={fidelityLabel(nivel)}>
            Representación <strong className="text-hueso">{fidelityLabel(nivel)}</strong>
            {nivel === 'T0'
              ? ': forma generada con parámetros propios, no es la pieza real ni lleva cotas del fabricante.'
              : '.'}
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
      <Rotulo tinta="laton" tamano="s" as="p">
        {TIPO[ficha.tipo]}
      </Rotulo>
      <h1 className="font-grabado text-3xl tracking-grabado text-hueso tablet:text-4xl">{ficha.nombre}</h1>
      <div className="flex flex-wrap items-center gap-2">
        {ficha.isDemo ? <InsigniaDemo /> : null}
        {ficha.tipo === 'platform' ? <Chip sinIcono>{ficha.familia}</Chip> : null}
        {ficha.tipo === 'replica' ? (
          <>
            <Chip sinIcono>{ficha.marca}</Chip>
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
          <Dato etiqueta="Marca">{ficha.marca}</Dato>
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
            <Desconocido>Desconocidas</Desconocido>
          </Dato>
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

export function FichaCatalogo({ ficha }: { ficha: Ficha }) {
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
        <Visor ficha={ficha} />
        <Placa as="section" titulo="Datos" nivelTitulo={2} codigo="DAT-01">
          <DatosGenerales ficha={ficha} />
        </Placa>
      </div>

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
                <li key={r.id}>
                  <a href={`/replicas/${r.id}`}>{r.titulo}</a>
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

      {ficha.notas ? (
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
