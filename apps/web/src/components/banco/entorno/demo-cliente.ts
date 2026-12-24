// Isla de /demo/banco: el entorno con el catálogo de EJEMPLO. `?estado=` abre directamente cada situación para poder juzgarla.
import { alinear, arrancar, raizBanco } from './arranque';
import { catalogoDemo, catalogoDemoVarias, montajeDemo } from './demo';

const estado = new URLSearchParams(location.search).get('estado');
const { store, entorno, avisos } = arrancar(raizBanco(), { enlace: () => location.href, ficticio: () => true });

const abrirBanco = () => {
  store.setSnapshot(estado === 'vacio' ? catalogoDemoVarias() : catalogoDemo());
  if (!store.$build.get() && estado !== 'vacio') store.load(montajeDemo('montada'));
  entorno.listo([...avisos, ...alinear(store)]);
  if (estado === 'no-encaja') entorno.abrir('optic', 'visor-anillas-11');
  if (estado === 'no-se') entorno.abrir('optic', 'prisma-compacto');
  if (estado === 'adaptador') entorno.abrir('optic', 'mini-reflex');
  if (estado === 'ranura') entorno.abrir('optic');
  if (estado === 'lista') entorno.verLista(true);
};

if (estado === 'error')
  entorno.error(
    'No se ha podido cargar el catálogo',
    'Puede ser la conexión. Tu montaje está guardado en el enlace.',
    () => {
      abrirBanco();
    },
  );
else if (estado !== 'cargando') abrirBanco();
