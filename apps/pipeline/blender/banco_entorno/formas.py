# Taller de formas del entorno del Banco: polígonos con esquinas redondeadas, extrusiones, tornos, «lofts» y booleanas,
# en milímetros y con biselado. Todo es geometría propia y paramétrica: no se importa ninguna malla (docs/05).
# Ejes de la réplica: +X boca, +Y arriba, +Z hacia el lado derecho (el que mira a la cámara: la réplica descansa en el banco).
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

MM = 0.001
# Malla ligera para la web: biseles de un segmento (las normales ponderadas hacen el resto). Lo activa `exportar.py`.
LIGERO = False


def redondear(puntos, pasos=5):
    """[(x, y) | (x, y, radio)] → contorno con las esquinas redondeadas por un arco (Bézier cuadrática)."""
    n = len(puntos)
    salida = []
    for i, p in enumerate(puntos):
        r = p[2] if len(p) > 2 else 0
        v = Vector((p[0], p[1]))
        if r <= 0:
            salida.append(v)
            continue
        a = Vector(puntos[i - 1][:2])
        b = Vector(puntos[(i + 1) % n][:2])
        da, db = a - v, b - v
        ra = min(r, da.length * 0.49)
        rb = min(r, db.length * 0.49)
        p0, p1 = v + da.normalized() * ra, v + db.normalized() * rb
        for k in range(pasos + 1):
            t = k / pasos
            salida.append(p0 * (1 - t) ** 2 + v * (2 * t * (1 - t)) + p1 * t * t)
    limpio = []
    for v in salida:
        if not limpio or (v - limpio[-1]).length > 0.02:
            limpio.append(v)
    return limpio


def _objeto(nombre, bm, material, bisel, segmentos, angulo):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    malla = bpy.data.meshes.new(nombre)
    bm.to_mesh(malla)
    bm.free()
    ob = bpy.data.objects.new(nombre, malla)
    bpy.context.scene.collection.objects.link(ob)
    if material is not None:
        malla.materials.append(material)
    ob["bisel"] = float(bisel)
    ob["segmentos"] = int(segmentos)
    ob["angulo"] = float(angulo)
    return ob


def extruir(nombre, puntos, z0, z1, material, bisel=0.8, segmentos=3, pasos=5, angulo=32, plano="xy"):
    """Extruye un contorno. `plano` dice en qué ejes está dibujado: xy (extrusión en z), yz (en x) o xz (en y)."""
    pts = redondear(puntos, pasos)
    bm = bmesh.new()

    def en(p, h):
        if plano == "xy":
            return Vector((p.x, p.y, h)) * MM
        if plano == "yz":
            return Vector((h, p.y, p.x)) * MM
        return Vector((p.x, h, p.y)) * MM

    abajo = [bm.verts.new(en(p, z0)) for p in pts]
    arriba = [bm.verts.new(en(p, z1)) for p in pts]
    bm.faces.new(abajo[::-1])
    bm.faces.new(arriba)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((abajo[i], abajo[j], arriba[j], arriba[i]))
    return _objeto(nombre, bm, material, bisel, segmentos, angulo)


def caja(nombre, x0, x1, y0, y1, z0, z1, material, bisel=0.8, segmentos=3):
    return extruir(nombre, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, material, bisel, segmentos)


def torno(nombre, perfil, material, centro=(0, 0, 0), eje="x", lados=64, bisel=0.5, segmentos=2, angulo=32):
    """Sólido de revolución. `perfil` = [(posición en el eje, radio)] de un extremo al otro (cerrado con tapas)."""
    bm = bmesh.new()
    cx, cy, cz = centro
    anillos = []
    for h, r in perfil:
        anillo = []
        for k in range(lados):
            t = 2 * math.pi * k / lados
            a, b = r * math.cos(t), r * math.sin(t)
            if eje == "x":
                p = (cx + h, cy + a, cz + b)
            elif eje == "y":
                p = (cx + a, cy + h, cz + b)
            else:
                p = (cx + a, cy + b, cz + h)
            anillo.append(bm.verts.new(Vector(p) * MM))
        anillos.append(anillo)
    for a, b in zip(anillos, anillos[1:]):
        for k in range(lados):
            j = (k + 1) % lados
            bm.faces.new((a[k], a[j], b[j], b[k]))
    bm.faces.new(anillos[0][::-1])
    bm.faces.new(anillos[-1])
    return _objeto(nombre, bm, material, bisel, segmentos, angulo)


def superelipse(rx, rz, n=4.0, lados=48):
    pts = []
    for k in range(lados):
        t = 2 * math.pi * k / lados
        c, s = math.cos(t), math.sin(t)
        pts.append((rx * math.copysign(abs(c) ** (2 / n), c), rz * math.copysign(abs(s) ** (2 / n), s)))
    return pts


def loft(nombre, secciones, material, bisel=0.5, segmentos=2, angulo=40):
    """Une secciones con el mismo número de puntos 3D (mm)."""
    bm = bmesh.new()
    anillos = [[bm.verts.new(Vector(p) * MM) for p in s] for s in secciones]
    n = len(anillos[0])
    for a, b in zip(anillos, anillos[1:]):
        for k in range(n):
            j = (k + 1) % n
            bm.faces.new((a[k], a[j], b[j], b[k]))
    bm.faces.new(anillos[0][::-1])
    bm.faces.new(anillos[-1])
    return _objeto(nombre, bm, material, bisel, segmentos, angulo)


