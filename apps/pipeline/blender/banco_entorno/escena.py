# Entorno del Banco: tapete en penumbra visto desde arriba, con flexo cálido y tubos fríos. Hornea con Cycles la lámina
# de fondo y una capa por pieza (montada y suelta en el banco), y exporta los GLB de la vista 3D con las mismas mallas.
# Uso (desde cualquier carpeta):
#   blender --background --factory-startup --python escena.py -- --salida <carpeta>
#       --modo prueba|capas|fondo|glb|plantilla
#       [--ancho 2400] [--muestras 160] [--luz penumbra|plena] [--solo slug,slug] [--con slug,slug]
#       [--recorte x0,y0,x1,y1] [--gpu 1] [--atrezo 0]
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import formas
import materiales
import piezas
from formas import caja, cortar, extruir, girar, terminar, torno

# Marco del escenario (mm en el plano del banco): 1100 x 687,5 (16:10).
ANCHO_MM = 1100.0
ASPECTO = 16 / 10
DISTANCIA = 1.30
INCLINACION = 13.0
# Dónde descansa la réplica y a qué altura queda su eje (apoya sobre el raíl lateral).
REPLICA = (-16.0, 92.0, 33.0)


def argumentos():
    a = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    o = {
        "modo": "prueba",
        "salida": ".",
        "ancho": 1440,
        "muestras": 48,
        "luz": "penumbra",
        "solo": "",
        "con": "",
        "recorte": "",
        "gpu": 0,
        "atrezo": 1,
    }
    for k, v in zip(a[::2], a[1::2], strict=True):
        o[k.lstrip("-")] = type(o[k.lstrip("-")])(v)
    return o


def camara(escena):
    cam = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
    escena.collection.objects.link(cam)
    t = math.radians(INCLINACION)
    cam.location = (0, -DISTANCIA * math.sin(t), DISTANCIA * math.cos(t))
    cam.rotation_euler = (t, 0, 0)
    cam.data.sensor_width = 36
    cam.data.lens = 36 * DISTANCIA * 1000 / ANCHO_MM
    cam.data.clip_start = 0.05
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = DISTANCIA - 0.035
    cam.data.dof.aperture_fstop = 1.0
    escena.camera = cam
    return cam


