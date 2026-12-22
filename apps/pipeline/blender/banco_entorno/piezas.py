# Réplica tipo AR y accesorios del entorno del Banco: modelado propio, paramétrico y SIN marcajes. Nivel T0
# («ilustrativa», ADR-0011): forma genérica de la plataforma, no la de un producto. Solo el raíl usa medidas de norma.
# Origen: eje del cañón en y=0 y unión de cajón y guardamanos en x=0. Milímetros.
import itertools
import math

from formas import caja, cortar, curva, extruir, girar, loft, mover, rail, superelipse, tira, torno, unir

# Las ópticas van adelantadas: detrás tiene que caber el magnificador sin atravesar la mira trasera abatida.
OPTICA_X = -46
# Dónde va cada accesorio (mm). Lo usa también el manifiesto para anclar etiquetas y líneas guía.
ANCLAS = {
    "optic": (-46, 62, 6),
    "magnifier": (-130, 60, 6),
    "muzzle": (330, 0, 6),
    "light": (168, 0, 44),
    "foregrip": (110, -24, 6),
    "magazine": (-36, -140, 10),
    "stock": (-340, -26, 10),
}


def pasador(n, x, y, z, r, m, ranura=True):
    c = torno(n, [(0, r), (1.6, r)], m["pavon"], (x, y, z), "z", 32, 0.4)
    if ranura:
        cortar(c, caja("r", x - r * 0.62, x + r * 0.62, y - 0.55, y + 0.55, z + 0.9, z + 4, None, 0))
    return c


