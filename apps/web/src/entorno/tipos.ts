// Entorno de ejecución de la web (ADR-0013): lo que las páginas, el middleware y los endpoints necesitan de la
// plataforma, expresado con los contratos de `@taller6mm/platform` y sin saber si corren en Cloudflare o en Node.
// Hay UNA función de composición por destino (`cloudflare.ts` y `node.ts`); el alias `#entorno` (astro.config.mjs) elige
// cuál entra en la build según `TALLER6MM_TARGET`, de modo que el código de Node nunca llega al Worker ni al revés.
import type { AlmacenDatos, LectorObjetos, LimitadorRitmo, Reloj } from '@taller6mm/platform';
import type { NombreLimite } from '../lib/ritmo';

export interface EntornoWeb {
  /** Las tres bases (`core`, `mercado` y `busqueda`), con la forma de D1. */
  readonly CORE: AlmacenDatos;
  readonly MERCADO: AlmacenDatos;
  readonly BUSQUEDA: AlmacenDatos;
  /** Vistas y modelos horneados (bucket `VISTAS` en R2; carpeta `objetos/` en Node). Solo lectura; opcional. */
  readonly VISTAS: LectorObjetos | undefined;
  /** `local`, `preview` o `production`. Cualquier otro valor se trata como producción (falla cerrado). */
  readonly ENVIRONMENT: string;
  readonly SITE_ORIGIN: string | undefined;
  readonly RITMO_SECRET: string | undefined;
  /** Dirección de contacto para avisos legales y retirada de contenido (`/condiciones`). Configuración, no secreto; sin ella la página remite al repositorio. */
  readonly CONTACTO_LEGAL: string | undefined;
  /** Secreto de la Trastienda (HMAC de CSRF, ip_hash y correos): variable de entorno o `wrangler secret`, ≥ 32 caracteres. Sin él, la Trastienda no existe (404). */
  readonly TRASTIENDA_SECRET: string | undefined;
  readonly reloj: Reloj;
  /** Cabecera que lleva la IP del cliente: `cf-connecting-ip` en Cloudflare; en Node, la interna que fija el servidor tras resolver el proxy. */
  readonly cabeceraIpCliente: string;
  /** Límite de ritmo propio de la plataforma (en Node, SQLite compartido). Sin él se usa el contador en memoria del isolate. */
  readonly limitadorRitmo: ((nombre: NombreLimite) => LimitadorRitmo) | undefined;
}