def luces(escena, modo):
    def area(n, loc, hacia, tam, energia, color, forma="RECTANGLE", tam_y=None):
        d = bpy.data.lights.new(n, "AREA")
        d.shape = forma
        d.size = tam
        if tam_y:
            d.size_y = tam_y
        d.energy = energia
        d.color = color
        ob = bpy.data.objects.new(n, d)
        ob.location = loc
        ob.rotation_euler = (Vector(hacia) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        escena.collection.objects.link(ob)

    plena = modo == "plena"
    calido, frio = (1.0, 0.86, 0.69), (0.66, 0.83, 1.0)
    f = bpy.data.lights.new("flexo", "SPOT")
    f.energy = 44 if plena else 15
    f.color = calido
    f.shadow_soft_size = 0.045
    f.spot_size = math.radians(98)
    f.spot_blend = 1.0
    ob = bpy.data.objects.new("flexo", f)
    ob.location = (-0.17, 0.42, 0.70)
    ob.rotation_euler = (Vector((0.02, 0.0, 0)) - ob.location).to_track_quat("-Z", "Y").to_euler()
    escena.collection.objects.link(ob)
    k = 1.0 if plena else 0.30
    # Tubos: alargados, para que los planos mecanizados recojan una franja de reflejo y no un brillo redondo.
    area("tubo-a", (0.1, 0.62, 1.55), (0, 0.05, 0), 1.7, 7.0 * k, frio, tam_y=0.09)
    area("tubo-b", (0.35, -0.55, 1.35), (0.1, 0, 0), 1.3, 3.0 * k, frio, tam_y=0.08)
    # Contraluz rasante desde el fondo y la derecha: dibuja el canto superior de las piezas negras sobre el tapete.
    area("contra", (0.95, 0.42, 0.34), (0.1, 0.05, 0.03), 0.5, 5.0 * k, frio, tam_y=0.25)
    area("rasante", (0.0, 1.05, 0.42), (0.0, -0.1, 0.02), 1.6, 9.0 * k, frio, tam_y=0.12)
    m = bpy.data.worlds.new("mundo")
    escena.world = m
    m.use_nodes = True
    fondo = m.node_tree.nodes["Background"]
    fondo.inputs[0].default_value = (0.32, 0.46, 0.62, 1)
    fondo.inputs[1].default_value = 0.10 if plena else 0.028


def _pon(ob, x, y, giro=0.0, z=None):
    """Deja un objeto apoyado en el banco (mm), girado en su plano."""
    ob.data.transform(Matrix.Rotation(math.radians(giro), 4, "Z"))
    bajo = min(v.co.z for v in ob.data.vertices)
    ob.location = (x / 1000, y / 1000, -bajo + (0 if z is None else z / 1000))
    return ob


def _destornillador(m, mango, x, y, giro, largo=1.0):
    from formas import unir

    p = [(0, 6), (4, 11), (30, 12.4), (62, 11), (84, 12.6), (96, 10), (102, 7)]
    cuerpo = torno("mango", p, mango, lados=48, bisel=0.8)
    cortar(cuerpo, *[girar(caja("k", 14, 82, 10.6, 16, -1.6, 1.6, None, 0), i * 60, "X", (0, 0, 0)) for i in range(6)])
    vast = torno(
        "vast", [(100, 3.1), (100 + 92 * largo, 3.1), (104 + 92 * largo, 1.6)], m["acero"], lados=24, bisel=0.2
    )
    return _pon(unir("destornillador", [cuerpo, vast]), x, y, giro)


def mesa(mat_madera):
    """Banco vacío: madera y tapete."""
    tablero = caja("mesa", -1400, 1400, -900, 900, -40, -3.2, mat_madera, 2)
    terminar(tablero)
    tap = extruir(
        "tapete",
        [(-690, -420, 14), (690, -420, 14), (690, 286, 14), (-690, 286, 14)],
        -3.2,
        0,
        materiales.tapete(),
        0.9,
    )
    terminar(tap)


def atrezo(m):
    """Unos pocos objetos de airsoft en los bordes. Nada con marca ni texto."""
    from formas import unir

    obs = []
    # Lata de bolas de 6 mm (blancas): lo que dice «airsoft» sin decir nada más.
    cx, cy = 487, 252
    lata = torno(
        "lata",
        [(0, 37), (1, 39), (15, 39), (16.5, 40.5), (18, 40.5), (18.4, 39)],
        m["acero"],
        (cx, cy, 0),
        "z",
        96,
        0.4,
    )
    cortar(lata, torno("h", [(1.4, 37.6), (40, 37.6)], None, (cx, cy, 0), "z", 96, 0))
    obs.append(terminar(lata))
    bola = materiales.polimero("bola", (0.72, 0.72, 0.69, 1), 0.22, 0.0)
    import random

    rnd = random.Random(6)  # noqa: S311 (reparto fijo de las bolas, no es criptografía)
    puntos = []
    for capa, z in ((0, 4.6), (1, 9.6), (2, 14.2)):
        intentos = 0
        while intentos < 900:
            intentos += 1
            a, r = rnd.uniform(0, math.tau), 34.2 * math.sqrt(rnd.random())
            p = (cx + r * math.cos(a), cy + r * math.sin(a), z + rnd.uniform(-0.4, 0.4))
            if capa == 2 and r > 24:
                continue
            if all(math.dist(p, q) > 5.9 for q in puntos):
                puntos.append(p)
    puntos += [
        (cx - 52, cy - 22, 3),
        (cx - 66, cy - 9, 3),
        (cx - 44, cy - 47, 3),
        (cx + 21, cy - 58, 3),
        (cx - 81, cy - 41, 3),
    ]
    malla = bpy.data.meshes.new("bola")
    import bmesh

    bm = bmesh.new()
    # En el GLB van más de cien: con pocas caras y normales suaves no se nota.
    u, v = (10, 6) if formas.LIGERO else (20, 12)
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=0.003)
    bm.to_mesh(malla)
    bm.free()
    malla.materials.append(bola)
    malla.shade_smooth()
    for p in puntos:
        o = bpy.data.objects.new("bola", malla)
        o.location = Vector(p) / 1000
        bpy.context.scene.collection.objects.link(o)
        obs.append(o)
    mango = materiales.polimero("mango", (0.36, 0.085, 0.030, 1), 0.34, 0.03)
    mango2 = materiales.polimero("mango2", (0.030, 0.034, 0.038, 1), 0.4, 0.05)
    obs.append(_destornillador(m, mango, -165, 316, 2, 0.8))
    obs.append(_destornillador(m, mango2, -325, 324, -2, 0.55))
    # Llaves Allen y tornillos sueltos.
    for i, (x, y, g, L) in enumerate(((196, 330, 3, 84), (200, 318, 1, 68), (204, 308, -2, 54))):
        r = 2.6 - i * 0.5
        a = torno("ll", [(0, r), (L, r)], m["pavon"], lados=6, bisel=0.2)
        b = torno("lc", [(0, r), (24, r)], m["pavon"], (L - r, 0, 0), "y", 6, 0.2)
        obs.append(_pon(unir("allen", [a, b]), x, y, g))
    for x, y, g in ((-452, -58, 30), (-470, -84, 110), (404, 178, 200)):
        t = [
            torno("cab", [(0, 3.4), (3.4, 3.4)], m["acero"], lados=32, bisel=0.4),
            torno("cu", [(3.4, 1.9), (15, 1.9)], m["acero"], lados=20, bisel=0.2),
        ]
        cortar(t[0], torno("hx", [(-1, 1.6), (2, 1.6)], None, lados=6, bisel=0))
        obs.append(_pon(unir("tornillo", t), x, y, g))
    return obs