def base(m):
    an, an2, pav, ace, pol = m["anodizado"], m["anodizado2"], m["pavon"], m["acero"], m["polimero"]
    o = []
    # ── Cajón superior: sección real (cuerpo redondeado que sube hasta el cuello del raíl), no una losa.
    sec = [
        (-15, -21, 3),
        (15, -21, 3),
        (19, -15, 5),
        (19.4, 6, 9),
        (13, 19, 6),
        (9, 23),
        (-9, 23),
        (-13, 19, 6),
        (-19.4, 6, 9),
        (-19, -15, 5),
    ]
    sup = extruir("superior", sec, -198, -1, an, 0.9, 3, plano="yz")
    hueco = extruir("h", [(-110, -7, 3), (-47, -7, 3), (-47, 11, 3), (-110, 11, 3)], 9, 40, None, 0)
    cortar(sup, hueco)
    o.append(sup)
    o.append(torno("cierre", [(-114, 11.6), (-44, 11.6)], ace, (0, 1, 2.5), "x", 48, 0.4))
    o.append(caja("extractor", -60, -49, -2, 4.5, 11, 13.6, pav, 0.5))
    o.append(caja("marco-puerto-i", -45.5, -42.5, -11, 13, 14, 20.4, an, 0.6))
    # Tapa guardapolvo abierta, con su eje y nervios.
    o.append(torno("eje-tapa", [(-114, 1.7), (-40, 1.7)], pav, (0, -10.5, 20.2), "x", 20, 0.3))
    tapa = extruir("tapa", [(-110, -12, 1.5), (-46, -12, 1.5), (-46, -30, 3), (-110, -30, 3)], 19, 20.6, an2, 0.4)
    o.append(girar(tapa, -12, "X", (0, -11, 20)))
    nerv = extruir(
        "nervio", [(-104, -16, 1.5), (-52, -16, 1.5), (-52, -26, 1.5), (-104, -26, 1.5)], 20.2, 21.4, an2, 0.4
    )
    o.append(girar(nerv, -12, "X", (0, -11, 20)))
    # Deflector de vainas y empujador de cierre.
    d = extruir("deflector", [(-133, -4, 2), (-113, -4, 2), (-113, 15, 3), (-120, 17, 3)], 10, 27, an, 1.4, 4)
    cortar(d, girar(caja("cd", -150, -126, -20, 30, 18, 60, None, 0), 34, "Y", (-126, 0, 18)))
    o.append(d)
    alo = torno("alojamiento", [(-26, 8.8), (4, 9.6), (22, 6)], an, (0, 0, 0), "x", 40, 1.2)
    o.append(mover(girar(alo, 20, "Y", (0, 0, 0)), -156, 1, 18))
    bot = torno("empujador", [(-38, 6.0), (-37, 7.0), (-29, 7.0), (-28, 4.6), (-24, 4.6)], pav, (0, 0, 0), "x", 40, 0.4)
    o.append(mover(girar(bot, 20, "Y", (0, 0, 0)), -156, 1, 18))
    # Palanca de armado.
    o.append(caja("palanca-t", -217, -199, 13, 21, -9, 9, an2, 1.2))
    o.append(
        extruir(
            "palanca-ala",
            [(-215, -21, 3), (-204, -21, 3), (-200, -10), (-200, 10), (-204, 21, 3), (-215, 21, 3)],
            13.6,
            20,
            an2,
            1.0,
            plano="xz",
        )
    )
    o += rail("rail-sup", -196, -3, an)
    # Anillo delantero y tuerca.
    o.append(torno("anillo", [(-3, 20.5), (4, 20.5), (6, 19)], an2, lados=72, bisel=0.8))
    # ── Cajón inferior.
    inf = extruir(
        "inferior",
        [
            (-3, -20),
            (-3, -33, 3),
            (-8, -36, 4),
            (-79, -40, 6),
            (-82, -44, 3),
            (-141, -46, 6),
            (-151, -54, 4),
            (-180, -50, 4),
            (-196, -33, 10),
            (-207, -26, 5),
            (-207, -8, 3),
            (-199, -8),
            (-199, -20),
        ],
        -12.4,
        12.4,
        an,
        1.6,
        4,
    )
    o.append(inf)
    brocal = extruir(
        "brocal",
        [(-3, -23, 2), (-7, -74, 3), (-9.5, -80, 2), (-77, -72, 2), (-79, -66, 3), (-80, -23, 6)],
        -15.6,
        15.6,
        an,
        2.0,
        4,
    )
    cortar(brocal, extruir("rebaje", [(-13, -34, 5), (-16, -66, 5), (-70, -61, 5), (-71, -34, 5)], 14.8, 30, None, 0))
    o.append(brocal)
    lab = extruir("labio", [(-5.6, -73, 1), (-8.6, -83, 2), (-79, -75, 2), (-80, -65, 1)], -17.2, 17.2, an, 1.3, 3)
    o.append(lab)
    o.append(torno("torre", [(-209, 18), (-193, 18), (-190, 15)], an, (0, -2, 0), "x", 56, 1.2))
    # Retén del cargador con su guarda.
    o.append(extruir("guarda-reten", [(-103, -27, 2), (-82, -27, 4), (-82, -41, 4), (-103, -41, 2)], 11, 14.6, an, 1.2))
    b = extruir("reten", [(-99, -30, 1.5), (-88, -30, 1.5), (-88, -38, 1.5), (-99, -38, 1.5)], 14, 17.6, pav, 0.6)
    cortar(b, *[caja(f"c{i}", -97.6 + i * 2.6, -96.4 + i * 2.6, -40, -28, 16.9, 20, None, 0) for i in range(4)])
    o.append(b)
    for n, x, y, r in (("p1", -13, -27, 4.4), ("p2", -187, -27, 4.4)):
        o.append(torno(n + "b", [(0, r + 1.6), (1.2, r + 1.6)], an, (x, y, 12.2), "z", 36, 0.5))
        o.append(pasador(n, x, y, 13.0, r, m, False))
    o.append(pasador("p3", -124, -33, 12.2, 2.7, m))
    o.append(pasador("p4", -107.5, -23.4, 12.2, 2.4, m))
    # Selector.
    o.append(torno("selector-eje", [(0, 5.6), (2.4, 5.6), (3.4, 4.4)], pav, (-146, -31, 12), "z", 36, 0.4))
    s = extruir(
        "selector",
        [(-148.6, -31, 1), (-146, -28.4, 1), (-128, -29.4, 1.6), (-128, -32.4, 1.6), (-146, -33.6, 1)],
        14,
        17.4,
        pav,
        0.8,
    )
    o.append(s)
    # Guardamonte y gatillo.
    o.append(
        tira(
            "guardamonte",
            curva([(-81, -43), (-85, -58), (-94, -68), (-114, -70), (-134, -69), (-145, -62), (-150, -51)], 6),
            3.4,
            -6.5,
            6.5,
            an,
            0.9,
        )
    )
    o.append(tira("gatillo", curva([(-118, -40), (-119, -48), (-115, -56), (-109, -62)], 6), 4.4, -3.4, 3.4, pav, 1.2))
    # Placa trasera, tuerca y tubo.
    o.append(torno("placa", [(-213, 19.5), (-209, 19.5)], pav, (0, -2, 0), "x", 56, 0.7))
    t = torno("tuerca", [(-225, 17), (-224, 18), (-214, 18), (-213, 17)], pav, (0, -2, 0), "x", 56, 0.4)
    cortar(
        t, *[girar(caja(f"m{i}", -226, -220, 14, 24, -2, 2, None, 0), i * 60 + 20, "X", (0, -2, 0)) for i in range(6)]
    )
    o.append(t)
    tubo = torno("tubo", [(-392, 13), (-389, 14.7), (-225, 14.7)], an2, (0, -2, 0), "x", 56, 0.6)
    o.append(tubo)
    o.append(caja("carril-tubo", -386, -228, -21, -12, -3.6, 3.6, an2, 0.8))
    # ── Guardamanos RIS de cuatro raíles: cuerpo octogonal, raíles en las cuatro caras y ventilación oblicua.
    k, c = 22.6, 12.5
    oct_ = [(-c, -k, 2), (c, -k, 2), (k, -c, 2), (k, c, 2), (c, k, 2), (-c, k, 2), (-k, c, 2), (-k, -c, 2)]
    gm = extruir("guardamanos", oct_, 7, 232, an, 0.9, 3, plano="yz")
    cort = []
    for i in range(9):
        x = 24 + i * 23.9
        for g in (45, 135):
            v = extruir("v", [(x - 6.6, -4, 4), (x + 6.6, -4, 4), (x + 6.6, 4, 4), (x - 6.6, 4, 4)], 14, 60, None, 0)
            cort.append(girar(v, 90 - g, "X", (0, 0, 0)))
    cortar(gm, *cort)
    o.append(gm)
    for lado in ("arriba", "abajo", "derecha", "izquierda"):
        o += rail(f"rail-{lado}", 9, 230, an, lado=lado)
    o.append(torno("cana-int", [(8, 12.5), (240, 12.5)], pav, lados=40))
    for y in (-15.6, 15.6):
        for x in (14, 226):
            t = torno("tor", [(24, 2.4), (25.6, 2.4)], ace, (x, 0, 0), "z", 24, 0.3)
            o.append(girar(t, -45 if y > 0 else 45, "X", (0, 0, 0)))
    # ── Cañón, bloque de gases bajo y rosca.
    o.append(torno("canon", [(228, 9.6), (268, 9.6), (270, 8.4), (296, 8.4)], pav, lados=48, bisel=0.4))
    o.append(torno("hombro", [(294, 9.4), (298, 9.4)], pav, lados=48, bisel=0.3))
    rosca = [(297, 5.8)]
    for i in range(12):
        rosca += [(298 + i * 1.25, 6.8), (298.6 + i * 1.25, 6.0)]
    o.append(torno("rosca", [*rosca, (314, 5.6)], ace, lados=40, bisel=0))
    # ── Miras de emergencia abatidas: rompen la línea del raíl como en una réplica de verdad.
    for x, s in ((-188, 1), (206, -1)):
        o.append(caja("bm", x - 9, x + 9, 28, 35.6, -11, 11, pol, 1.0))
        o.append(
            extruir(
                "bh",
                [(x + s * 4, 34, 2), (x + s * 42, 34, 3), (x + s * 42, 40, 4), (x + s * 2, 41.5, 4)],
                -7.5,
                7.5,
                pol,
                1.2,
            )
        )
        o.append(torno("be", [(-12.5, 2.6), (12.5, 2.6)], ace, (x, 37, 0), "z", 24, 0.4))
    return unir("base", o)


