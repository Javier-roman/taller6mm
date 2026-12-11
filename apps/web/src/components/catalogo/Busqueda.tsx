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
  // Las piezas aún no tienen marca ni plataforma en el catálogo: esos filtros se desactivan y se dice por qué.
  const soloPiezas = params.tipo === 'part';
  const motivo = 'Las piezas aún no tienen marca ni plataforma en el catálogo.';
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
            { valor: 'replica', texto: 'Réplicas de fabricante' },
            { valor: 'part', texto: 'Accesorios y piezas' },
          ]}
        />
        <Selector
          etiqueta="Marca"
          name="marca"
          disabled={soloPiezas}
          ayuda={
            soloPiezas
              ? motivo
              : 'Relación sin fuente: las marcas de cada plataforma son conocimiento general del sector.'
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
          disabled={soloPiezas}
          ayuda={
            soloPiezas
              ? motivo
              : 'Las piezas aún no declaran plataforma: con este filtro solo salen plataformas y réplicas.'
          }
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
  const { resultados, total, pagina, paginas, truncada } = respuesta;
  if (resultados.length === 0) {
    const sinReplicas = params.tipo === 'replica';
    return (
      <div className="t6-mensaje t6-mensaje--desconocido" data-estado-busqueda="vacio">
        <p>
          {sinReplicas
            ? 'No hay réplicas con estos criterios. Hoy solo hay unos pocos modelos ilustrativos: se añaden uno a uno, cada uno con su fuente.'
            : 'No hay resultados con estos criterios.'}
        </p>
        <p>
          {sinReplicas ? (
            <a href="/buscar?tipo=platform">Mira las plataformas catalogadas</a>
          ) : (
            <a href="/buscar">Quita los filtros</a>
          )}
          {sinReplicas ? '.' : ' o prueba con menos palabras.'}
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4" data-estado-busqueda="resultados">
      <p role="status" className="text-niebla">
        {total} {total === 1 ? 'resultado' : 'resultados'}
        {truncada ? ' (mostramos los primeros: afina la búsqueda)' : ''} · página {pagina} de {paginas}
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
              ) : null}
              <div className="flex min-w-0 flex-col gap-1">
                <a className="text-l text-hueso after:absolute after:inset-0 after:content-['']" href={r.href}>
                  {r.titulo}
                </a>
                {r.subtitulo ? <span className="text-s text-niebla">{r.subtitulo}</span> : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Chip sinIcono>{TIPO[r.tipo]}</Chip>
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
