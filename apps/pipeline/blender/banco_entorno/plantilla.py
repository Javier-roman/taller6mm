# Plantilla del tapete: el contorno de una carabina AR genérica en dos máscaras (trazo y fondo), con la misma
# cámara que las láminas. Es lo que se ve bajo una réplica real sin ilustrar: un esquema T0 de la familia, que no
# se puede confundir con un dibujo de esa réplica. Sale de las mallas propias (sin fotos):
# cantos por cambio de normal, de profundidad y de pieza.
import numpy as np
import OpenImageIO as oiio
import piezas
from capas import desenfoca, escribe_webp
from escena import coloca_replica, rinde

ESCALA = 2  # se rinde al doble y se reduce: así el trazo sale suave con una sola muestra por píxel
PARTES = (
    piezas.base,
    piezas.pistolete,
    piezas.culata_telescopica,
    piezas.cargador_polimero,
    piezas.apagallamas,
)


def _difiere(a, n):
    """Mayor diferencia de cada píxel con sus vecinos a `n` píxeles, en horizontal y en vertical."""
    d = np.zeros(a.shape[:2], np.float32)
    for eje in (0, 1):
        dif = np.abs(a - np.roll(a, n, eje))
        dif = dif.max(2) if dif.ndim == 3 else dif
        d = np.maximum(d, np.maximum(dif, np.roll(dif, -n, eje)))
    return d


def _reduce(a):
    h, w = a.shape[0] // ESCALA, a.shape[1] // ESCALA
    return a[: h * ESCALA, : w * ESCALA].reshape(h, ESCALA, w, ESCALA).mean((1, 3))


def _guarda(ruta, alfa, color=1.0):
    escribe_webp(ruta, np.dstack([np.full(alfa.shape, color, np.float32)] * 3 + [alfa]), 88)


def _pases(ruta):
    """Cada pase va en su propia parte del EXR: {"Normal": matriz, …}."""
    im = oiio.ImageInput.open(str(ruta))
    pases, i = {}, 0
    while im.seek_subimage(i, 0):
        nombre = im.spec().channelnames[0].split(".")[1]
        pases[nombre] = np.asarray(im.read_image(i, 0, 0, im.spec().nchannels, oiio.FLOAT), np.float32)
        i += 1
    im.close()
    return pases


def hornear(escena, m, salida, o):
    for x in [x for x in escena.objects if x.type == "MESH"]:
        x.hide_render = True
    for i, parte in enumerate(PARTES):
        coloca_replica(parte(m)).pass_index = i + 1
    escena.camera.data.dof.use_dof = False
    escena.render.resolution_x = o["ancho"] * ESCALA
    escena.render.resolution_y = round(o["ancho"] / 1.6) * ESCALA
    escena.render.film_transparent = True
    escena.cycles.samples = 1
    escena.cycles.use_denoising = False
    escena.cycles.pixel_filter_type = "BOX"
    escena.cycles.filter_width = 0.01
    vista = escena.view_layers[0]
    vista.use_pass_normal = vista.use_pass_z = vista.use_pass_object_index = True
    ajuste = escena.render.image_settings
    ajuste.media_type = "MULTI_LAYER_IMAGE"
    ajuste.file_format = "OPEN_EXR_MULTILAYER"
    ruta = salida / "_png" / "plantilla.exr"
    rinde(escena, ruta)

    pases = _pases(ruta)
    pieza = np.round(pases["Object Index"][..., 0])
    cuerpo = (pieza > 0).astype(np.float32)
    normal = pases["Normal"] * cuerpo[..., None]
    fondo = np.where(cuerpo > 0, pases["Depth"][..., 0], 2.0).astype(np.float32)
    contorno = _difiere(cuerpo, 3) > 0.5
    entre = (_difiere(pieza.astype(np.float32), 1) > 0.5) & (cuerpo > 0)
    escalon = (_difiere(fondo, 1) > 0.0022) & (cuerpo > 0)
    canto = (_difiere(normal, 1) > 0.42) & (cuerpo > 0)
    trazo = np.maximum.reduce([contorno * 1.0, entre * 0.9, escalon * 0.85, canto * 0.62]).astype(np.float32)
    _guarda(salida / "plantilla-trazo.webp", np.clip(_reduce(trazo) * 1.15, 0, 1))
    _guarda(salida / "plantilla-fondo.webp", desenfoca(_reduce(cuerpo), 1), 0.0)
