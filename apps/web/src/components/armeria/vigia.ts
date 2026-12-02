// Vigía de rendimiento de las escenas (docs/02 §3.6: ≥ 30 FPS o póster). TS puro.
//
// Mira los últimos 2 s de fotogramas seguidos (un hueco de más de 1 s es reposo de la escena, que pinta bajo
// demanda, no un fotograma lento) y avisa una sola vez si la media se queda por debajo del umbral durante 2,5 s.
// Cuenta también los fotogramas largos: son justo los que delatan a un equipo que no llega (auditor-rendimiento).
export function crearVigia(umbral = 30, paciencia = 2500, ventana = 1.5) {
  let desde: number | null = null;
  let avisado = false;
  /** `fotogramas`: duraciones en s; `activo`: si se vigila ahora (no durante la intro); `ahora` en ms. */
  return (fotogramas: readonly number[], activo: boolean, ahora: number): boolean => {
    if (avisado || !activo) {
      desde = null;
      return false;
    }
    let suma = 0;
    let n = 0;
    for (let i = fotogramas.length - 1; i >= 0 && suma < Math.max(2, ventana); i--) {
      const d = fotogramas[i] ?? 0;
      if (d > 1) break;
      suma += d;
      n++;
    }
    if (suma < ventana || n < 3) return false;
    if (n / suma >= umbral) {
      desde = null;
      return false;
    }
    desde ??= ahora;
    if (ahora - desde < paciencia) return false;
    avisado = true;
    return true;
  };
}

/**
 * Vigía rápido (auditoría de rendimiento S3): si en el primer segundo de escena la media no llega a 15 FPS, el equipo no
 * va a sostener la escena; mejor el póster cuanto antes que cuatro segundos de página atascada.
 */
export const crearVigiaRapido = () => crearVigia(15, 0, 0.75);

/** Renderizadores por software (SwiftShader, llvmpipe, Microsoft Basic Render…): el nivel B no compensa en ellos. */
export const esRenderizadorSoftware = (nombre: string) =>
  /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe/i.test(nombre);
