"""Versión web de las réplicas ilustrativas (visor 3D de las fichas y su alternativa 2D ligera).

    blender --background --factory-startup --python apps/pipeline/blender/replicas_web.py -- \
        --modo construir --trabajo <id>-render.json --script <ruta>/replicas_cc.py --salida <dir> [opciones]
    blender --background --factory-startup --python apps/pipeline/blender/replicas_web.py -- \
        --modo comprobar --glb <glb sin Meshopt> --salida <dir>

`construir` reconstruye la réplica con la receta final de `replicas_cc.py` (la misma malla y los mismos materiales
que los renders de la tanda 5: se comprueba el hash de geometría), y luego:
1. vistas 2D (Cycles, la luz del registro, fondo transparente) en WebP: lateral (lado izquierdo, cámara en +Y),
   tres cuartos (el ángulo del registro) y frontal (desde la boca); nunca se espeja la réplica;
2. máscaras ortográficas de la silueta original (lado, planta y frente) para medir el IoU de cada versión;
3. une todas las partes en una malla, la simplifica si pasa del presupuesto de triángulos, la desenvuelve (UV) y
   hornea en un atlas: color base, rugosidad, metalizado y normales (con el relieve del cuadriculado y el punteado).
   Las texturas salen solo de los materiales propios (bases CC0 de `catalogo/materiales-cc0.json`); ninguna foto;
4. LOD1 (móvil): la misma malla simplificada a la mitad;
5. exporta GLB (metros, +Y arriba, boca hacia +X) con materiales `mat.<zona>` sin texturas: las texturas (WebP) las
   engancha y comprime `apps/pipeline/web/optimizar_replicas.mjs` (gltf-transform, Meshopt).

`comprobar` importa el GLB final (descomprimido por el script de Node), mide su IoU contra las máscaras originales y
renderiza un tres cuartos con los materiales glTF tal cual (lo que verá el visor), para revisarlo a ojo.

Ejes: la escena de Blender es +X boca, +Z arriba, +Y a la izquierda del tirador; el exportador de glTF la pasa a +Y
arriba y deja +Z a la DERECHA del tirador (sistema a derechas, sin espejar; ver docs/catalogo/m4-cuerpo-base.md).
"""

from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

VISTAS_MASCARA = {
    # nombre: (dirección de la cámara hacia el objeto, eje "arriba" de la imagen)
    "lado": (Vector((0, 1, 0)), Vector((0, 0, 1))),
    "planta": (Vector((0, 0, -1)), Vector((0, 1, 0))),
    "frente": (Vector((-1, 0, 0)), Vector((0, 0, 1))),
}


def argumentos() -> dict[str, str]:
    resto = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    return {resto[i].lstrip("-"): resto[i + 1] for i in range(0, len(resto) - 1, 2)}


def log(*a) -> None:
    print("[web]", *a, flush=True)


# ------------------------------------------------------------------------------------------------ reconstruir
def reconstruir(a: dict, salida: Path):
    """Ejecuta `replicas_cc.py` en este mismo proceso con la receta final, sin vistas ni exportación."""
    t = json.loads(Path(a["trabajo"]).read_text(encoding="utf-8"))
    t["modo"] = "render"
    t["vistas"] = []
    t.pop("exportar_limpio", None)
    build = salida / "_build"
    build.mkdir(parents=True, exist_ok=True)
    t["salida"] = str(build)
    ruta_t = build / "trabajo.json"
    ruta_t.write_text(json.dumps(t, indent=1), encoding="utf-8")
    argv = sys.argv
    sys.argv = [argv[0], "--", "--trabajo", str(ruta_t)]
    ns: dict = {"__name__": "replicas_cc", "__file__": a["script"]}
    fuente = Path(a["script"]).read_text(encoding="utf-8")
    exec(compile(fuente, a["script"], "exec"), ns)  # noqa: S102 - código del propio repo; su main() construye
    sys.argv = argv
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_render]
    meta = json.loads((build / "meta.json").read_text(encoding="utf-8"))
    return ns, t, obs, meta


