# GLB único de la vista 3D del Banco: las mismas mallas que se hornean en 2D, ligeras y cuantizadas
# (KHR_mesh_quantization), con la oclusión ambiental en el color de vértice. Se escribe a mano (JSON + binario) para no
# depender de otro compresor, y se guarda con gzip: el navegador lo descomprime con `DecompressionStream`, sin WASM (la
# CSP del embebido no lo permite).
# Unidades: metros, ejes de la escena (z hacia arriba, boca en +x), con la réplica ya colocada sobre el tapete.
import gzip
import json
import struct

import bpy
import formas
import numpy as np
import piezas
from escena import REPLICA, atrezo

MM = 0.001


def oclusion(ob, vecinos):
    """AO de Cycles en el color de esquina: lo que hace que las piezas parezcan montadas y no flotando."""
    escena = bpy.context.scene
    malla = ob.data
    malla.color_attributes.new("ao", "BYTE_COLOR", "CORNER")
    malla.color_attributes.active_color = malla.color_attributes["ao"]
    for o in escena.objects:
        o.hide_render = o is not ob and o not in vecinos
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    n = len(malla.loops)
    c = np.empty(n * 4, np.float32)
    malla.color_attributes["ao"].data.foreach_get("color", c)
    return c.reshape(-1, 4)[:, 0]


def tandas(ob, ao):
    """Vértices únicos por material: [(material, posiciones, normales, ao, índices)]."""
    malla = ob.data
    malla.calc_loop_triangles()
    nt = len(malla.loop_triangles)
    esq = np.empty(nt * 3, np.int32)
    malla.loop_triangles.foreach_get("loops", esq)
    mat = np.empty(nt, np.int32)
    malla.loop_triangles.foreach_get("material_index", mat)
    nl = len(malla.loops)
    vi = np.empty(nl, np.int32)
    malla.loops.foreach_get("vertex_index", vi)
    co = np.empty(len(malla.vertices) * 3, np.float32)
    malla.vertices.foreach_get("co", co)
    pos = co.reshape(-1, 3)[vi] + np.array(ob.location, np.float32)
    nor = np.empty(nl * 3, np.float32)
    malla.corner_normals.foreach_get("vector", nor)
    nor = nor.reshape(-1, 3)
    out = []
    for k, m in enumerate(malla.materials):
        e = esq.reshape(-1, 3)[mat == k].reshape(-1)
        if len(e) == 0:
            continue
        clave = np.concatenate([np.round(pos[e] * 5e4), np.round(nor[e] * 40), np.round(ao[e] * 20)[:, None]], 1)
        _, primero, inverso = np.unique(clave.astype(np.int32), axis=0, return_index=True, return_inverse=True)
        out.append((m.name, pos[e][primero], nor[e][primero], ao[e][primero], inverso.reshape(-1).astype(np.uint32)))
    return out


