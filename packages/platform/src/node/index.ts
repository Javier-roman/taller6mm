// Implementaciones de Node (servidor propio, ADR-0013). Solo para código que corre en Node: nunca desde el Worker.
export { almacenObjetosEnFicheros } from './ficheros.ts';
export { migrarCarpeta, type ResultadoMigracion } from './migraciones.ts';
export { LimitadorRitmoSqlite } from './ritmo.ts';
export { BaseDeDatosNode } from './sqlite.ts';
export { type EntradaVolcado, type ResultadoVolcado, volcarObjetos } from './volcado.ts';
