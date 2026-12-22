# Separa la escena en capas que se recomponen EXACTAMENTE en el navegador. Para cada pieza se rinden A (sin ella) y B (con
# ella) y su máscara m; la capa lleva la pieza y también la sombra y el rebote de luz que deja sobre la réplica y el tapete:
#   a = 1 - (1 - m)·s   (s = cuánta luz queda donde solo hay sombra)      color = (B - (1 - a)·A) / a
# Así `capa sobre A` = B, y la pieza suelta se puede mover por el banco llevándose su sombra.
import json
from pathlib import Path

import bpy
import numpy as np
import OpenImageIO as oiio
import piezas
from bpy_extras.object_utils import world_to_camera_view
from escena import ANCHO_MM, ASPECTO, REPLICA, _pon, coloca_replica, rinde
from mathutils import Vector

# Punto del banco (mm) donde se rinde cada pieza suelta; en pantalla se coloca donde toque.
SUELTA = (0.0, -176.0)
MARGEN = {"izq": 60, "der": 105, "arr": 60, "aba": 120}


def lee(ruta):
    im = oiio.ImageInput.open(str(ruta))
    a = im.read_image(oiio.FLOAT)
    im.close()
    return np.asarray(a, dtype=np.float32)


def escribe_webp(ruta, rgba, calidad):
    n = rgba.shape[2]
    sp = oiio.ImageSpec(rgba.shape[1], rgba.shape[0], n, oiio.UINT8)
    sp.attribute("Compression", f"webp:{calidad}")
    if n == 4:
        sp.alpha_channel = 3
        sp.attribute("oiio:UnassociatedAlpha", 1)
    out = oiio.ImageOutput.create(str(ruta))
    out.open(str(ruta), sp)
    out.write_image(np.clip(rgba, 0, 1).astype(np.float32))
    out.close()


def desenfoca(a, n=2):
    k = np.array([1, 4, 6, 4, 1], np.float32) / 16
    for _ in range(n):
        p = np.pad(a, ((2, 2), (0, 0)), "edge")
        a = sum(k[i] * p[i : i + a.shape[0]] for i in range(5))
        p = np.pad(a, ((0, 0), (2, 2)), "edge")
        a = sum(k[i] * p[:, i : i + a.shape[1]] for i in range(5))
    return a


def ventana(h, w, px, W, H, n):
    # La sombra se apaga antes del borde del recorte (salvo donde el recorte es el borde de la imagen): sin costuras.
    x, y = np.arange(w), np.arange(h)
    fx, fy = np.ones(w), np.ones(h)
    if px[0] > 0:
        fx = np.minimum(fx, x / n)
    if px[2] < W:
        fx = np.minimum(fx, (w - 1 - x) / n)
    if px[1] > 0:
        fy = np.minimum(fy, y / n)
    if px[3] < H:
        fy = np.minimum(fy, (h - 1 - y) / n)
    f = np.outer(fy, fx).astype(np.float32)
    return f * f * (3 - 2 * f)


def capa(A, B, m, v):
    razon = np.clip((B.mean(2) + 0.004) / (A.mean(2) + 0.004), 0, 1)
    s = desenfoca(np.where(m > 0.02, 1.0, razon), 2)
    # Fuera de la máscara y pegado a ella, el desenfoque no debe aclarar la sombra de contacto.
    s = np.where(m > 0.02, np.minimum(razon, 1), np.minimum(s, razon + 0.06))
    s = 1 - (1 - np.where(s > 0.985, 1.0, s)) * v
    a = 1 - (1 - m) * s
    a[a < 0.012] = 0
    seguro = np.maximum(a, 1e-3)[..., None]
    col = np.clip((B - (1 - a[..., None]) * A) / seguro, 0, 1)
    return np.dstack([col * (a[..., None] > 0), a])


def a_pantalla(escena, p):
    v = world_to_camera_view(escena, escena.camera, Vector(p))
    return v.x, 1 - v.y


def marco(escena, ob, margenes=True):
    bpy.context.view_layer.update()
    pts = [a_pantalla(escena, ob.matrix_world @ Vector(c)) for c in ob.bound_box]
    x0, x1 = min(p[0] for p in pts), max(p[0] for p in pts)
    y0, y1 = min(p[1] for p in pts), max(p[1] for p in pts)
    if margenes:
        h = ANCHO_MM / ASPECTO
        x0, x1 = x0 - MARGEN["izq"] / ANCHO_MM, x1 + MARGEN["der"] / ANCHO_MM
        y0, y1 = y0 - MARGEN["arr"] / h, y1 + MARGEN["aba"] / h
    return [max(0, x0), max(0, y0), min(1, x1), min(1, y1)]