def pistolete(m):
    sec = []
    for t, dx, rx, rz in (
        (0.0, 2, 15, 11.0),
        (0.1, 1, 16.4, 12.6),
        (0.24, -1.0, 15.2, 13.2),
        (0.36, 1.4, 16.8, 13.8),
        (0.5, -0.6, 15.6, 14.0),
        (0.72, 0, 16.2, 14.2),
        (0.9, 0.6, 17.6, 14.4),
        (1.0, 0.8, 18.0, 14.0),
    ):
        cx, y = -163 - 36 * t + dx, -49 - 90 * t
        sec.append([(cx + a, y + a * -0.12, b) for a, b in superelipse(rx, rz, 3.0)])
    o = [loft("puno", sec, m["tierra"], 1.4, 3)]
    pan = extruir(
        "panel",
        [(-180.5, -62, 5), (-155.5, -62, 5), (-182, -128, 5), (-207, -128, 5)],
        12.6,
        14.9,
        m["tierra-grip"],
        1.0,
    )
    # Estrías de agarre, transversales al eje del pistolete.
    eje = math.degrees(math.atan2(-90, -36)) + 90
    estrias = []
    for j in range(13):
        t = 0.22 + 0.048 * j
        x, y = -163 - 36 * t, -49 - 90 * t
        estrias.append(
            girar(caja("es", x - 9, x + 9, y - 0.75, y + 0.75, 14.0, 20, None, 0), eje, "Z", (x, y, 0))
        )
    cortar(pan, *estrias)
    o.append(pan)
    o.append(
        extruir("espolon", [(-184, -46, 2), (-150, -46, 2), (-152, -53, 3), (-181, -56, 6)], -12, 12, m["tierra"], 1.6)
    )
    o.append(
        extruir(
            "base-grip",
            [(-217, -134, 3), (-181, -138, 3), (-182, -144, 3), (-218, -140, 3)],
            -14,
            14,
            m["polimero"],
            1.2,
        )
    )
    return unir("pistolete", o)


def culata_telescopica(m):
    t, p = m["tierra"], m["polimero"]
    o = []
    cuerpo = torno("manguito", [(-398, 19), (-262, 19), (-258, 17)], t, (0, -1, 0), "x", 56, 1.4)
    o.append(cuerpo)
    for s in (1, -1):
        o.append(
            extruir(
                "mejilla",
                [(-396, -13, 5), (-290, -13, 6), (-276, -4, 4), (-276, 6, 4), (-290, 14, 6), (-396, 14, 5)],
                12 * s - 4,
                12 * s + 9.5 * s if s > 0 else 12 * s + 4,
                t,
                2.6,
                5,
            )
        )
    lateral = extruir(
        "cuerpo",
        [
            (-402, 16, 4),
            (-402, -104, 7),
            (-392, -106, 6),
            (-376, -98, 10),
            (-322, -40, 18),
            (-286, -31, 8),
            (-268, -28, 5),
            (-268, -10),
        ],
        -9.5,
        9.5,
        t,
        2.6,
        5,
    )
    cortar(
        lateral,
        extruir(
            "hueco", [(-387, -34, 8), (-387, -84, 8), (-377, -82, 7), (-336, -40, 8), (-344, -34, 6)], -40, 40, None, 0
        ),
    )
    o.append(lateral)
    borde = extruir("nervio", [(-383, -28, 3), (-334, -28, 3), (-322, -33, 3), (-383, -33, 3)], -11.5, 11.5, t, 1.2)
    o.append(borde)
    o.append(
        extruir(
            "palanca", [(-330, -27, 2), (-282, -26, 2), (-276, -31, 2), (-286, -37, 4), (-326, -38, 4)], -6, 6, p, 1.6
        )
    )
    cant = extruir(
        "cantonera", [(-409, 20, 5), (-400, 21, 2), (-400, -108, 2), (-407, -108, 5)], -17.5, 17.5, m["goma"], 2.2, 4
    )
    cortar(cant, *[caja(f"g{i}", -420, -405.8, 8 - i * 8.6, 11 - i * 8.6, -30, 30, None, 0) for i in range(13)])
    o.append(cant)
    o.append(torno("anilla", [(0, 6), (3, 6)], m["pavon"], (-352, -14, 20.4), "z", 36, 0.6))
    o.append(torno("anilla2", [(2.2, 3.6), (3.6, 3.6)], m["negro"], (-352, -14, 20.4), "z", 36, 0.2))
    return unir("culata-telescopica", o)


