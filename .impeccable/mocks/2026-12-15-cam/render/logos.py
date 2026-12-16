"""Dibuja las tres propuestas de logo de Cam y Replay con los trazos de Archivo 900 itálica (la letra del logo).

python .impeccable/mocks/2026-12-15-cam/render/logos.py  ->  logo/*.svg
"""
import math
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.boundsPen import BoundsPen

OUT = Path(__file__).parent.parent / "logo"
FONT = TTFont("src/lib/story-image/fonts/archivo-latin-900-italic.woff")
GS, CMAP, UPM = FONT.getGlyphSet(), FONT.getBestCmap(), FONT["head"].unitsPerEm
TRACK = -0.03 * UPM
KERN = {'LA': 34, 'AM': 10, 'AY': -30}
CAP = FONT["OS/2"].sCapHeight or 686
WHITE, GREEN = "var(--w,#f8fafc)", "var(--g,#34d399)"


def glyph(ch, x, s=1.0, y=0.0):
    """Trazo de una letra con la base en y (SVG, hacia abajo)."""
    p = SVGPathPen(GS, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    GS[CMAP[ord(ch)]].draw(TransformPen(p, (s, 0, 0, -s, x, y)))
    return p.getCommands()


def adv(ch):
    return GS[CMAP[ord(ch)]].width + TRACK


def word(txt, x, s=1.0, y=0.0):
    d = []
    for i, ch in enumerate(txt):
        d.append(glyph(ch, x, s, y))
        x += (adv(ch) + KERN.get(txt[i : i + 2], 0)) * s
    return "".join(d), x


def o_outer(n=240):
    """Contorno de afuera de la O, como puntos ordenados por ángulo alrededor del centro."""
    rec = RecordingPen()
    GS["O"].draw(rec)
    contours, cur = [], []
    for op, a in rec.value:
        if op == "moveTo":
            cur = [a[0]]
        elif op == "lineTo":
            cur.append(a[0])
        elif op == "curveTo":
            p0, (p1, p2, p3) = cur[-1], a
            for i in range(1, 25):
                t = i / 24
                cur.append(tuple((1 - t) ** 3 * p0[k] + 3 * (1 - t) ** 2 * t * p1[k] + 3 * (1 - t) * t * t * p2[k] + t**3 * p3[k] for k in (0, 1)))
        elif op == "qCurveTo":
            pts = list(a)
            p0 = cur[-1]
            while len(pts) > 1:
                c = pts.pop(0)
                e = pts[0] if len(pts) == 1 else ((c[0] + pts[0][0]) / 2, (c[1] + pts[0][1]) / 2)
                for i in range(1, 17):
                    t = i / 16
                    cur.append(tuple((1 - t) ** 2 * p0[k] + 2 * (1 - t) * t * c[k] + t * t * e[k] for k in (0, 1)))
                p0 = e
                if len(pts) == 1:
                    break
        elif op in ("closePath", "endPath"):
            contours.append(cur)
    c = max(contours, key=lambda q: (max(x for x, _ in q) - min(x for x, _ in q)))
    cx = (max(x for x, _ in c) + min(x for x, _ in c)) / 2
    cy = (max(y for _, y in c) + min(y for _, y in c)) / 2
    pts = sorted(((math.atan2(y - cy, x - cx) % (2 * math.pi), math.hypot(x - cx, y - cy)) for x, y in c))

    def radius(th):
        th %= 2 * math.pi
        for (a, r), (b, q) in zip(pts, pts[1:] + [(pts[0][0] + 2 * math.pi, pts[0][1])]):
            if a <= th <= b:
                return r + (q - r) * ((th - a) / ((b - a) or 1))
        (a, r), (b, q) = pts[-1], (pts[0][0] + 2 * math.pi, pts[0][1])
        return r + (q - r) * ((th + 2 * math.pi - a) / ((b - a) or 1))

    return cx, cy, radius


CX, CY, RAD = o_outer()


def poly(pts):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z"


def ring_pt(deg, k, ox, oy, s):
    th = math.radians(deg)
    r = RAD(th) * k
    return ox + (CX + r * math.cos(th)) * s, oy - (CY + r * math.sin(th)) * s


def loop(k, ox, oy, s, rev=False):
    pts = [ring_pt(d, k, ox, oy, s) for d in (range(359, -1, -2) if rev else range(0, 360, 2))]
    return poly(pts)


def lens(ox, oy, s):
    """La O como lente: aro y vidrio."""
    return loop(1, ox, oy, s) + loop(0.64, ox, oy, s, True) + loop(0.4, ox, oy, s)


def replay(ox, oy, s):
    """La O con un play adentro: se sigue leyendo GOL. La flecha de repetición se probó y en chico parecía una C al revés."""
    cx, cy = ox + CX * s, oy - CY * s
    k = math.tan(math.radians(10))
    pts = [(-96, -150), (170, 0), (-96, 150)]
    tri = [(cx + (x - y * k) * s, cy + y * s) for x, y in pts]
    return loop(1, ox, oy, s) + loop(0.64, ox, oy, s, True) + poly(tri)


def svg(name, vb, body, label):
    (OUT / f"{name}.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f"{v:.0f}" for v in vb)}" role="img" aria-label="{label}">{body}</svg>\n', encoding="utf8", newline="\n")


def P(d, c):
    return f'<path fill="{c}" d="{d}"/>'


def live_o(kind, ox, s, y=0.0, c=GREEN):
    return P(lens(ox, y, s) if kind == "cam" else replay(ox, y, s), c)


OUT.mkdir(exist_ok=True)
SPACE = 0.2 * UPM
PAD = 30
for kind, w in (("cam", "CAM"), ("replay", "REPLAY")):
    label = "TurnoGol " + w.capitalize()
    # 1. La O viva
    t, x = word("TURNO", 0)
    g, x = word("G", x)
    ox = x
    x = ox + adv("O")
    l, x = word("L", x)
    second, end = word(w, x + SPACE)
    body = P(t, WHITE) + P(g, GREEN) + live_o(kind, ox, 1) + P(l, GREEN) + P(second, WHITE)
    svg(f"1-{kind}", (-PAD, -CAP - 60, end + PAD * 2 + 60, CAP + 120), body, label)
    b = BoundsPen(GS); GS["O"].draw(b); x0, y0, x1, y1 = b.bounds
    svg(f"1-{kind}-icono", (x0 - 40, -y1 - 40, x1 - x0 + 80, y1 - y0 + 80), live_o(kind, 0, 1), label)
    # 2. Símbolo: un play cortado en tres con la diagonal de la letra
    h, k = CAP * 1.12, math.tan(math.radians(14))
    top, bot, W = -CAP * 1.06, CAP * 0.06, CAP * 1.16
    mid, gap = (top + bot) / 2, 62

    def edge(u):  # x sobre el eje de la base, inclinado
        return lambda y: u + (bot - y) * k

    def band(u0, u1):
        # recorta el triángulo (base en u=0, punta en u=W) entre dos diagonales paralelas
        def ys(u):
            half = h / 2 * max(0.0, 1 - u / W)
            return mid - half, mid + half
        t0, b0 = ys(u0); t1, b1 = ys(u1)
        return poly([(edge(u0)(t0), t0), (edge(u1)(t1), t1), (edge(u1)(b1), b1), (edge(u0)(b0), b0)])

    cuts = [(0, W * 0.25), (W * 0.25 + gap, W * 0.52), (W * 0.52 + gap, W)]
    sym = "".join(band(*c) for c in cuts)
    sx = W + CAP * 0.36
    t, x = word("TURNO", sx); g, x = word("GOL", x); second, end = word(w, x + SPACE)
    svg(f"2-{kind}", (-PAD, -CAP - 60, end + PAD * 2 + 60, CAP + 120), P(sym, GREEN) + P(t, WHITE) + P(g, GREEN) + P(second, WHITE), label)
    svg(f"2-{kind}-icono", (-90, top - 60, W + 250, h + 120), P(sym, GREEN), label)
    # 3. La palabra grande, con TurnoGol arriba
    s = 0.44
    yt = -CAP - 120
    t, x = word("TURNO", 44, s, yt); g, x = word("GOL", x, s, yt); second, end = word(w, 0)
    svg(f"3-{kind}", (-PAD, yt - CAP * s - 40, max(end, x) + PAD * 2 + 60, CAP * (1 + s) + 200), P(t, WHITE) + P(g, GREEN) + P(second, WHITE), label)
    ini, e = word(w[0], 0)
    svg(f"3-{kind}-icono", (-60, -CAP - 70, e + 130, CAP + 140), P(ini, GREEN), label)
# Elegido por Lazar el 2026-12-15: la palabra grande de la 3 con la O viva de la 1. Ícono: la O.
for kind, w in (("cam", "CAM"), ("replay", "REPLAY")):
    s, yt = 0.46, -CAP - 124
    t, x = word("TURNO", 46, s, yt)
    g, x = word("G", x, s, yt)
    ox = x
    x += adv("O") * s
    l, x = word("L", x, s, yt)
    second, end = word(w, 0)
    body = P(t, WHITE) + P(g, GREEN) + live_o(kind, ox, s, yt) + P(l, GREEN) + P(second, WHITE)
    svg(f"final-{kind}", (-6, yt - CAP * s - 12, max(end + 46, x + 24) + 6, CAP * (1 + s) + 148), body, "TurnoGol " + w.capitalize())
print("CAP", CAP, "UPM", UPM, "O", CX, CY)
