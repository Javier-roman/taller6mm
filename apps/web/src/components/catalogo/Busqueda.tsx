// Búsqueda del catálogo: formulario GET nativo (sin JS de cliente, funciona con teclado y sin hidratar) y
// lista de resultados con paginación. Cada resultado enlaza a una ficha real.
import type { OpcionFiltro, ParametrosBusqueda, RespuestaBusqueda, TipoBusqueda } from '@taller6mm/db/consultas';
import { Boton, BotonEnlace, Campo, Chip, InsigniaFidelidad, Selector } from '@taller6mm/ui/componentes';
import { InsigniaDemo } from './Ficha';

const TIPO: Record<TipoBusqueda, string> = { platform: 'Plataforma', replica: 'Réplica', part: 'Accesorio' };

export interface FiltrosDisponibles {
  marcas: OpcionFiltro[];
  plataformas: OpcionFiltro[];
}

export function FormularioBusqueda({ params, filtros }: { params: ParametrosBusqueda; filtros: FiltrosDisponibles }) {
  // Cada ayuda dice qué deja fuera el filtro: con accesorios, los genéricos (sin marca) y las familias de otra plataforma.
  const soloPiezas = params.tipo === 'part';
  return (
    <form method="get" action="/buscar" aria-label="Buscar en el catálogo" className="flex flex-col gap-4">
      <Campo etiqueta="Qué buscas" name="q" type="search" defaultValue={params.q} maxLength={80} autoComplete="off" />
      <div className="grid gap-4 tablet:grid-cols-3">
        <Selector
          etiqueta="Tipo"
          name="tipo"
          defaultValue={params.tipo ?? ''}
          marcador="Todos"
          opciones={[
            { valor: 'platform', texto: 'Plataformas' },
            { valor: 'replica', texto: 'Réplicas' },
            { valor: 'part', texto: 'Accesorios y piezas' },
          ]}
        />
        <Selector
          etiqueta="Marca"
          name="marca"
          ayuda={
            soloPiezas
              ? 'Solo salen los accesorios con ficha de su fabricante; los genéricos no tienen marca.'
              : 'En las plataformas, la marca es conocimiento general del sector, sin fuente.'
          }
          defaultValue={params.marca ?? ''}
          marcador="Todas"
          opciones={filtros.marcas.map((m) => ({ valor: m.valor, texto: m.texto }))}
        />
        <Selector
          etiqueta="Plataforma"
          name="plataforma"
          defaultValue={params.plataforma ?? ''}
          marcador="Todas"
          ayuda="En accesorios filtra por tipo de pieza: no comprueba si encaja en tu réplica."
          opciones={filtros.plataformas.map((p) => ({ valor: p.valor, texto: p.texto }))}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <Boton type="submit" variante="laton">
          Buscar
        </Boton>
        <BotonEnlace href="/buscar" variante="fantasma">
          Limpiar filtros
        </BotonEnlace>
      </div>
    </form>
  );
}

function enlacePagina(params: ParametrosBusqueda, pagina: number): string {
  const q = new URLSearchParams();
  if (params.q) q.set('q', params.q);
  if (params.tipo) q.set('tipo', params.tipo);
  if (params.marca) q.set('marca', params.marca);
  if (params.plataforma) q.set('plataforma', params.plataforma);
  if (pagina > 1) q.set('pagina', String(pagina));
  const s = q.toString();
  return s ? `/buscar?${s}` : '/buscar';
}

/** Miniatura 2D de una réplica por su slug (solo las que se pueden enseñar en este entorno). */
export type Miniaturas = Record<string, { url: string; ancho: number; alto: number }>;

export function ListaResultados({
  params,
  respuesta,
  miniaturas = {},
}: {
  params: ParametrosBusqueda;
  respuesta: RespuestaBusqueda;
  miniaturas?: Miniaturas;
}) {
  const { resultados, total, pagina, paginas, truncada, aproximada } = respuesta;
  if (resultados.length === 0) {
    const sinReplicas = params.tipo === 'replica';
    return (
      <div className="t6-mensaje t6-mensaje--desconocido" data-estado-busqueda="vacio">
        <p>
          {sinReplicas
            ? 'No hay réplicas con estos criterios. El catálogo está empezando: las réplicas se añaden una a una, cada una con su fuente.'
            : 'No hay resultados con estos criterios.'}
        </p>
        <p>
          {sinReplicas ? (
            <>
              <a href="/buscar?tipo=replica">Mira todas las réplicas</a> o{' '}
              <a href="/buscar?tipo=platform">las plataformas catalogadas</a>.
            </>
          ) : (
            <>
              <a href="/buscar">Quita los filtros</a>, prueba con una sola palabra («mira», «culata», «M4») o mira{' '}
              <a href="/buscar?tipo=replica">las réplicas</a> y <a href="/buscar?tipo=part">los accesorios</a>.
            </>
          )}
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4" data-estado-busqueda="resultados">
      <p role="status" className="text-niebla">
        {total} {total === 1 ? 'resultado' : 'resultados'}
        {truncada ? ' (mostramos los primeros: afina la búsqueda)' : ''} · página {pagina} de {paginas}
        {aproximada ? '. Ninguna ficha tiene todas las palabras: estas tienen alguna.' : ''}
      </p>
      <ul className="flex flex-col gap-3">
        {resultados.map((r) => (
          <li
            key={`${r.tipo}-${r.id}`}
            className="relative flex flex-wrap items-center justify-between gap-3 border border-acero bg-carbon px-6 py-4 hover:bg-grafito"
          >
            <div className="flex min-w-0 items-center gap-4">
              {r.tipo === 'replica' && miniaturas[r.id] ? (
                // Decorativa: el nombre del resultado ya está en el enlace de al lado.
                <img
                  src={miniaturas[r.id]?.url}
                  width={miniaturas[r.id]?.ancho}
                  height={miniaturas[r.id]?.alto}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-16 w-24 flex-none rounded-m border border-trazo-fuerte bg-negro-pavonado object-contain"
                />
              ) : r.tipo === 'replica' ? (
                // Mismo hueco que la miniatura: la lista queda alineada y se ve que falta la imagen, no que ha fallado.
                <span className="flex h-16 w-24 flex-none items-center justify-center rounded-m border border-dashed border-trazo-fuerte text-xs text-niebla">
                  Sin imagen
                </span>
              ) : null}
              <div className="flex min-w-0 flex-col gap-1">
                <a className="text-l text-hueso after:absolute after:inset-0 after:content-['']" href={r.href}>
                  {r.titulo}
                </a>
                {r.subtitulo ? <span className="text-s text-niebla">{r.subtitulo}</span> : null}
                {r.medidas > 0 ? (
                  <span className="text-s text-cota" data-medidas={r.medidas}>
                    {r.medidas === 1
                      ? '1 dato publicado, con su fuente'
                      : `${r.medidas} datos publicados, con su fuente`}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {params.tipo ? null : <Chip sinIcono>{TIPO[r.tipo]}</Chip>}
              <InsigniaFidelidad nivel={r.nivel} />
              {r.isDemo ? <InsigniaDemo /> : null}
            </div>
          </li>
        ))}
      </ul>
      {paginas > 1 ? (
        <nav aria-label="Paginación" className="flex items-center gap-3">
          {pagina > 1 ? (
            <BotonEnlace href={enlacePagina(params, pagina - 1)} variante="acero" rel="prev">
              Anterior
            </BotonEnlace>
          ) : null}
          {pagina < paginas ? (
            <BotonEnlace href={enlacePagina(params, pagina + 1)} variante="acero" rel="next">
              Siguiente
            </BotonEnlace>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