def culata_fija(m):
    p = m["polimero"]
    o = []
    cu = extruir(
        "cuerpo",
        [(-230, 15, 5), (-300, 17, 20), (-402, 20, 6), (-404, -92, 6), (-390, -95, 6), (-300, -34, 30), (-232, -22, 5)],
        -15,
        15,
        p,
        5.5,
        6,
    )
    cortar(cu, extruir("h", [(-384, -30, 9), (-384, -74, 9), (-330, -38, 9), (-326, -30, 6)], -40, 40, None, 0))
    o.append(cu)
    o.append(
        extruir(
            "panel",
            [(-372, 9, 4), (-262, 6, 4), (-258, -12, 5), (-310, -20, 14), (-372, -21, 5)],
            13,
            16.1,
            m["polimero-grip"],
            1.0,
        )
    )
    o.append(
        extruir(
            "cantonera", [(-411, 21, 5), (-402, 22, 2), (-403, -96, 2), (-409, -96, 5)], -16.5, 16.5, m["goma"], 2.2, 4
        )
    )
    o.append(torno("collar", [(-236, 17.8), (-227, 17.8)], p, (0, -2, 0), "x", 48, 1.0))
    return unir("culata-fija", o)


def _cargador(m, mat, largo, nervios, nombre):
    """Curva suave hacia la boca, sección con espina delantera y trasera, nervios y base ensanchada."""
    camino = curva([(-41.6, -60), (-40.6, -95), (-36.6, -140), (-27.5, -190), (-14, -236)], 8)
    pts, acum = [camino[0]], 0.0
    for a, b in itertools.pairwise(camino):
        d = math.dist(a, b)
        if acum + d > largo:
            f = (largo - acum) / d
            pts.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
            break
        acum += d
        pts.append(b)

    def marco(i):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        L = math.dist(a, b)
        tx, ty = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        return pts[i], (-ty, tx)

    def seccion(i, rx, rz, dz=0.0):
        (cx, cy), (nx, ny) = marco(i)
        return [(cx + nx * a, cy + ny * a, b + dz) for a, b in superelipse(rx, rz, 6.0, 56)]

    n = len(pts)
    o = [loft(nombre + "-c", [seccion(i, 30.6, 11.2) for i in range(n)], mat, 0.6)]
    # Espinas: bandas en relieve delante y detrás.
    for s in (1, -1):
        ban = []
        for i in range(3, n):
            (cx, cy), (nx, ny) = marco(i)
            ban.append(
                [(cx + nx * (s * 27.0 + a), cy + ny * (s * 27.0 + a), b) for a, b in superelipse(4.6, 12.3, 5, 28)]
            )
        o.append(loft(f"{nombre}-e{s}", ban, mat, 0.6))
    # Nervios horizontales en la mitad inferior.
    tot = sum(math.dist(a, b) for a, b in itertools.pairwise(pts))
    for j in range(nervios):
        s_ = tot * (0.30 + 0.60 * j / max(1, nervios - 1))
        ac = 0.0
        for i in range(n - 1):
            d = math.dist(pts[i], pts[i + 1])
            if ac + d >= s_:
                f = (s_ - ac) / d
                (_, nn) = marco(i)
                cx = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f
                cy = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f
                tx, ty = -nn[1] * -1, nn[0] * -1
                ani = []
                for h, g in ((-2.1, -0.4), (-1.3, 0.75), (1.3, 0.75), (2.1, -0.4)):
                    ani.append(
                        [
                            (cx + nn[0] * a + tx * h, cy + nn[1] * a + ty * h, b)
                            for a, b in superelipse(24, 11.0 + g, 8, 40)
                        ]
                    )
                o.append(loft(f"{nombre}-n{j}", ani, mat, 0.3, 1))
                break
            ac += d
    # Base.
    (cx, cy), (nx, ny) = marco(n - 1)
    tx, ty = ny, -nx
    if ty > 0:
        tx, ty = -tx, -ty
    bas = []
    for h, rx, rz in ((-5, 31.5, 12.6), (-3.5, 34.5, 14.4), (5.5, 35.5, 14.6), (8.5, 34, 13.4)):
        bas.append([(cx + nx * a + tx * h, cy + ny * a + ty * h, b) for a, b in superelipse(rx, rz, 5, 56)])
    o.append(loft(nombre + "-b", bas, m["polimero"], 0.8, 3))
    return unir(nombre, o)


def cargador_polimero(m):
    return _cargador(m, m["polimero"], 158, 13, "cargador-polimero")


def cargador_corto(m):
    return _cargador(m, m["tierra"], 104, 8, "cargador-corto")


def apagallamas(m):
    c = torno(
        "apag",
        [(299, 9.6), (301, 11), (316, 11), (317.5, 10), (320, 10), (321.5, 11), (341, 11), (344, 9.8)],
        m["pavon"],
        lados=64,
        bisel=0.4,
    )
    cort = [
        girar(
            extruir("s", [(323, -1.9, 1.8), (340, -1.9, 1.8), (340, 1.9, 1.8), (323, 1.9, 1.8)], 3, 30, None, 0),
            a,
            "X",
            (0, 0, 0),
        )
        for a in (-72, -24, 24, 72, 120)
    ]
    cort.append(torno("int", [(318, 6.4), (350, 6.4)], None, lados=40, bisel=0))
    cortar(c, *cort)
    plano = caja("llave", 303, 313, 9.6, 20, -20, 20, None, 0)
    cortar(c, plano)
    return unir("apagallamas", [c])