def ajustes(escena, o):
    escena.render.engine = "CYCLES"
    c = escena.cycles
    c.device = "GPU" if o["gpu"] else "CPU"
    if o["gpu"]:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "OPTIX"
    c.samples = o["muestras"]
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.01
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.sample_clamp_indirect = 5
    c.max_bounces = 6
    c.caustics_reflective = False
    c.caustics_refractive = False
    escena.render.resolution_x = o["ancho"]
    escena.render.resolution_y = round(o["ancho"] / ASPECTO)
    escena.render.resolution_percentage = 100
    escena.render.use_persistent_data = True
    escena.view_settings.view_transform = "AgX"
    escena.view_settings.look = "AgX - Medium High Contrast"
    escena.view_settings.exposure = 0.35
    escena.render.image_settings.file_format = "PNG"
    escena.render.image_settings.color_depth = "16"


# Fondo ampliado (factor de ancho y de alto sobre la lámina); lo repite `entorno.css` (--sobra-x, --sobra-y).
SOBRA = (1.4, 1.2)


def rinde(escena, ruta):
    escena.render.filepath = str(ruta)
    bpy.ops.render.render(write_still=True)
    print(f"BANCO {ruta}", flush=True)


def coloca_replica(ob):
    ob.location = Vector(REPLICA) / 1000
    return ob


def main():
    o = argumentos()
    salida = Path(o["salida"])
    salida.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    escena = bpy.context.scene
    m = materiales.crear()
    if o["modo"] == "glb":
        import exportar

        exportar.glb(m, salida)
        return
    camara(escena)
    luces(escena, o["luz"])
    ajustes(escena, o)
    mesa(materiales.madera())
    if o["atrezo"]:
        atrezo(m)
    if o["modo"] == "prueba":
        coloca_replica(piezas.base(m))
        coloca_replica(piezas.pistolete(m))
        for s in [x for x in o["con"].split(",") if x]:
            _, montada, suelta = piezas.PIEZAS[s]
            coloca_replica((montada or suelta)(m))
        x = -430
        for s in [x for x in o["solo"].split(",") if x]:
            _, montada, suelta = piezas.PIEZAS[s]
            ob = (suelta or montada)(m)
            xs = [v.co.x * 1000 for v in ob.data.vertices]
            ys = [v.co.y * 1000 for v in ob.data.vertices]
            _pon(ob, x + (max(xs) - min(xs)) / 2 - (max(xs) + min(xs)) / 2, -215 - (max(ys) + min(ys)) / 2)
            x += (max(xs) - min(xs)) + 46
        if o["recorte"]:
            r = [float(v) for v in o["recorte"].split(",")]
            escena.render.use_border = True
            escena.render.use_crop_to_border = True
            escena.render.border_min_x, escena.render.border_max_x = r[0], r[2]
            escena.render.border_min_y, escena.render.border_max_y = 1 - r[3], 1 - r[1]
        rinde(escena, salida / f"prueba-{o['luz']}.png")
        return
    if o["modo"] == "fondo":
        # Mismo punto de vista y misma escala, con más campo: el fondo sobresale en pantallas anchas o altas.
        cam = escena.camera.data
        cam.lens /= SOBRA[0]
        cam.dof.aperture_fstop /= SOBRA[0]
        escena.render.resolution_x = round(o["ancho"] * SOBRA[0])
        escena.render.resolution_y = round(o["ancho"] / ASPECTO * SOBRA[1])
        # Sin atrezo es el fondo de la vista 3D: allí los objetos son mallas, no una foto
        # pintada en el tapete (ADR-0009).
        nombre = "fondo" if o["atrezo"] else "fondo3d"
        ruta = salida / "_png" / f"{nombre}-ancho-{o['luz']}.png"
        rinde(escena, ruta)
        import capas

        capas.escribe_webp(salida / f"{nombre}-{o['luz']}.webp", capas.lee(ruta)[..., :3], 80)
        return
    if o["modo"] == "plantilla":
        import plantilla

        (salida / "_png").mkdir(exist_ok=True)
        plantilla.hornear(escena, m, salida, o)
        return
    import capas

    capas.hornear(escena, m, salida, o)
    print(json.dumps({"ok": True}))


if __name__ == "__main__":
    main()