class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.j = {
            "asset": {"version": "2.0", "generator": "taller6mm banco_entorno"},
            "extensionsUsed": ["KHR_mesh_quantization"],
            "extensionsRequired": ["KHR_mesh_quantization"],
            "scene": 0,
            "scenes": [{"nodes": []}],
            "nodes": [],
            "meshes": [],
            "materials": [],
            "accessors": [],
            "bufferViews": [],
        }
        self.mats = {}

    def acc(self, datos, tipo, comp, normal=False, destino=34962, paso=None, minmax=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": datos.nbytes, "target": destino}
        if paso:
            v["byteStride"] = paso
        self.bin += datos.tobytes()
        self.j["bufferViews"].append(v)
        a = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": comp, "count": len(datos), "type": tipo}
        if normal:
            a["normalized"] = True
        if minmax:
            a["min"], a["max"] = minmax
        self.j["accessors"].append(a)
        return len(self.j["accessors"]) - 1

    def material(self, nombre):
        if nombre not in self.mats:
            self.mats[nombre] = len(self.j["materials"])
            self.j["materials"].append({"name": nombre})
        return self.mats[nombre]

    def nodo(self, nombre, grupos):
        todo = np.concatenate([g[1] for g in grupos])
        c = (todo.min(0) + todo.max(0)) / 2
        esc = float(np.abs(todo - c).max())
        prim = []
        tri = 0
        for mat, p, n, ao, idx in grupos:
            q = np.zeros((len(p), 4), np.int16)
            q[:, :3] = np.round((p - c) / esc * 32767)
            nq = np.zeros((len(p), 4), np.int8)
            nq[:, :3] = np.round(n * 127)
            col = np.full((len(p), 4), 255, np.uint8)
            col[:, :3] = np.round(np.clip(ao, 0, 1) * 255)[:, None]
            corto = len(p) < 65535
            i = idx.astype(np.uint16) if corto else idx
            mm = ([int(v) for v in q[:, :3].min(0)], [int(v) for v in q[:, :3].max(0)])
            prim.append(
                {
                    "attributes": {
                        "POSITION": self.acc(q, "VEC3", 5122, True, paso=8, minmax=mm),
                        "NORMAL": self.acc(nq, "VEC3", 5120, True, paso=4),
                        "COLOR_0": self.acc(col, "VEC4", 5121, True, paso=4),
                    },
                    "indices": self.acc(i, "SCALAR", 5123 if corto else 5125, destino=34963),
                    "material": self.material(mat),
                }
            )
            tri += len(idx) // 3
        self.j["meshes"].append({"name": nombre, "primitives": prim})
        self.j["nodes"].append(
            {
                "name": nombre,
                "mesh": len(self.j["meshes"]) - 1,
                "translation": [round(float(v), 6) for v in c],
                "scale": [esc] * 3,
            }
        )
        self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)
        print(f"GLB {nombre}: {tri} triángulos", flush=True)
        return tri

    def bytes(self):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j["buffers"] = [{"byteLength": len(self.bin)}]
        t = json.dumps(self.j, separators=(",", ":")).encode()
        t += b" " * (-len(t) % 4)
        total = 12 + 8 + len(t) + 8 + len(self.bin)
        return (
            struct.pack("<III", 0x46546C67, 2, total)
            + struct.pack("<II", len(t), 0x4E4F534A)
            + t
            + struct.pack("<II", len(self.bin), 0x004E4942)
            + bytes(self.bin)
        )


def glb(m, salida):
    formas.LIGERO = True
    escena = bpy.context.scene
    escena.render.engine = "CYCLES"
    escena.cycles.samples = 48
    mundo = bpy.data.worlds.new("ao")
    escena.world = mundo
    mundo.light_settings.distance = 0.03
    g = Glb()
    origen = [v * MM for v in REPLICA]

    def pon(ob):
        ob.location = origen
        return ob

    rep = [pon(piezas.base(m)), pon(piezas.pistolete(m))]
    grupos = []
    for ob in rep:
        grupos += tandas(ob, oclusion(ob, rep))
    total = g.nodo("replica", grupos)
    for slug, (_, montada, suelta) in piezas.PIEZAS.items():
        if montada:
            ob = pon(montada(m))
            total += g.nodo(f"m:{slug}", tandas(ob, oclusion(ob, rep)))
            bpy.data.objects.remove(ob, do_unlink=True)
        if suelta:
            # Suelta: centrada en el origen y apoyada en el tapete. Si no tiene forma propia, la web usa la montada.
            ob = suelta(m)
            co = np.array([v.co for v in ob.data.vertices])
            a, b = co.min(0), co.max(0)
            ob.location = (-(a[0] + b[0]) / 2, -(a[1] + b[1]) / 2, -a[2])
            total += g.nodo(f"s:{slug}", tandas(ob, oclusion(ob, [])))
            bpy.data.objects.remove(ob, do_unlink=True)
    objetos = atrezo(m)
    for ob in objetos:
        ob["terminado"] = True
    ob = formas.unir("atrezo", objetos)
    total += g.nodo("atrezo", tandas(ob, oclusion(ob, [])))
    g.j["scenes"][0]["extras"] = {
        "anclas": {k: [round(o + c * MM, 5) for o, c in zip(origen, v, strict=True)] for k, v in piezas.ANCLAS.items()}
    }
    datos = g.bytes()
    ruta = salida / "banco3d.bin"
    ruta.write_bytes(gzip.compress(datos, 9, mtime=0))
    print(f"GLB total: {total} triángulos, {len(datos)} bytes, {ruta.stat().st_size} con gzip", flush=True)