def _silenciador(m, nombre, x0, largo, r, mat):
    perfil = [(x0, r - 6), (x0 + 1, r - 2), (x0 + 4, r - 1)]
    perfil += [(x0 + 18, r - 1), (x0 + 19.5, r)]
    perfil += [(x0 + largo - 22, r), (x0 + largo - 20.5, r - 1.4), (x0 + largo - 18, r - 1.4), (x0 + largo - 16.5, r)]
    perfil += [(x0 + largo - 3, r), (x0 + largo, r - 3)]
    c = torno(nombre + "-c", perfil, mat, lados=96, bisel=0.6)
    cort = [torno("b", [(x0 + largo - 6, 5.4), (x0 + largo + 5, 5.4)], None, lados=40, bisel=0)]
    for i in range(24):
        cort.append(girar(caja("k", x0 + 5, x0 + 17, r - 1.9, r + 3, -0.8, 0.8, None, 0), i * 15, "X", (0, 0, 0)))
    for a in (-60, 0, 60, 120, 180, 240):
        v = extruir(
            "e",
            [(x0 + 30, -2.6, 2.4), (x0 + largo - 32, -2.6, 2.4), (x0 + largo - 32, 2.6, 2.4), (x0 + 30, 2.6, 2.4)],
            r - 1.1,
            r + 9,
            None,
            0,
        )
        cort.append(girar(v, a, "X", (0, 0, 0)))
    cortar(c, *cort)
    return c


def silenciador(m):
    return unir("silenciador", [_silenciador(m, "silenciador", 299, 134, 16.5, m["anodizado2"])])


def silenciador_cw(m):
    c = _silenciador(m, "silenciador-cw", 299, 104, 19, m["tierra"])
    return unir("silenciador-cw", [c, torno("aro", [(299, 14), (303, 18.4), (310, 18.4)], m["pavon"], bisel=0.6)])


def _garra(m, x0, x1, y=31.0, alto=6.0):
    """Montura que abraza el raíl: base, mordaza y tornillo con su tuerca del lado visible."""
    o = [
        extruir(
            "garra",
            [
                (-13.4, y - 6.4, 1.2),
                (-13.4, y + alto, 2),
                (13.4, y + alto, 2),
                (13.4, y - 6.4, 1.2),
                (10.2, y - 5.6),
                (10.2, y - 0.4),
                (-10.2, y - 0.4),
                (-10.2, y - 5.6),
            ],
            x0,
            x1,
            m["anodizado2"],
            0.8,
            plano="yz",
        )
    ]
    cx = (x0 + x1) / 2
    for dx in (0,) if x1 - x0 < 30 else (-(x1 - x0) * 0.28, (x1 - x0) * 0.28):
        o.append(torno("tuerca", [(13, 4.6), (17, 4.6), (17.6, 3.9)], m["pavon"], (cx + dx, y - 1.8, 0), "z", 6, 0.4))
        o.append(torno("vast", [(17, 2.2), (19, 2.2)], m["acero"], (cx + dx, y - 1.8, 0), "z", 24, 0.3))
    return o


def punto_rojo(m):
    """Punto rojo tubular con montura alta."""
    an, pav = m["anodizado"], m["pavon"]
    cy, x = 66.5, OPTICA_X
    o = _garra(m, x - 21, x + 21)
    o.append(
        extruir(
            "poste",
            [(x - 17, 36), (x + 17, 36), (x + 13, 46, 8), (x + 15, 54), (x - 15, 54), (x - 13, 46, 8)],
            -8,
            8,
            m["anodizado2"],
            1.4,
        )
    )
    o.append(torno("cuna", [(x - 15, 18.6), (x + 15, 18.6)], m["anodizado2"], (0, cy, 0), "x", 72, 1.0))
    c = torno(
        "tubo",
        [
            (x - 37, 15.6),
            (x - 36, 17.4),
            (x - 27, 17.4),
            (x - 25, 15.6),
            (x + 22, 15.6),
            (x + 25, 18.6),
            (x + 38, 18.6),
            (x + 39, 17.4),
        ],
        an,
        (0, cy, 0),
        "x",
        80,
        0.6,
    )
    cortar(
        c,
        torno("a", [(x + 33, 16), (x + 60, 16)], None, (0, cy, 0), bisel=0),
        torno("b", [(x - 60, 14.4), (x - 33, 14.4)], None, (0, cy, 0), bisel=0),
    )
    o.append(c)
    o.append(torno("lente", [(x + 32, 15.9), (x + 33.5, 15.9)], m["lente-ambar"], (0, cy, 0), "x", 64, 0.2))
    o.append(
        torno("torreta", [(14, 8.2), (19.5, 8.2), (20.5, 7.4), (27, 7.4), (27.8, 6.6)], an, (x, cy, 0), "y", 48, 0.5)
    )
    man = torno(
        "mando", [(14, 10.6), (20, 10.6), (21, 9.6), (28.5, 9.6), (29.5, 8.6)], an, (x + 1, cy, 0), "z", 64, 0.5
    )
    cortar(
        man,
        *[
            mover(girar(caja("k", 9.0, 12, -0.7, 0.7, 21.6, 32, None, 0), i * 18, "Z", (0, 0, 0)), x + 1, cy)
            for i in range(20)
        ],
    )
    o.append(man)
    o.append(torno("tapa", [(29, 5.2), (30.2, 5.2)], pav, (x + 1, cy, 0), "z", 40, 0.3))
    o.append(caja("ranura", x - 2.6, x + 4.6, cy - 0.7, cy + 0.7, 30, 30.6, m["negro"], 0.1))
    return unir("punto-rojo", o)