# ------------------------------------------------------------------------------------------------ utilidades
def caja(obs) -> tuple[Vector, Vector]:
    pts = np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in obs])
    return Vector(pts.min(axis=0)), Vector(pts.max(axis=0))


def triangulos(obs) -> int:
    return sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)


def quitar_luces_y_camaras() -> None:
    for o in list(bpy.context.scene.objects):
        if o.type in ("LIGHT", "CAMERA"):
            bpy.data.objects.remove(o, do_unlink=True)


def guardar_webp(ruta: Path, max_kb: int) -> tuple[int, int]:
    """Guarda el Render Result en WebP bajando la calidad hasta caber en `max_kb` (con el color de la escena)."""
    sc = bpy.context.scene
    st = sc.render.image_settings
    st.file_format = "WEBP"
    st.color_mode = "RGBA"
    res = bpy.data.images["Render Result"]
    for q in (88, 82, 76, 70, 64, 58, 52, 46, 40):
        st.quality = q
        res.save_render(str(ruta), scene=sc)
        kb = ruta.stat().st_size // 1024
        if kb <= max_kb:
            return q, kb
    return q, kb


# ------------------------------------------------------------------------------------------------ vistas 2D
def encuadrar(cam, centro: Vector, obs, objetivo: float, iteraciones: int = 14) -> None:
    """Centra la silueta y la ajusta para que ocupe `objetivo` del lado del cuadro que antes se llene.

    Como `encuadrar_vertices` de replicas_cc.py, pero mide alto y ancho cada uno en su fracción del cuadro: aquella
    compara el alto en unidades de ancho y, en una vista frontal (más alta que ancha), se salía del cuadro.
    """
    from bpy_extras.object_utils import world_to_camera_view

    sc = bpy.context.scene
    puntos = [o.matrix_world @ v.co for o in obs for i, v in enumerate(o.data.vertices) if i % 3 == 0]
    rel = sc.render.resolution_y / sc.render.resolution_x
    for _ in range(iteraciones):
        bpy.context.view_layer.update()
        ps = [world_to_camera_view(sc, cam, p) for p in puntos]
        x0, x1 = min(p.x for p in ps), max(p.x for p in ps)
        y0, y1 = min(p.y for p in ps), max(p.y for p in ps)
        ext = max(x1 - x0, y1 - y0)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        dist = (cam.location - centro).length
        vw = cam.data.sensor_width / cam.data.lens * dist
        q = cam.rotation_euler.to_quaternion()
        cam.location += q @ Vector((1, 0, 0)) * (cx - 0.5) * vw + q @ Vector((0, 1, 0)) * (cy - 0.5) * vw * rel
        if abs(ext - objetivo) < 0.004 and abs(cx - 0.5) < 0.004 and abs(cy - 0.5) < 0.004:
            break
        cam.location = centro + (cam.location - centro) * (ext / objetivo)
    cam.data.clip_end = max(cam.data.clip_end, (cam.location - centro).length * 4)


def vistas_2d(ns, t, obs, salida: Path, res: tuple[int, int], muestras: int, max_kb: int) -> dict:
    tc = next((v for v in t.get("vistas_registro", []) if v["id"] == "tres-cuartos"), None)
    az_tc = float(tc["az"]) if tc else 143.0
    el_tc = float(tc["el"]) if tc else 17.0
    lente = 90.0 if t.get("clase") == "fusil" else 100.0
    planes = [
        ("lateral", 180.0, 4.0),  # lado izquierdo real, boca a la izquierda
        ("tres-cuartos", az_tc, el_tc),
        ("frontal", 90.0, 6.0),  # desde la boca
    ]
    lo, hi = caja(obs)
    centro = Vector((0, 0, 0))
    diag = (hi - lo).length
    out = {}
    for nombre, az, el in planes:
        quitar_luces_y_camaras()
        ns["configurar_render"](t["luz"], list(res), muestras)
        ns["montar_luz"](t["luz"], centro, diag, az)
        cam = ns["camara"](centro, az, el, 1.0, lente)
        cam.location = ns["pos_polar"](centro, az, el, diag * 2.5)
        cam.rotation_euler = (centro - cam.location).to_track_quat("-Z", "Y").to_euler()
        encuadrar(cam, centro, obs, 0.86)
        t0 = time.time()
        bpy.ops.render.render(write_still=False)
        ruta = salida / f"{nombre}.webp"
        q, kb = guardar_webp(ruta, max_kb)
        out[nombre] = {"archivo": ruta.name, "kb": kb, "calidad_webp": q, "az": az, "el": el, "res": list(res)}
        log("VISTA", nombre, f"{kb} KB q{q}", f"{time.time() - t0:.0f} s")
    quitar_luces_y_camaras()
    return out