def tira(nombre, camino, grosor, z0, z1, material, bisel=0.8, segmentos=3):
    """Pletina doblada: contorno a los dos lados de una polilínea (guardamonte, gatillo, palancas)."""
    pts = [Vector(p[:2]) for p in camino]
    izq, der = [], []
    for i, p in enumerate(pts):
        a = pts[max(0, i - 1)]
        b = pts[min(len(pts) - 1, i + 1)]
        d = (b - a).normalized()
        n = Vector((-d.y, d.x)) * (grosor / 2)
        izq.append(p + n)
        der.append(p - n)
    contorno = [(p.x, p.y) for p in izq + der[::-1]]
    return extruir(nombre, contorno, z0, z1, material, bisel, segmentos)


def curva(puntos, pasos=10):
    """Catmull-Rom por los puntos dados (2D): polilínea suave."""
    p = [Vector(q) for q in puntos]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    salida = []
    for i in range(1, len(p) - 2):
        for k in range(pasos):
            t = k / pasos
            salida.append(
                0.5
                * (
                    2 * p[i]
                    + (p[i + 1] - p[i - 1]) * t
                    + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t
                    + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t**3
                )
            )
    salida.append(p[-2])
    return [(v.x, v.y) for v in salida]


def cortar(ob, *cortadores):
    """Resta booleana exacta. Los cortadores se borran."""
    for c in cortadores:
        m = ob.modifiers.new("corte", "BOOLEAN")
        m.operation = "DIFFERENCE"
        m.solver = "EXACT"
        m.object = c
    _hornear_modificadores(ob)
    for c in cortadores:
        bpy.data.objects.remove(c, do_unlink=True)
    return ob


def _hornear_modificadores(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    nueva = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    ob.modifiers.clear()
    ob.data = nueva


def girar(ob, grados, eje, centro):
    """Giro alrededor de un punto (mm), horneado en la malla."""
    c = Vector(centro) * MM
    m = Matrix.Translation(c) @ Matrix.Rotation(math.radians(grados), 4, eje) @ Matrix.Translation(-c)
    ob.data.transform(m)
    return ob


def mover(ob, x=0, y=0, z=0):
    ob.data.transform(Matrix.Translation(Vector((x, y, z)) * MM))
    return ob


def rail(nombre, x0, x1, material, base=22.4, lado="arriba"):
    """Raíl Picatinny (perfil MIL-STD-1913: 21,2 de ancho, ranura de 5,23 y paso de 10,01) pegado a una cara a `base` mm."""
    paso, ranura = 10.01, 5.23
    n = max(1, int((x1 - x0 + ranura) // paso))
    largo = n * paso - ranura
    ini = x0 + ((x1 - x0) - largo) / 2
    h = base
    cuello = [(-7.8, h - 0.6), (7.8, h - 0.6), (7.8, h + 5.6), (-7.8, h + 5.6)]
    diente = [
        (-7.8, h + 2.6),
        (7.8, h + 2.6),
        (10.6, h + 5.4),
        (10.6, h + 6.3),
        (8.3, h + 8.6),
        (-8.3, h + 8.6),
        (-10.6, h + 6.3),
        (-10.6, h + 5.4),
    ]
    obs = [extruir(f"{nombre}-cuello", cuello, x0, x1, material, 0.3, 1, plano="yz")]
    for i in range(n):
        a = ini + i * paso
        obs.append(extruir(f"{nombre}-d{i}", diente, a, a + paso - ranura, material, 0.45, 2, plano="yz"))
    giros = {"arriba": 0, "abajo": 180, "derecha": 90, "izquierda": -90}
    # +Y → +Z es un giro de +90° sobre X.
    for ob in obs:
        if giros[lado]:
            girar(ob, giros[lado], "X", (0, 0, 0))
    return obs


def terminar(ob):
    """Bisel, normales ponderadas y sombreado suave por ángulo: lo que separa una pieza mecanizada de un prisma de juguete."""
    if ob.get("terminado"):
        return ob
    if ob.get("bisel", 0) > 0:
        b = ob.modifiers.new("bisel", "BEVEL")
        b.width = ob["bisel"] * MM
        b.segments = 1 if LIGERO else ob["segmentos"]
        b.limit_method = "ANGLE"
        b.angle_limit = math.radians(ob["angulo"])
        b.use_clamp_overlap = True
        b.miter_outer = "MITER_ARC"
    _hornear_modificadores(ob)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(38))
    w = ob.modifiers.new("normales", "WEIGHTED_NORMAL")
    w.keep_sharp = True
    w.weight = 60
    _hornear_modificadores(ob)
    ob["terminado"] = True
    return ob


def unir(nombre, obs):
    """Termina cada objeto y los une en uno solo (una pieza del catálogo = un objeto con varios materiales)."""
    plano = []
    for o in obs:
        plano.extend(o if isinstance(o, list) else [o])
    for o in plano:
        terminar(o)
    with bpy.context.temp_override(active_object=plano[0], selected_editable_objects=plano, object=plano[0]):
        if len(plano) > 1:
            bpy.ops.object.join()
    plano[0].name = nombre
    return plano[0]