def reflex(m):
    """Réflex abierto de ventana grande."""
    an, pol = m["anodizado"], m["polimero"]
    x = OPTICA_X
    o = _garra(m, x - 32, x + 30)
    o.append(
        extruir(
            "cuerpo",
            [(x - 41, 37, 2), (x + 36, 37, 2), (x + 38, 46, 3), (x + 20, 50, 4), (x - 38, 52, 4), (x - 42, 47, 3)],
            -15,
            15,
            an,
            1.6,
            4,
        )
    )
    for s in (1, -1):
        a = extruir(
            "lado",
            [(x + 34, 46, 2), (x + 30, 80, 8), (x + 22, 87, 5), (x - 4, 87, 5), (x - 16, 50, 3)],
            s * 17.5 - 1.7,
            s * 17.5 + 1.7,
            an,
            1.1,
        )
        cortar(
            a,
            extruir(
                "v",
                [(x + 26, 53, 3), (x + 23.6, 74, 5), (x + 18, 80, 4), (x + 3, 80, 4), (x - 5, 53, 3)],
                -60,
                60,
                None,
                0,
            ),
        )
        o.append(a)
    o.append(extruir("techo", [(x + 24, 84, 1), (x + 22, 87.4, 2), (x - 4, 87.4, 2), (x - 5, 84, 1)], -18, 18, an, 1.0))
    o.append(girar(caja("vidrio", x + 21, x + 22.4, 50, 85, -16, 16, m["lente-verde"], 0.2), 7, "Z", (x + 22, 50, 0)))
    o.append(girar(caja("vidrio2", x - 9.4, x - 8.2, 50, 82, -16, 16, m["lente-verde"], 0.2), -18, "Z", (x - 9, 50, 0)))
    for i, y in enumerate((44.6, 44.6)):
        o.append(torno("boton", [(14, 3.6), (16.6, 3.6)], m["goma"], (x - 32 + i * 10, y, 0), "z", 32, 0.5))
    o.append(torno("pila", [(-4, 6.4), (6, 6.4)], pol, (x + 34, 43, 0), "x", 40, 0.8))
    return unir("reflex", o)


def _micro(m, y0):
    an = m["anodizado"]
    x = OPTICA_X
    o = [
        extruir(
            "m-base",
            [(x - 23, y0, 1.5), (x + 22, y0, 1.5), (x + 22, y0 + 8, 2), (x + 6, y0 + 9.4, 3), (x - 22, y0 + 7.4, 3)],
            -13.4,
            13.4,
            an,
            1.2,
            4,
        )
    ]
    for s in (1, -1):
        o.append(
            extruir(
                "m-lado",
                [
                    (x + 21, y0 + 6, 1),
                    (x + 20, y0 + 22, 5),
                    (x + 15, y0 + 27, 4),
                    (x + 8, y0 + 27, 3),
                    (x + 2, y0 + 8, 2),
                ],
                s * 11.8 - 1.6,
                s * 11.8 + 1.6,
                an,
                1.0,
            )
        )
    o.append(
        extruir(
            "m-techo",
            [(x + 18, y0 + 24.6, 1), (x + 15, y0 + 27.4, 2), (x + 8, y0 + 27.4, 2), (x + 7, y0 + 24.6, 1)],
            -13.2,
            13.2,
            an,
            1.0,
        )
    )
    o.append(
        girar(
            caja("m-vid", x + 13, x + 14.2, y0 + 7, y0 + 25.6, -10.6, 10.6, m["lente-ambar"], 0.2),
            6,
            "Z",
            (x + 13, y0 + 7, 0),
        )
    )
    o.append(torno("m-reg", [(13, 3.1), (14.4, 3.1)], m["pavon"], (x - 11, y0 + 4.4, 0), "z", 32, 0.3))
    o.append(caja("m-ran", x - 13, x - 9, y0 + 4.0, y0 + 4.8, 14.2, 14.7, m["negro"], 0.05))
    o.append(
        extruir(
            "m-boton",
            [(x - 4, y0 + 2.2, 1.6), (x + 4, y0 + 2.2, 1.6), (x + 4, y0 + 6.6, 1.6), (x - 4, y0 + 6.6, 1.6)],
            13,
            14.8,
            m["goma"],
            0.5,
        )
    )
    return o


def micro_reflex(m):
    """Mini réflex suelto (huella propia, sin montura)."""
    return unir("micro-reflex", _micro(m, 36))


def micro_con_montura(m):
    """El mini réflex sobre su adaptador a Picatinny, tal como quedaría montado."""
    x = OPTICA_X
    o = _garra(m, x - 22, x + 22, alto=5)
    o.append(
        extruir(
            "alza",
            [(x - 21, 35.6), (x + 21, 35.6), (x + 17, 44, 5), (x + 22, 50.6), (x - 22, 50.6), (x - 17, 44, 5)],
            -10,
            10,
            m["anodizado2"],
            1.2,
        )
    )
    o.append(caja("plato", x - 24, x + 23, 50, 55, -13.6, 13.6, m["anodizado2"], 0.9))
    return unir("micro-montado", o + _micro(m, 55))


def visor_cola(m):
    """Visor tubular fino con anillas de 11 mm (cola de milano)."""
    an = m["anodizado2"]
    x, cy = -84, 64
    c = torno(
        "tubo",
        [
            (x - 104, 14.6),
            (x - 102, 16),
            (x - 72, 16),
            (x - 64, 12.7),
            (x + 62, 12.7),
            (x + 76, 17.6),
            (x + 112, 17.6),
            (x + 114, 16.4),
        ],
        an,
        (0, cy, 0),
        "x",
        80,
        0.6,
    )
    cortar(c, torno("a", [(x + 108, 15.6), (x + 140, 15.6)], None, (0, cy, 0), bisel=0))
    o = [c, torno("l", [(x + 107, 15.4), (x + 108.4, 15.4)], m["lente-verde"], (0, cy, 0), "x", 64, 0.2)]
    o.append(torno("caja-t", [(x - 14, 14.4), (x + 14, 14.4)], an, (0, cy, 0), "x", 64, 1.2))
    o.append(torno("t1", [(12, 8), (18, 8), (19, 7), (25, 7), (26, 6)], an, (x, cy, 0), "y", 48, 0.5))
    o.append(torno("t2", [(12, 8), (18, 8), (19, 7), (25, 7), (26, 6)], an, (x, cy, 0), "z", 48, 0.5))
    for s in (-40, 40):
        o.append(torno("anilla", [(x + s - 6, 16), (x + s + 6, 16)], m["pavon"], (0, cy, 0), "x", 64, 0.8))
        o.append(
            extruir(
                "pie",
                [(x + s - 6, 38, 1), (x + s + 6, 38, 1), (x + s + 6, 52), (x + s - 6, 52)],
                -7.5,
                7.5,
                m["pavon"],
                1.0,
            )
        )
        o.append(torno("tor", [(7, 3), (12, 3)], m["acero"], (x + s, 41.5, 0), "z", 24, 0.4))
    return unir("visor-cola", o)