# ------------------------------------------------------------------------------------------------ máscaras e IoU
def marco_de(lo: Vector, hi: Vector, px: int) -> dict:
    return {"lo": list(lo), "hi": list(hi), "px": px}


def mascaras(obs, marco: dict) -> dict[str, np.ndarray]:
    """Siluetas ortográficas (Workbench, alfa) con el marco de la réplica original: mismo encuadre para comparar."""
    sc = bpy.context.scene
    lo, hi = Vector(marco["lo"]), Vector(marco["hi"])
    centro = (lo + hi) / 2
    dim = hi - lo
    margen = 1.04
    quitar_luces_y_camaras()
    visibles = {o.name for o in obs}
    ocultos = []
    for o in sc.objects:
        if o.type == "MESH" and o.name not in visibles and not o.hide_render:
            o.hide_render = True
            ocultos.append(o)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "FLAT"
    sc.display.shading.color_type = "SINGLE"
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.render.resolution_percentage = 100
    out = {}
    for nombre, (direc, arriba) in VISTAS_MASCARA.items():
        derecha = direc.cross(arriba)
        ancho = abs(dim.dot(Vector([abs(c) for c in derecha])))
        alto = abs(dim.dot(Vector([abs(c) for c in arriba])))
        px = marco["px"]
        lado_mayor = max(ancho, alto) * margen
        if ancho >= alto:
            rx, ry = px, max(8, round(px * alto / ancho))
        else:
            rx, ry = max(8, round(px * ancho / alto)), px
        sc.render.resolution_x, sc.render.resolution_y = rx, ry
        cam = bpy.data.objects.new("cam_m", bpy.data.cameras.new("cam_m"))
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = lado_mayor
        cam.data.clip_start, cam.data.clip_end = 0.001, 10.0
        cam.location = centro - direc * 3.0
        cam.rotation_euler = direc.to_track_quat("-Z", "Y" if arriba.y else "Z").to_euler()
        sc.collection.objects.link(cam)
        sc.camera = cam
        ruta = Path(bpy.app.tempdir) / f"m_{nombre}.png"
        sc.render.filepath = str(ruta)
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(str(ruta))
        a = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)[..., 3] > 0.5
        bpy.data.images.remove(img)
        out[nombre] = a
        bpy.data.objects.remove(cam, do_unlink=True)
    for o in ocultos:
        o.hide_render = False
    return out


def iou(a: dict, b: dict) -> dict[str, float]:
    r = {}
    for k in a:
        inter = np.logical_and(a[k], b[k]).sum()
        union = np.logical_or(a[k], b[k]).sum()
        r[k] = round(float(inter / union), 5) if union else 0.0
    return r


# ------------------------------------------------------------------------------------------------ malla web
def unir(obs, nombre: str):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.convert(target="MESH")  # aplica modificadores si quedara alguno
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = nombre
    o.data.name = nombre
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # solo triángulos: el exportador no calcula tangentes en n-gonos (y el visor las necesita para el mapa de normales)
    m = o.modifiers.new("triangular", "TRIANGULATE")
    if hasattr(m, "keep_custom_normals"):  # desde Blender 4.1 se conservan siempre
        m.keep_custom_normals = True
    m.quad_method, m.ngon_method = "BEAUTY", "BEAUTY"
    bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def simplificar(o, objetivo_tris: int) -> float:
    actual = triangulos([o])
    if actual <= objetivo_tris:
        return 1.0
    ratio = objetivo_tris / actual
    m = o.modifiers.new("simplificar", "DECIMATE")
    m.decimate_type = "COLLAPSE"
    m.ratio = ratio
    m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)
    return ratio


