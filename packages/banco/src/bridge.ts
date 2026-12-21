// Puente del iframe con la página del socio (ADR-0015 §5). Núcleo sin DOM: la ENVOLTURA (la página `/embed/banco`) le pasa
// `post` (que llama a `window.parent.postMessage(msg, targetOrigin)`) y los mensajes recibidos con su `origin` y si vienen
// del padre. Reglas:
//   - solo se atiende a quien viene de `window.parent` Y de un origen EXACTO de la lista del socio; el resto se ignora, sin
//     respuesta y sin error (no se le da pistas a quien sondea);
//   - no se envía NADA hasta que un mensaje válido de un origen permitido fije el destino: el `targetOrigin` es siempre ese
//     origen concreto, nunca `*`;
//   - todo lo que sale se vuelve a validar con el esquema saliente antes de enviarse.
import {
  type BuildTree,
  EMBED_ORIGIN_TAG,
  EMBED_PROTOCOL_VERSION,
  type IncomingEmbedMessage,
  MAX_EMBED_HEIGHT,
  type OutgoingEmbedMessage,
  OutgoingEmbedMessageSchema,
  type PartnerConfig,
  type PartnerTheme,
  parseIncomingEmbedMessage,
  THEME_TOKEN_KEYS,
} from '@taller6mm/compat';
import type { EvaluationReport } from './evaluator.ts';

export interface BridgeEvent {
  origin: string;
  data: unknown;
  /** `event.source === window.parent`. */
  fromParent: boolean;
}

export interface BridgeOptions {
  /** `PartnerConfig.allowedOrigins` (lista cerrada, sin comodines). */
  allowedOrigins: readonly string[];
  /** SKU del socio por slug de pieza (`PartnerConfig.skus`). */
  skus: PartnerConfig['skus'];
  post: (message: OutgoingEmbedMessage, targetOrigin: string) => void;
  onSetBuild: (build: BuildTree) => void;
  onSetTheme: (theme: PartnerTheme) => void;
  catalogEpoch: () => string;
  platformSlug: () => string | null;
}

export type ReceiveOutcome = 'ignored' | 'handled';

export interface EmbedBridge {
  receive(event: BridgeEvent): ReceiveOutcome;
  /** `false` si aún no hay socio con quien hablar. */
  notifyBuildChanged(build: BuildTree, report: EvaluationReport): boolean;
  notifyResize(height: number): boolean;
  /** Entrega al socio `{sku, url}` de una pieza. `false` si el socio no tiene SKU para ella. */
  requestShop(kind: 'go-to-shop' | 'add-to-cart', partSlug: string): boolean;
  readonly peerOrigin: string | null;
}

const envelope = { origen: EMBED_ORIGIN_TAG, v: EMBED_PROTOCOL_VERSION } as const;

export function createEmbedBridge(options: BridgeOptions): EmbedBridge {
  const allowed = new Set(options.allowedOrigins);
  let peer: string | null = null;

  const send = (message: unknown): boolean => {
    if (peer === null) return false;
    const valid = OutgoingEmbedMessageSchema.safeParse(message);
    if (!valid.success) return false;
    options.post(valid.data, peer);
    return true;
  };

  return {
    get peerOrigin() {
      return peer;
    },
    receive(event) {
      if (!event.fromParent || !allowed.has(event.origin)) return 'ignored';
      const parsed = parseIncomingEmbedMessage(event.data);
      if (!parsed.ok) return 'ignored';
      peer = event.origin;
      const msg: IncomingEmbedMessage = parsed.value;
      switch (msg.type) {
        case 'hello':
          send({
            ...envelope,
            type: 'ready',
            catalogEpoch: options.catalogEpoch(),
            platformSlug: options.platformSlug(),
          });
          break;
        case 'set-build':
          options.onSetBuild(msg.build);
          break;
        case 'set-theme':
          options.onSetTheme(msg.theme);
          break;
      }
      return 'handled';
    },
    notifyBuildChanged(build, report) {
      return send({
        ...envelope,
        type: 'build-changed',
        build,
        verdict: report.verdict,
        nodeVerdicts: report.nodes.map((n) => ({ nodeId: n.nodeId, verdict: n.verdict })),
      });
    },
    notifyResize(height) {
      const h = Math.max(0, Math.min(MAX_EMBED_HEIGHT, Math.ceil(Number.isFinite(height) ? height : 0)));
      return send({ ...envelope, type: 'resize', height: h });
    },
    requestShop(kind, partSlug) {
      const entry = Object.hasOwn(options.skus, partSlug) ? options.skus[partSlug] : undefined;
      if (!entry) return false;
      return send({ ...envelope, type: kind, partSlug, sku: entry.sku, url: entry.url });
    },
  };
}

/** Variables CSS del tema del socio: solo las seis claves enumeradas, con colores `#rrggbb` ya validados por el esquema. */
export function themeToCssVars(theme: PartnerTheme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of THEME_TOKEN_KEYS) {
    const value = theme[key];
    if (value !== undefined) out[`--t6m-partner-${key}`] = value;
  }
  return out;
}
