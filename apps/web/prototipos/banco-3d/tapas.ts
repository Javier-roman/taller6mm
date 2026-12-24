// Tapas abatibles del punto rojo micro. El modelo las trae colgando por debajo y con un eje tan fino que parecían discos sueltos:
// aquí se pasan arriba, de pie, y se les dibuja la bisagra (tres nudillos y su pasador). Forma ilustrativa, sin medidas de nadie.
import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';

/** Altura del eje del tubo, en metros. */
const EJE = 0.032;
/** Eje de cada bisagra ya arriba, hacia dónde abre, cuánto sube ahora la tapa y cuánto debe subir (grados). */
const TAPAS = {
  tapa_del: { x: 0.0342, y: 0.0482, s: 1, era: 22, queda: 68 },
  tapa_tras: { x: -0.0342, y: 0.0478, s: -1, era: 10, queda: 70 },
} as const;
const ACERO = { color: 0x3a3b3f, metalness: 0.9, roughness: 0.38 };

export function abreTapas(modelo: Group) {
  modelo.updateMatrixWorld(true);
  for (const [nombre, t] of Object.entries(TAPAS)) {
    const o = modelo.getObjectByName(nombre);
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) continue;
    // Malla nueva en metros: la original viene en enteros y no admite giros pequeños.
    const g = new BufferGeometry();
    const pos = o.geometry.getAttribute('position');
    const nor = o.geometry.getAttribute('normal');
    const P = new Float32Array(pos.count * 3);
    const N = new Float32Array(pos.count * 3);
    const era = MathUtils.degToRad(t.era);
    const giro = MathUtils.degToRad(t.queda - t.era);
    const p = new Vector3();
    const n = new Vector3();
    const eje = new Vector3(0, 0, t.s);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      n.fromBufferAttribute(nor, i).transformDirection(o.matrixWorld);
      // Media vuelta alrededor del tubo: el aro queda igual y la bisagra pasa arriba.
      p.set(p.x - t.x, 2 * EJE - p.y - t.y, -p.z);
      n.set(n.x, -n.y, -n.z);
      // Solo gira lo que está más allá del eje; el cuello se dobla en dos milímetros y lo cubren los nudillos.
      const lejos = p.x * t.s * Math.cos(era) + p.y * Math.sin(era);
      const a = giro * MathUtils.smoothstep(lejos, 0, 0.0022);
      p.applyAxisAngle(eje, a);
      n.applyAxisAngle(eje, a);
      p.toArray(P, i * 3);
      n.toArray(N, i * 3);
    }
    g.setAttribute('position', new BufferAttribute(P, 3));
    g.setAttribute('normal', new BufferAttribute(N, 3));
    g.setIndex(o.geometry.index);
    const nueva = new Mesh(g, o.material.clone());
    nueva.name = nombre;
    nueva.position.set(t.x, t.y, 0);
    const bisagra = new Group();
    bisagra.name = `bisagra_${nombre}`;
    bisagra.position.set(t.x, t.y, 0);
    const cilindro = (radio: number, largo: number, z: number, material: MeshStandardMaterial) => {
      const c = new Mesh(new CylinderGeometry(radio, radio, largo, 28).rotateX(Math.PI / 2), material);
      c.position.z = z;
      bisagra.add(c);
    };
    for (const z of [-0.0057, 0, 0.0057]) cilindro(0.0027, 0.0053, z, nueva.material);
    cilindro(0.0012, 0.0184, 0, new MeshStandardMaterial(ACERO));
    for (const m of [nueva, ...bisagra.children])
      if (m instanceof Mesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    o.removeFromParent();
    o.geometry.dispose();
    o.material.dispose();
    modelo.add(nueva, bisagra);
  }
}
