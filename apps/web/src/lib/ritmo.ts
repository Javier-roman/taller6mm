// Límite de ritmo de las lecturas públicas (docs/08 §6.2). Ventana fija en memoria del isolate: es un
// freno de mejor esfuerzo contra ráfagas desde una sola IP, no un límite global (cada isolate y cada
// ubicación de Cloudflare cuentan por separado). El límite fuerte llega con el lanzamiento (regla de
// ritmo de Cloudflare o Durable Object, docs/07). La clave es un hash de la IP: nunca se guarda ni se
// registra la dirección.
export interface Ventana {
  limite: number;
  /** Duración de la ventana en ms. */
  duracionMs: number;
}

export interface Veredicto {
  permitido: boolean;
  restantes: number;
  /** Segundos hasta que la ventana se reinicia (para `Retry-After`). */
  reintentarEn: number;
}

export class LimiteDeRitmo {
  readonly #ventana: Ventana;
  readonly #maxClaves: number;
  readonly #contadores = new Map<string, { inicio: number; usos: number }>();

  constructor(ventana: Ventana, maxClaves = 5000) {
    this.#ventana = ventana;
    this.#maxClaves = maxClaves;
  }

  comprobar(clave: string, ahora: number): Veredicto {
    let c = this.#contadores.get(clave);
    if (!c || ahora - c.inicio >= this.#ventana.duracionMs) {
      if (this.#contadores.size >= this.#maxClaves) this.#purgar(ahora);
      c = { inicio: ahora, usos: 0 };
      this.#contadores.set(clave, c);
    }
    c.usos += 1;
    const reintentarEn = Math.max(1, Math.ceil((c.inicio + this.#ventana.duracionMs - ahora) / 1000));
    return {
      permitido: c.usos <= this.#ventana.limite,
      restantes: Math.max(0, this.#ventana.limite - c.usos),
      reintentarEn,
    };
  }

  #purgar(ahora: number) {
    for (const [k, v] of this.#contadores) if (ahora - v.inicio >= this.#ventana.duracionMs) this.#contadores.delete(k);
    // Si todo sigue vigente (ataque con muchas IPs), se vacía: mejor perder cuentas que crecer sin límite.
    if (this.#contadores.size >= this.#maxClaves) this.#contadores.clear();
  }
}

/** Hash corto de la IP del cliente; sin IP (local) todas comparten la clave `anon`. */
export async function claveDeCliente(request: Request): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return 'anon';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 60 consultas por minuto y cliente: holgado para una persona y corto para un volcado. */
export const limiteBusqueda = new LimiteDeRitmo({ limite: 60, duracionMs: 60_000 });

/** Respuesta 429 si el cliente se pasó del límite; `null` si puede seguir. Sin datos personales en el cuerpo. */
export async function frenarSiProcede(
  request: Request,
  limite: LimiteDeRitmo = limiteBusqueda,
): Promise<Response | null> {
  const v = limite.comprobar(await claveDeCliente(request), Date.now());
  if (v.permitido) return null;
  return new Response('Demasiadas consultas seguidas. Espera un momento y vuelve a intentarlo.', {
    status: 429,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'retry-after': String(v.reintentarEn),
      'cache-control': 'no-store',
    },
  });
}
