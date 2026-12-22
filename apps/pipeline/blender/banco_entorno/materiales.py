# Materiales procedurales propios (sin texturas ni marcas): anodizado, pavón, polímero, vidrio tratado, goma, madera y
# tapete impreso. Cada uno lleva variación de rugosidad y desgaste solo en las aristas (menos del 3 % de la superficie).
import bpy

# Colores de los tokens de packages/ui (sRGB). El tapete y las tintas impresas salen de aquí; los metales, no.
TOKENS = {
    "carbon": "#15212A",
    "grafito": "#1F303B",
    "acero": "#3D525E",
    "cota": "#9CC3D0",
    "hueso": "#EFEBE1",
    "laton": "#C29A5B",
    "fde": "#B09A7A",
    "kraft": "#C9AE84",
    "naranja-senal": "#F27346",
}


def lineal(hexa):
    out = []
    for i in (1, 3, 5):
        c = int(hexa[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


class Red:
    """Ayuda mínima para montar nodos."""

    def __init__(self, nombre):
        self.mat = bpy.data.materials.new(nombre)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.bsdf = self.t.nodes["Principled BSDF"]
        self._coord = None

    def nodo(self, tipo, **entradas):
        n = self.t.nodes.new(tipo)
        for k, v in entradas.items():
            if k in n.inputs:
                n.inputs[k].default_value = v
            else:
                setattr(n, k, v)
        return n

    def une(self, a, sa, b, sb):
        self.t.links.new(a.outputs[sa], b.inputs[sb])

    @property
    def coord(self):
        if self._coord is None:
            self._coord = self.t.nodes.new("ShaderNodeTexCoord")
        return self._coord

    def ruido(self, escala, detalle=6.0, rugosidad=0.6, estirar=None):
        r = self.nodo("ShaderNodeTexNoise", Scale=escala, Detail=detalle, Roughness=rugosidad)
        if estirar:
            m = self.nodo("ShaderNodeMapping")
            m.inputs["Scale"].default_value = estirar
            self.une(self.coord, "Object", m, "Vector")
            self.une(m, "Vector", r, "Vector")
        else:
            self.une(self.coord, "Object", r, "Vector")
        return r

    def rampa(self, entrada, salida, paradas):
        r = self.t.nodes.new("ShaderNodeValToRGB")
        e = r.color_ramp.elements
        e[0].position, e[0].color = paradas[0]
        e[1].position, e[1].color = paradas[-1]
        for p, c in paradas[1:-1]:
            n = e.new(p)
            n.color = c
        self.une(entrada, salida, r, "Fac")
        return r

    def mates(self, op, a=None, b=None, va=0.5, vb=0.5):
        m = self.nodo("ShaderNodeMath", operation=op)
        for i, (x, v) in enumerate(((a, va), (b, vb))):
            if x is None:
                m.inputs[i].default_value = v
            else:
                self.t.links.new(x, m.inputs[i])
        return m.outputs[0]


def _gris(v):
    return (v, v, v, 1)


def metal(nombre, color, rugosidad=0.38, metalico=1.0, desgaste=0.5, color_filo=(0.32, 0.33, 0.35, 1), grano=0.03):
    r = Red(nombre)
    b = r.bsdf
    b.inputs["Metallic"].default_value = metalico
    grande = r.ruido(38, 4)
    fino = r.ruido(900, 3)
    rr = r.rampa(grande, "Fac", [(0.3, _gris(max(0, rugosidad - 0.08))), (0.7, _gris(rugosidad + 0.1))])
    r.une(rr, "Color", b, "Roughness")
    # Desgaste: solo donde el bisel cambia la normal, roto por un ruido (nunca una raya blanca de cómic).
    bis = r.nodo("ShaderNodeBevel", samples=6)
    bis.inputs["Radius"].default_value = 0.0007
    geo = r.nodo("ShaderNodeNewGeometry")
    dot = r.nodo("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    r.t.links.new(bis.outputs["Normal"], dot.inputs[0])
    r.t.links.new(geo.outputs["Normal"], dot.inputs[1])
    filo = r.mates("SUBTRACT", None, dot.outputs["Value"], va=1.0)
    filo = r.mates("MULTIPLY", filo, None, vb=9.0)
    mancha = r.rampa(r.ruido(120, 5, 0.7), "Fac", [(0.5, _gris(0)), (0.66, _gris(1))])
    masc = r.mates("MULTIPLY", filo, mancha.outputs["Color"])
    masc = r.mates("MULTIPLY", masc, None, vb=desgaste)
    masc = r.mates("MINIMUM", masc, None, vb=0.75)
    mez = r.nodo("ShaderNodeMix", data_type="RGBA")
    mez.inputs[6].default_value = color
    mez.inputs[7].default_value = color_filo
    r.t.links.new(masc, mez.inputs[0])
    r.t.links.new(mez.outputs[2], b.inputs["Base Color"])
    rel = r.nodo("ShaderNodeBump", Strength=grano, Distance=0.0002)
    r.une(fino, "Fac", rel, "Height")
    r.une(rel, "Normal", b, "Normal")
    return r.mat


def polimero(nombre, color, rugosidad=0.56, relieve=0.16, moleteado=False):
    r = Red(nombre)
    b = r.bsdf
    b.inputs["Specular IOR Level"].default_value = 0.28
    grande = r.ruido(26, 5)
    tono = r.rampa(
        grande,
        "Fac",
        [(0.3, tuple(c * 0.82 for c in color[:3]) + (1,)), (0.72, tuple(c * 1.14 for c in color[:3]) + (1,))],
    )
    r.une(tono, "Color", b, "Base Color")
    rr = r.rampa(grande, "Fac", [(0.25, _gris(rugosidad - 0.07)), (0.75, _gris(rugosidad + 0.08))])
    r.une(rr, "Color", b, "Roughness")
    grano = r.ruido(1500, 2)
    rel = r.nodo("ShaderNodeBump", Strength=relieve, Distance=0.0003)
    r.une(grano, "Fac", rel, "Height")
    ultimo = rel
    if moleteado:
        chk = r.nodo("ShaderNodeTexVoronoi", Scale=560.0)
        chk.distance = "CHEBYCHEV"
        chk.inputs["Randomness"].default_value = 0.0
        m = r.nodo("ShaderNodeMapping")
        m.inputs["Rotation"].default_value = (0, 0, 0.785)
        r.une(r.coord, "Object", m, "Vector")
        r.une(m, "Vector", chk, "Vector")
        rel2 = r.nodo("ShaderNodeBump", Strength=0.55, Distance=0.0006, invert=True)
        r.une(chk, "Distance", rel2, "Height")
        r.une(rel, "Normal", rel2, "Normal")
        ultimo = rel2
    r.une(ultimo, "Normal", b, "Normal")
    return r.mat


def lente(nombre, tinte):
    """Lente con tratamiento: cuerpo oscuro, reflejo de color y capa pulida. No simula transparencia (se ve de canto)."""
    r = Red(nombre)
    b = r.bsdf
    b.inputs["Base Color"].default_value = (0.004, 0.006, 0.009, 1)
    b.inputs["Roughness"].default_value = 0.03
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Coat Roughness"].default_value = 0.02
    b.inputs["Coat Tint"].default_value = tinte
    b.inputs["Specular Tint"].default_value = tinte
    b.inputs["Specular IOR Level"].default_value = 1.0
    return r.mat


def emisor(nombre, color, fuerza):
    r = Red(nombre)
    r.bsdf.inputs["Emission Color"].default_value = color
    r.bsdf.inputs["Emission Strength"].default_value = fuerza
    r.bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
    return r.mat


def tapete():
    """Tapete de caucho con la retícula del «plano de cotas» impresa (sin números: no es una regla ni una medida)."""
    r = Red("tapete")
    b = r.bsdf
    base = lineal("#2B3F4A")
    grande = r.ruido(7, 8, 0.62)
    fino = r.ruido(420, 4, 0.7)
    oscuro = tuple(c * 0.62 for c in base[:3]) + (1,)
    claro = tuple(c * 1.25 for c in base[:3]) + (1,)
    fondo = r.rampa(grande, "Fac", [(0.28, oscuro), (0.74, claro)])
    sep = r.nodo("ShaderNodeSeparateXYZ")
    r.une(r.coord, "Object", sep, "Vector")

    def retic(paso, ancho):
        ejes = []
        for eje in ("X", "Y"):
            m = r.mates("PINGPONG", sep.outputs[eje], None, vb=paso / 2)
            ejes.append(r.mates("LESS_THAN", m, None, vb=ancho))
        return r.mates("MAXIMUM", ejes[0], ejes[1])

    fina = r.mates("MULTIPLY", retic(0.02, 0.00011), None, vb=0.2)
    gruesa = r.mates("MULTIPLY", retic(0.1, 0.00022), None, vb=0.5)
    tinta = r.mates("MAXIMUM", fina, gruesa)
    # La tinta está gastada donde más se trabaja.
    gastado = r.rampa(r.ruido(16, 9, 0.75), "Fac", [(0.36, _gris(0.08)), (0.62, _gris(1))])
    tinta = r.mates("MULTIPLY", tinta, gastado.outputs["Color"])
    mez = r.nodo("ShaderNodeMix", data_type="RGBA")
    mez.inputs[7].default_value = lineal(TOKENS["cota"])
    r.t.links.new(tinta, mez.inputs[0])
    r.t.links.new(fondo.outputs["Color"], mez.inputs[6])
    # Rozaduras claras, muy finas y estiradas, en dos direcciones.
    raya = r.rampa(r.ruido(30, 10, 0.8, estirar=(1, 26, 1)), "Fac", [(0.66, _gris(0)), (0.72, _gris(0.16))])
    raya2 = r.rampa(r.ruido(26, 10, 0.8, estirar=(22, 1, 1)), "Fac", [(0.67, _gris(0)), (0.73, _gris(0.12))])
    rayas = r.mates("MAXIMUM", raya.outputs["Color"], raya2.outputs["Color"])
    mez2 = r.nodo("ShaderNodeMix", data_type="RGBA")
    mez2.inputs[7].default_value = lineal("#6E8088")
    r.t.links.new(rayas, mez2.inputs[0])
    r.t.links.new(mez.outputs[2], mez2.inputs[6])
    r.t.links.new(mez2.outputs[2], b.inputs["Base Color"])
    rr = r.rampa(grande, "Fac", [(0.25, _gris(0.52)), (0.8, _gris(0.78))])
    r.une(rr, "Color", b, "Roughness")
    b.inputs["Specular IOR Level"].default_value = 0.35
    rel = r.nodo("ShaderNodeBump", Strength=0.28, Distance=0.0005)
    r.une(fino, "Fac", rel, "Height")
    r.une(rel, "Normal", b, "Normal")
    return r.mat


def madera(nombre="madera", claro="#6B4327", oscuro="#2B170C"):
    r = Red(nombre)
    b = r.bsdf
    veta = r.ruido(9, 12, 0.72, estirar=(1.1, 26, 26))
    onda = r.ruido(2.4, 3, 0.5, estirar=(0.6, 7, 7))
    mezcla = r.mates(
        "ADD",
        r.mates("MULTIPLY", veta.outputs["Fac"], None, vb=0.62),
        r.mates("MULTIPLY", onda.outputs["Fac"], None, vb=0.4),
    )
    col = r.nodo("ShaderNodeValToRGB")
    e = col.color_ramp.elements
    e[0].position, e[0].color = 0.36, lineal(oscuro)
    e[1].position, e[1].color = 0.68, lineal(claro)
    r.t.links.new(mezcla, col.inputs[0])
    r.une(col, "Color", b, "Base Color")
    rr = r.rampa(veta, "Fac", [(0.3, _gris(0.62)), (0.7, _gris(0.4))])
    r.une(rr, "Color", b, "Roughness")
    rel = r.nodo("ShaderNodeBump", Strength=0.35, Distance=0.0008)
    r.une(veta, "Fac", rel, "Height")
    r.une(rel, "Normal", b, "Normal")
    return r.mat


def crear():
    neutro = (0.020, 0.0215, 0.024, 1)
    return {
        "anodizado": metal("anodizado", neutro, 0.46, 0.55, 0.6, grano=0.08),
        "anodizado2": metal("anodizado2", (0.032, 0.034, 0.037, 1), 0.38, 0.75, 0.55),
        "pavon": metal("pavon", (0.030, 0.032, 0.036, 1), 0.34, 0.8, 0.45),
        "acero": metal("acero", (0.36, 0.35, 0.33, 1), 0.27, 1.0, 0.3, (0.6, 0.6, 0.58, 1)),
        "polimero": polimero("polimero", (0.0072, 0.0082, 0.0098, 1), 0.5),
        "polimero-grip": polimero("polimero-grip", (0.0072, 0.0082, 0.0098, 1), 0.6, 0.2, True),
        "tierra": polimero("tierra", (0.138, 0.110, 0.074, 1), 0.58),
        "tierra-grip": polimero("tierra-grip", (0.126, 0.100, 0.067, 1), 0.64, 0.2, True),
        "goma": polimero("goma", (0.012, 0.012, 0.013, 1), 0.78, 0.35),
        "negro": polimero("negro", (0.002, 0.002, 0.002, 1), 0.9),
        "carton": polimero("carton", (0.205, 0.128, 0.066, 1), 0.82, 0.3),
        "cinta": polimero("cinta", (0.235, 0.150, 0.080, 1), 0.3, 0.05),
        "etiqueta": polimero("etiqueta", (0.42, 0.40, 0.36, 1), 0.7, 0.08),
        "lente-ambar": lente("lente-ambar", (1.0, 0.45, 0.16, 1)),
        "lente-verde": lente("lente-verde", (0.22, 0.85, 0.62, 1)),
        "laton": metal("laton", (0.56, 0.37, 0.15, 1), 0.3, 1.0, 0.3, (0.9, 0.72, 0.42, 1)),
    }