def aumento(m):
    an = m["anodizado"]
    x, cy = -130, 66.5
    o = _garra(m, x - 16, x + 16)
    o.append(
        extruir(
            "bisagra",
            [(x - 13, 36), (x + 13, 36), (x + 11, 48, 4), (x + 13, 54), (x - 13, 54), (x - 11, 48, 4)],
            -7,
            9,
            m["anodizado2"],
            1.3,
        )
    )
    o.append(torno("eje", [(-9, 4.6), (17, 4.6), (18, 3.8)], m["pavon"], (x, 40, 0), "z", 36, 0.5))
    o.append(torno("cuna", [(x - 12, 18), (x + 12, 18)], m["anodizado2"], (0, cy, 0), "x", 72, 1.0))
    c = torno(
        "tubo",
        [
            (x - 40, 16),
            (x - 38, 18.4),
            (x - 22, 18.4),
            (x - 20, 15.2),
            (x + 26, 15.2),
            (x + 29, 16.6),
            (x + 40, 16.6),
            (x + 41, 15.6),
        ],
        an,
        (0, cy, 0),
        "x",
        80,
        0.6,
    )
    cort = [torno("a", [(x + 37, 14.4), (x + 60, 14.4)], None, (0, cy, 0), bisel=0)]
    cort += [
        girar(caja("k", x - 37, x - 24, cy + 17.6, cy + 22, -1, 1, None, 0), i * 15, "X", (0, cy, 0)) for i in range(24)
    ]
    cortar(c, *cort)
    o += [c, torno("l", [(x + 36, 14.2), (x + 37.4, 14.2)], m["lente-verde"], (0, cy, 0), "x", 64, 0.2)]
    return unir("aumento", o)


def linterna(m):
    an = m["anodizado"]
    cx, cz = 168, 49.5
    o = []
    g = extruir(
        "abraza",
        [
            (-13.4, 24.6, 1.2),
            (-13.4, 36, 2),
            (13.4, 36, 2),
            (13.4, 24.6, 1.2),
            (10.2, 25.4),
            (10.2, 30.6),
            (-10.2, 30.6),
            (-10.2, 25.4),
        ],
        cx - 24,
        cx + 8,
        m["anodizado2"],
        0.8,
        plano="yz",
    )
    o.append(girar(g, 90, "X", (0, 0, 0)))
    c = torno(
        "cuerpo",
        [
            (cx - 60, 10),
            (cx - 58, 12.4),
            (cx - 40, 12.4),
            (cx - 38.6, 11.4),
            (cx - 36, 11.4),
            (cx - 34.6, 12.4),
            (cx + 22, 12.4),
            (cx + 30, 16.4),
            (cx + 54, 16.4),
            (cx + 56, 15),
        ],
        an,
        (0, 0, cz),
        "x",
        80,
        0.5,
    )
    cort = [torno("a", [(cx + 50, 13.6), (cx + 80, 13.6)], None, (0, 0, cz), bisel=0)]
    for i in range(4):
        x = cx + 33.5 + i * 4.4
        anillo = torno("r", [(x, 30), (x + 1.7, 30)], None, (0, 0, cz), bisel=0)
        cortar(anillo, torno("ri", [(x - 2, 14.8), (x + 4, 14.8)], None, (0, 0, cz), bisel=0))
        cort.append(anillo)
    cort += [
        girar(caja("k", cx - 30, cx + 14, 11.8, 16, cz - 1.0, cz + 1.0, None, 0), i * 24, "X", (0, 0, cz))
        for i in range(15)
    ]
    cortar(c, *cort)
    o += [c, torno("reflector", [(cx + 47, 13.4), (cx + 50.4, 13.4)], m["lente-ambar"], (0, 0, cz), "x", 64, 0.2)]
    o.append(torno("pulsador", [(cx - 66, 7), (cx - 65, 8.4), (cx - 59, 8.4)], m["goma"], (0, 0, cz), "x", 48, 0.8))
    aro = torno("aro", [(cx - 19, 14.6), (cx - 5, 14.6)], m["anodizado2"], (0, 0, cz), "x", 64, 0.8)
    o.append(aro)
    return unir("linterna", o)