def hornear(escena, m, salida, o):
    tmp = salida / "_png"
    tmp.mkdir(exist_ok=True)
    luz = o["luz"]
    W, H = escena.render.resolution_x, escena.render.resolution_y
    solo = {x for x in o["solo"].split(",") if x}
    manifiesto = salida / "capas.json"
    datos = json.loads(manifiesto.read_text("utf8")) if manifiesto.exists() else {"ancho": W, "alto": H, "piezas": {}}
    atrezo = [ob for ob in escena.objects if ob.type == "MESH"]
    muestras = escena.cycles.samples

    def recorta(r):
        # Marco alineado a píxeles: A, B y m se recortan igual.
        px = [int(r[0] * W), int(r[1] * H), int(np.ceil(r[2] * W)), int(np.ceil(r[3] * H))]
        escena.render.use_border = True
        escena.render.use_crop_to_border = True
        # Un cuarto de píxel de holgura: Blender trunca a entero y el redondeo en coma flotante quitaba una columna.
        escena.render.border_min_x, escena.render.border_max_x = (px[0] + 0.25) / W, (px[2] + 0.25) / W
        escena.render.border_min_y, escena.render.border_max_y = (H - px[3] + 0.25) / H, (H - px[1] + 0.25) / H
        return px

    def entero():
        escena.render.use_border = False
        escena.render.use_crop_to_border = False

    def mascara(visibles, ruta):
        otros = [x for x in escena.objects if x.type == "MESH" and x not in visibles and not x.hide_render]
        for x in otros:
            x.is_holdout = True
        escena.render.film_transparent = True
        escena.cycles.samples = 48
        escena.cycles.use_denoising = False
        escena.render.image_settings.color_mode = "RGBA"
        rinde(escena, ruta)
        escena.render.image_settings.color_mode = "RGB"
        escena.cycles.use_denoising = True
        escena.cycles.samples = muestras
        escena.render.film_transparent = False
        for x in otros:
            x.is_holdout = False
        return lee(ruta)[..., 3]

    def guarda(nombre, A, B, mk, px):
        marco_px = px if len(px) == 4 else [0, 0, W, H]
        L = capa(A, B, mk, ventana(*mk.shape, marco_px, W, H, W * 0.022))
        ys, xs = np.where(L[..., 3] > 0.012)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        my, mx = np.where(mk > 0.4)
        archivo = f"{nombre}-{luz}.webp"
        escribe_webp(salida / archivo, L[y0:y1, x0:x1], 84)
        f4 = lambda v: round(float(v), 5)  # noqa: E731
        return {
            "archivo": archivo,
            "caja": [f4((px[0] + x0) / W), f4((px[1] + y0) / H), f4((x1 - x0) / W), f4((y1 - y0) / H)],
            "cuerpo": [
                f4((px[0] + mx.min()) / W),
                f4((px[1] + my.min()) / H),
                f4((mx.max() + 1 - mx.min()) / W),
                f4((my.max() + 1 - my.min()) / H),
            ],
        }

    fondo, con_base = tmp / f"fondo-{luz}.png", tmp / f"base-{luz}.png"
    if not solo or not fondo.exists():
        rinde(escena, fondo)
        escribe_webp(salida / f"fondo-{luz}.webp", lee(fondo)[..., :3], 82)
    A0 = lee(fondo)[..., :3]
    rep = [coloca_replica(piezas.base(m)), coloca_replica(piezas.pistolete(m))]
    if not solo or not con_base.exists():
        rinde(escena, con_base)
        mk = mascara(rep, tmp / f"base-m-{luz}.png")
        datos["base"] = {**datos.get("base", {}), luz: guarda("replica", A0, lee(con_base)[..., :3], mk, [0, 0])}
    A1 = lee(con_base)[..., :3]
    origen = Vector(REPLICA) / 1000
    datos["anclas"] = {
        k: [round(c, 5) for c in a_pantalla(escena, origen + Vector(v) / 1000)] for k, v in piezas.ANCLAS.items()
    }

    for slug, (ranura, montada, suelta) in piezas.PIEZAS.items():
        if solo and slug not in solo:
            continue
        d = datos["piezas"].setdefault(slug, {"ranura": ranura})
        d["ranura"] = ranura
        if montada:
            ob = coloca_replica(montada(m))
            px = recorta(marco(escena, ob))
            rinde(escena, tmp / f"{slug}-m-{luz}.png")
            B = lee(tmp / f"{slug}-m-{luz}.png")[..., :3]
            mk = mascara([ob], tmp / f"{slug}-mm-{luz}.png")
            d.setdefault("montada", {})[luz] = guarda(f"{slug}-m", A1[px[1] : px[3], px[0] : px[2]], B, mk, px)
            entero()
            bpy.data.objects.remove(ob, do_unlink=True)
        for x in rep:
            x.hide_render = True
        ob = (suelta or montada)(m)
        xs = [v.co.x * 1000 for v in ob.data.vertices]
        ys = [v.co.y * 1000 for v in ob.data.vertices]
        _pon(ob, SUELTA[0] - (max(xs) + min(xs)) / 2, SUELTA[1] - (max(ys) + min(ys)) / 2)
        px = recorta(marco(escena, ob))
        rinde(escena, tmp / f"{slug}-s-{luz}.png")
        B = lee(tmp / f"{slug}-s-{luz}.png")[..., :3]
        mk = mascara([ob], tmp / f"{slug}-sm-{luz}.png")
        d.setdefault("suelta", {})[luz] = guarda(f"{slug}-s", A0[px[1] : px[3], px[0] : px[2]], B, mk, px)
        entero()
        bpy.data.objects.remove(ob, do_unlink=True)
        for x in rep:
            x.hide_render = False
        manifiesto.write_text(json.dumps(datos, indent=1, ensure_ascii=False) + "\n", "utf8")
    assert atrezo
    manifiesto.write_text(json.dumps(datos, indent=1, ensure_ascii=False) + "\n", "utf8")