def desenvolver(o, margen: float) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for uv in list(o.data.uv_layers):
        o.data.uv_layers.remove(uv)
    o.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margen, area_weight=0.0, correct_aspect=True)
    # el empaquetado de smart_project deja mucho hueco: se reempaqueta con giros y forma cóncava
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=margen, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")


def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")


def salida_material(mat):
    return next(n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeOutputMaterial" and n.is_active_output)


def hornear(o, tipo: str, img, entrada: str | None, muestras: int, margen_px: int) -> None:
    """Hornea en `img`. Con `entrada` (Base Color, Metallic) se emite esa entrada del Principled (sin luz)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = muestras
    sc.cycles.use_denoising = False
    restaurar = []
    for slot in o.material_slots:
        mat = slot.material
        nt = mat.node_tree
        nodo = nt.nodes.new("ShaderNodeTexImage")
        nodo.image = img
        nodo.name = "_horno"
        nt.nodes.active = nodo
        if entrada:
            p, out = principled(mat), salida_material(mat)
            previo = out.inputs["Surface"].links[0].from_socket if out.inputs["Surface"].links else None
            em = nt.nodes.new("ShaderNodeEmission")
            em.name = "_horno_em"
            s = p.inputs[entrada]
            if s.links:
                origen = s.links[0].from_socket
                if origen.type in ("VALUE", "INT"):
                    comb = nt.nodes.new("ShaderNodeCombineColor")
                    comb.name = "_horno_comb"
                    for i in range(3):
                        nt.links.new(origen, comb.inputs[i])
                    nt.links.new(comb.outputs[0], em.inputs["Color"])
                else:
                    nt.links.new(origen, em.inputs["Color"])
            else:
                v = s.default_value
                em.inputs["Color"].default_value = (*v[:3], 1.0) if hasattr(v, "__len__") else (v, v, v, 1.0)
            nt.links.new(em.outputs[0], out.inputs["Surface"])
            restaurar.append((mat, previo))
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    sc.render.bake.margin = margen_px
    sc.render.bake.use_clear = True
    if tipo == "NORMAL":
        sc.render.bake.normal_space = "TANGENT"
        bpy.ops.object.bake(type="NORMAL", margin=margen_px)
    else:
        bpy.ops.object.bake(type=tipo, margin=margen_px)
    for slot in o.material_slots:
        nt = slot.material.node_tree
        for n in [n for n in nt.nodes if n.name.startswith("_horno")]:
            nt.nodes.remove(n)
    for mat, previo in restaurar:
        if previo is not None:
            mat.node_tree.links.new(previo, salida_material(mat).inputs["Surface"])


def imagen(nombre: str, lado: int, datos: bool):
    img = bpy.data.images.new(nombre, lado, lado, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color" if datos else "sRGB"
    return img


def reducir_mitad(img, nombre: str):
    """Media de 2 x 2 píxeles (numpy): `Image.copy()` de una imagen generada sale vacía en modo sin interfaz."""
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    px = px.reshape(h // 2, 2, w // 2, 2, 4).mean(axis=(1, 3))
    nueva = bpy.data.images.new(nombre, w // 2, h // 2, alpha=False, float_buffer=False)
    nueva.colorspace_settings.name = img.colorspace_settings.name
    nueva.pixels[:] = px.ravel()
    nueva.update()
    return nueva


def guardar_imagen(img, ruta: Path, calidad: int, lado: int | None = None) -> int:
    if lado and img.size[0] != lado:
        img = reducir_mitad(img, f"{img.name}_mitad")
    sc = bpy.context.scene
    st = sc.render.image_settings
    st.file_format = "WEBP"
    st.color_mode = "RGB"
    st.quality = calidad
    # sin transformación de vista: los datos (rugosidad, normales) y el color sRGB se guardan tal cual
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    img.save_render(str(ruta), scene=sc)
    return ruta.stat().st_size // 1024


def materiales_export(o, metal_por_zona: dict) -> None:
    """Materiales limpios `mat.<zona>` para el GLB: las texturas las añade el script de Node."""
    for slot in o.material_slots:
        viejo = slot.material
        zona = viejo.name.split(".", 1)[1] if "." in viejo.name else viejo.name
        previo = bpy.data.materials.get(f"mat.{zona}")
        if previo is not None:  # que el nombre exportado sea exactamente `mat.<zona>`
            previo.name = f"_previo.{zona}"
        m = bpy.data.materials.new(f"mat.{zona}")
        m.use_nodes = True
        p = principled(m)
        p.inputs["Metallic"].default_value = 1.0
        p.inputs["Roughness"].default_value = 1.0
        m["zona"] = zona
        m["metalico_medio"] = metal_por_zona.get(zona)
        slot.material = m


def exportar(o, ruta: Path, extras: dict, tangentes: bool = True) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for k, v in extras.items():
        o[k] = v
    bpy.ops.export_scene.gltf(
        filepath=str(ruta),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=tangentes,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_extras=True,
    )


# ------------------------------------------------------------------------------------------------ modos
def construir(a: dict) -> None:
    salida = Path(a["salida"])
    salida.mkdir(parents=True, exist_ok=True)
    pasos = set(a.get("pasos", "vistas,web").split(","))
    informe: dict = {"id": a["id"]}
    ns, t, obs, meta = reconstruir(a, salida)
    t["vistas_registro"] = json.loads(Path(a["trabajo"]).read_text(encoding="utf-8")).get("vistas", [])
    informe["hash_geometria"] = meta["hash_geometria_limpia"]
    informe["hash_esperado"] = a.get("hash")
    informe["hash_coincide"] = a.get("hash") in (None, meta["hash_geometria_limpia"])
    informe["triangulos_origen"] = triangulos(obs)
    informe["partes_origen"] = len(obs)
    lo, hi = caja(obs)
    informe["caja_m"] = [round(x, 5) for x in (hi - lo)]
    if a.get("limpio"):
        # la malla reconstruida contra el GLB limpio de la tanda 5 (las booleanas pueden variar unas caras)
        antes = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=a["limpio"])
        limpio = [o for o in bpy.context.scene.objects if o not in antes and o.type == "MESH"]
        marco0 = marco_de(lo, hi, 2048)
        informe["iou_frente_a_limpio"] = iou(mascaras(obs, marco0), mascaras(limpio, marco0))
        informe["triangulos_limpio"] = triangulos(limpio)
        for o in [o for o in bpy.context.scene.objects if o not in antes]:
            bpy.data.objects.remove(o, do_unlink=True)
    estado = "hash ok" if informe["hash_coincide"] else "HASH DISTINTO"
    log(
        "RECONSTRUIDA",
        len(obs),
        "partes",
        informe["triangulos_origen"],
        "tri",
        estado,
        informe.get("iou_frente_a_limpio"),
    )
    if not informe["hash_coincide"]:
        casi = informe.get("iou_frente_a_limpio") and min(informe["iou_frente_a_limpio"].values()) >= 0.999
        if not casi:
            raise SystemExit(f"geometría distinta de _limpios: {meta['hash_geometria_limpia']} != {a.get('hash')}")
        log("AVISO: hash distinto, pero la silueta coincide con el GLB limpio (IoU >= 0,999 en las tres vistas)")

    res2d = tuple(int(x) for x in a.get("res2d", "1200x800").split("x"))
    if "vistas" in pasos:
        informe["vistas_2d"] = vistas_2d(
            ns, t, obs, salida, res2d, int(a.get("muestras2d", 64)), int(a.get("max_kb2d", 150))
        )

    if "web" not in pasos:
        (salida / "_build" / "informe-vistas.json").write_text(json.dumps(informe, indent=1), encoding="utf-8")
        return

    marco = marco_de(lo, hi, int(a.get("px_mascara", 2048)))
    orig = mascaras(obs, marco)
    np.savez_compressed(salida / "_build" / "mascaras-origen.npz", **orig)
    (salida / "_build" / "marco.json").write_text(json.dumps(marco), encoding="utf-8")

    ident = all(
        (o.matrix_world.to_translation().length < 1e-9 and abs(o.matrix_world.determinant() - 1) < 1e-6) for o in obs
    )
    informe["transformaciones_identidad"] = ident
    malla = unir(obs, a["id"])
    informe["triangulos_unida"] = triangulos([malla])
    informe["ratio_lod0"] = simplificar(malla, int(a.get("tris_lod0", 60000)))
    informe["triangulos_lod0"] = triangulos([malla])
    informe["iou_lod0_blender"] = iou(orig, mascaras([malla], marco))
    log("LOD0", informe["triangulos_lod0"], "tri", informe["iou_lod0_blender"])

    lado = int(a.get("tex", 1024))
    desenvolver(malla, float(a.get("margen_uv", 0.004)))
    m_px = int(a.get("margen_px", 4))
    mu = int(a.get("muestras_horno", 16))
    t0 = time.time()
    bc = imagen("bc", lado, False)
    hornear(malla, "EMIT", bc, "Base Color", mu, m_px)
    rug = imagen("rug", lado, True)
    hornear(malla, "ROUGHNESS", rug, None, mu, m_px)
    met = imagen("met", lado, True)
    hornear(malla, "EMIT", met, "Metallic", 4, m_px)
    nrm = imagen("nrm", lado, True)
    hornear(malla, "NORMAL", nrm, None, mu, m_px)
    log("HORNEADO", f"{time.time() - t0:.0f} s")

    # ORM de glTF: R = oclusión (1, sin hornear), G = rugosidad, B = metalizado
    px_r = np.array(rug.pixels[:], dtype=np.float32).reshape(-1, 4)
    px_m = np.array(met.pixels[:], dtype=np.float32).reshape(-1, 4)
    orm = imagen("orm", lado, True)
    datos = np.ones_like(px_r)
    datos[:, 1] = px_r[:, 0]
    datos[:, 2] = px_m[:, 0]
    orm.pixels[:] = datos.ravel()
    orm.update()
    # el ORM lleva el grano de rugosidad (ruido por debajo del texel): admite más compresión que el color
    calidades = {"color": int(a.get("calidad_tex", 82)), "orm": int(a.get("calidad_orm", 68)), "normal": 82}
    tex = {}
    for nombre, img in (("color", bc), ("orm", orm), ("normal", nrm)):
        q = calidades[nombre]
        tex[nombre] = {"lod0_kb": guardar_imagen(img, salida / f"_build/{nombre}.webp", q), "calidad_webp": q}
        tex[nombre]["lod1_kb"] = guardar_imagen(img, salida / f"_build/{nombre}-lod1.webp", q, lado // 2)
    informe["texturas"] = {"lado_px": lado, "mapas": tex}
    zonas = {}
    for i, s in enumerate(malla.material_slots):
        zona = s.material.name.split(".", 1)[-1]
        caras = sum(1 for p in malla.data.polygons if p.material_index == i)
        zonas[zona] = caras
    informe["caras_por_zona_lod0"] = zonas
    materiales_export(malla, {})
    extras = {"t6mm_slug": a["id"], "t6mm_nivel": "T0", "t6mm_ilustrativa": True}
    exportar(malla, salida / "_build/lod0.glb", extras)

    # LOD1 (móvil): la misma malla (con sus UV) simplificada; sin tangentes (el visor las deriva en el sombreador)
    simplificar(malla, max(2000, int(informe["triangulos_lod0"] * float(a.get("ratio_lod1", 0.5)))))
    informe["triangulos_lod1"] = triangulos([malla])
    informe["iou_lod1_blender"] = iou(orig, mascaras([malla], marco))
    log("LOD1", informe["triangulos_lod1"], "tri", informe["iou_lod1_blender"])
    exportar(malla, salida / "_build/lod1.glb", extras, tangentes=False)
    (salida / "_build" / "informe-blender.json").write_text(json.dumps(informe, indent=1), encoding="utf-8")
    log("LISTO", salida)


def comprobar(a: dict) -> None:
    """Importa el GLB final (sin Meshopt), mide el IoU y renderiza un tres cuartos con sus materiales glTF."""
    salida = Path(a["salida"])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    errores = []
    try:
        r = bpy.ops.import_scene.gltf(filepath=a["glb"])
        if r != {"FINISHED"}:
            errores.append(f"import: {r}")
    except Exception as e:
        errores.append(f"import: {e}")
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    marco = json.loads((salida / "_build/marco.json").read_text(encoding="utf-8"))
    orig = dict(np.load(salida / "_build/mascaras-origen.npz"))
    res = {
        "glb": Path(a["glb"]).name,
        "errores_importar": errores,
        "mallas": len(obs),
        "triangulos": triangulos(obs),
        "iou": iou(orig, mascaras(obs, marco)),
        "materiales": sorted({s.material.name for o in obs for s in o.material_slots if s.material}),
        "imagenes": sorted(i.name for i in bpy.data.images if i.source == "FILE"),
        "entradas_con_textura": sorted(
            {
                f"{s.material.name}:{e.name}"
                for o in obs
                for s in o.material_slots
                if s.material and s.material.use_nodes
                for n in s.material.node_tree.nodes
                if n.bl_idname == "ShaderNodeBsdfPrincipled"
                for e in n.inputs
                if e.name in ("Base Color", "Roughness", "Metallic", "Normal") and e.is_linked
            }
        ),
    }
    lo, hi = caja(obs)
    res["caja_m"] = [round(x, 5) for x in (hi - lo)]
    if a.get("render"):
        sc = bpy.context.scene
        quitar_luces_y_camaras()
        sc.render.engine = (
            "BLENDER_EEVEE_NEXT"
            if "BLENDER_EEVEE_NEXT"
            in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
            else "BLENDER_EEVEE"
        )
        sc.render.resolution_x, sc.render.resolution_y = 1200, 800
        sc.render.film_transparent = False
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
        sc.view_settings.exposure = -1.6  # la misma exposición que los renders del registro
        w = bpy.data.worlds.new("w")
        w.use_nodes = True
        w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.05, 0.055, 1)
        w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
        sc.world = w
        centro = (lo + hi) / 2
        diag = (hi - lo).length
        for nombre, az, el, energia in (("clave", -40, 35, 120), ("relleno", 60, 10, 40), ("contorno", 170, 50, 240)):
            luz = bpy.data.objects.new(nombre, bpy.data.lights.new(nombre, "AREA"))
            luz.data.energy = energia * diag * diag
            luz.data.size = diag * 0.8
            p = Vector(
                (
                    math.sin(math.radians(az)) * math.cos(math.radians(el)),
                    -math.cos(math.radians(az)) * math.cos(math.radians(el)),
                    math.sin(math.radians(el)),
                )
            )
            luz.location = centro + p * diag * 1.5
            luz.rotation_euler = (centro - luz.location).to_track_quat("-Z", "Y").to_euler()
            sc.collection.objects.link(luz)
        az, el = float(a.get("az", 143)), float(a.get("el", 17))
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        cam.data.lens = 90
        d = diag * 3.2
        cam.location = (
            centro
            + Vector(
                (
                    math.sin(math.radians(az)) * math.cos(math.radians(el)),
                    -math.cos(math.radians(az)) * math.cos(math.radians(el)),
                    math.sin(math.radians(el)),
                )
            )
            * d
        )
        cam.rotation_euler = (centro - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(cam)
        sc.camera = cam
        sc.render.image_settings.file_format = "PNG"
        sc.render.filepath = str(salida / "_build" / f"revision-{Path(a['glb']).stem}.png")
        bpy.ops.render.render(write_still=True)
    (salida / "_build" / f"comprobar-{Path(a['glb']).stem}.json").write_text(
        json.dumps(res, indent=1), encoding="utf-8"
    )
    log("COMPROBADO", json.dumps(res))


def main() -> None:
    a = argumentos()
    if a.get("modo") == "comprobar":
        comprobar(a)
    else:
        construir(a)


main()