def empunadura_vertical(m):
    t = m["tierra"]
    x = 112
    g = extruir(
        "ab",
        [
            (-13.6, 24.6, 1.2),
            (-13.6, 40, 3),
            (13.6, 40, 3),
            (13.6, 24.6, 1.2),
            (10.2, 25.4),
            (10.2, 30.6),
            (-10.2, 30.6),
            (-10.2, 25.4),
        ],
        x - 21,
        x + 21,
        t,
        1.2,
        plano="yz",
    )
    o = [girar(g, 180, "X", (0, 0, 0))]
    perfil = [
        (-38, 15.4),
        (-46, 14.2),
        (-52, 13.6),
        (-56, 14.8),
        (-62, 13.8),
        (-70, 14.4),
        (-78, 13.9),
        (-88, 14.6),
        (-98, 15.4),
        (-106, 16),
        (-110, 14.6),
    ]
    o.append(loft("puno", [[(x + a, y, b) for a, b in superelipse(r + 1, r, 2.6)] for y, r in perfil], t, 1.0, 3))
    for i in range(7):
        y = -60 - i * 5.6
        o.append(
            loft(
                "an",
                [
                    [(x + a, y + h, b) for a, b in superelipse(r + 1, r, 2.6)]
                    for h, r in ((-1.4, 14.2), (-0.7, 15.5), (0.7, 15.5), (1.4, 14.2))
                ],
                m["tierra-grip"],
                0.3,
                1,
            )
        )
    o.append(torno("tapa", [(-114, 13), (-112, 15), (-108, 15)], m["polimero"], (x, 0, 0), "y", 48, 0.8))
    return unir("empunadura-vertical", o)


def empunadura_mlok(m):
    """Empuñadura angular para ranura M-LOK: sin garra de raíl (por eso no encaja en un guardamanos Picatinny)."""
    p = m["polimero"]
    x = 112
    o = [
        extruir(
            "cuerpo",
            [
                (x - 58, -33, 2),
                (x + 52, -33, 3),
                (x + 56, -40, 4),
                (x + 30, -48, 12),
                (x + 2, -66, 16),
                (x - 14, -72, 6),
                (x - 26, -64, 8),
                (x - 40, -44, 12),
                (x - 58, -40, 4),
            ],
            -13,
            13,
            p,
            3.2,
            5,
        )
    ]
    o.append(
        extruir(
            "pan",
            [(x - 34, -43, 5), (x + 26, -43, 5), (x + 2, -58, 8), (x - 14, -64, 5)],
            12,
            14,
            m["polimero-grip"],
            0.8,
        )
    )
    for dx in (-36, 30):
        o.append(
            extruir(
                "t",
                [(x + dx - 12, -34), (x + dx + 12, -34), (x + dx + 12, -28.6, 2), (x + dx - 12, -28.6, 2)],
                -3.2,
                3.2,
                m["pavon"],
                0.6,
            )
        )
        o.append(torno("to", [(12, 3.4), (14, 3.4)], m["acero"], (x + dx, -38, 0), "z", 6, 0.3))
    return unir("empunadura-mlok", o)


# slug del catálogo de ejemplo → (ranura, función montada, función suelta o None si es la misma)
def _caja_carton(m, nombre, largo, ancho, alto):
    """Caja de cartón cerrada: lo que se ve de una pieza o una réplica que todavía no está ilustrada."""
    a, b, c = largo / 2, ancho / 2, alto
    cuerpo = extruir(nombre, [(-a, -b, 1.6), (a, -b, 1.6), (a, b, 1.6), (-a, b, 1.6)], 0, c, m["carton"], 0.9)
    # Junta de las solapas y su canto: dos líneas finas hundidas.
    cortar(cuerpo, caja("junta", -a - 1, a + 1, -0.45, 0.45, c - 1.1, c + 2, None, 0))
    o = [cuerpo]
    o.append(caja("cinta", -a - 0.25, a + 0.25, -b * 0.2, b * 0.2, c - b * 0.7, c + 0.22, m["cinta"], 0.15))
    e = min(largo * 0.34, 96)
    o.append(
        caja("etiqueta", a - e - 6, a - 6, -b + 5, -b + 5 + min(ancho * 0.24, 34), c - 1, c + 0.3, m["etiqueta"], 0.1)
    )
    return unir(nombre, o)


def caja_pieza(m):
    return _caja_carton(m, "caja-pieza", 92, 66, 34)


def caja_replica(m):
    """La caja larga de una réplica: con dos flejes, como llega de una tienda. Sin marca ni texto."""
    largo, ancho, alto = 780, 212, 58
    o = [_caja_carton(m, "caja-replica", largo, ancho, alto)]
    for x in (-largo * 0.3, largo * 0.3):
        a, b = ancho / 2, 6.5
        o.append(caja("fleje", x - b, x + b, -a - 0.7, a + 0.7, 2, alto + 0.9, m["polimero"], 0.3))
        # Grapa metálica del fleje, a un lado.
        o.append(
            caja("grapa", x - b - 1.2, x + b + 1.2, a * 0.42, a * 0.42 + 26, alto - 2, alto + 1.9, m["acero"], 0.4)
        )
    return unir("caja-replica", o)


PIEZAS = {
    "caja-pieza": ("", None, caja_pieza),
    "caja-replica": ("", None, caja_replica),
    "punto-rojo-tubular": ("optic", punto_rojo, None),
    "reflex-abierto": ("optic", reflex, None),
    "mini-reflex": ("optic", micro_con_montura, micro_reflex),
    "visor-anillas-11": ("optic", None, visor_cola),
    "aumento-abatible": ("magnifier", aumento, None),
    "linterna-tactica": ("light", linterna, None),
    "empunadura-vertical": ("foregrip", empunadura_vertical, None),
    "empunadura-angular-mlok": ("foregrip", None, empunadura_mlok),
    "apagallamas": ("muzzle", apagallamas, None),
    "silenciador-ccw": ("muzzle", silenciador, None),
    "silenciador-cw": ("muzzle", silenciador_cw, None),
    "cargador-polimero": ("magazine", cargador_polimero, None),
    "cargador-corto": ("magazine", cargador_corto, None),
    "culata-telescopica": ("stock", culata_telescopica, None),
    "culata-fija": ("stock", culata_fija, None),
}
