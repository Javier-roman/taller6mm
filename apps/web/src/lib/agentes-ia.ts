// Agentes de IA que robots.txt cierra por completo: ÚNICO sitio donde se mantiene la lista (docs/08 §6.4).
// La lista es una petición cortés, no una barrera: solo la cumplen los rastreadores que respetan robots.txt. Los nombres
// son los tokens de User-Agent que cada operador documenta públicamente; se revisa cada trimestre (el panorama cambia
// rápido) y al añadir uno se anota operador y para qué sirve, no solo el nombre.
//
// Criterio: la política de contenido es `search=yes, ai-input=no, ai-train=no`. Se cierran, por tanto, los agentes de
// entrenamiento, los que alimentan respuestas de IA (índices «de IA» y recuperación para asistentes) y los que lo
// hacen a petición de una persona; los buscadores clásicos (Googlebot, Bingbot…) siguen permitidos.

export type FinalidadAgente =
  /** Recoge contenido para entrenar o ajustar modelos. */
  | 'entrenamiento'
  /** Índice de un buscador o asistente de IA: sus respuestas citan o resumen el contenido (`ai-input`). */
  | 'indice-ia'
  /** Descarga una página a petición de una persona que usa un asistente (`ai-input`). */
  | 'asistente'
  /** Token de control que no rastrea por sí mismo: el operador lo consulta para decidir si usa lo que ya recogió. */
  | 'control';

export interface AgenteIa {
  /** Token de User-Agent tal como se escribe en robots.txt. */
  readonly agente: string;
  readonly operador: string;
  readonly finalidad: FinalidadAgente;
}

export const AGENTES_IA: readonly AgenteIa[] = [
  { agente: 'GPTBot', operador: 'OpenAI', finalidad: 'entrenamiento' },
  { agente: 'OAI-SearchBot', operador: 'OpenAI', finalidad: 'indice-ia' },
  { agente: 'ChatGPT-User', operador: 'OpenAI', finalidad: 'asistente' },
  { agente: 'ClaudeBot', operador: 'Anthropic', finalidad: 'entrenamiento' },
  { agente: 'Claude-SearchBot', operador: 'Anthropic', finalidad: 'indice-ia' },
  { agente: 'Claude-User', operador: 'Anthropic', finalidad: 'asistente' },
  { agente: 'anthropic-ai', operador: 'Anthropic', finalidad: 'entrenamiento' },
  { agente: 'Google-Extended', operador: 'Google', finalidad: 'control' },
  { agente: 'Applebot-Extended', operador: 'Apple', finalidad: 'control' },
  { agente: 'PerplexityBot', operador: 'Perplexity', finalidad: 'indice-ia' },
  { agente: 'Perplexity-User', operador: 'Perplexity', finalidad: 'asistente' },
  { agente: 'Meta-ExternalAgent', operador: 'Meta', finalidad: 'entrenamiento' },
  { agente: 'Meta-ExternalFetcher', operador: 'Meta', finalidad: 'asistente' },
  { agente: 'Bytespider', operador: 'ByteDance', finalidad: 'entrenamiento' },
  { agente: 'CCBot', operador: 'Common Crawl', finalidad: 'entrenamiento' },
  { agente: 'Amazonbot', operador: 'Amazon', finalidad: 'indice-ia' },
  { agente: 'cohere-ai', operador: 'Cohere', finalidad: 'entrenamiento' },
  { agente: 'Diffbot', operador: 'Diffbot', finalidad: 'entrenamiento' },
  { agente: 'DuckAssistBot', operador: 'DuckDuckGo', finalidad: 'asistente' },
  { agente: 'MistralAI-User', operador: 'Mistral AI', finalidad: 'asistente' },
  { agente: 'ImagesiftBot', operador: 'Imagesift', finalidad: 'entrenamiento' },
  { agente: 'Omgilibot', operador: 'Webz.io', finalidad: 'entrenamiento' },
  { agente: 'Timpibot', operador: 'Timpi', finalidad: 'entrenamiento' },
  { agente: 'img2dataset', operador: 'LAION (herramienta)', finalidad: 'entrenamiento' },
] as const;
