"""Shared 2D animation toolkit for Candii ads: drawing, characters, text, audio, render."""
import math, os, subprocess, random
import numpy as np
import cairocffi as cairo

W, H, FPS = 1080, 1920, 30
SR = 44100
ROOT = "/home/claude/ads"
PRODUCTS = {"anti": f"{ROOT}/products/anti.png", "chill": f"{ROOT}/products/chill.png", "glow": f"{ROOT}/products/glow.png"}
PRODUCT_NAMES = {"anti": "Candii Anti-Odor", "chill": "Candii Chill", "glow": "Candii Glow"}
PRODUCT_COL = {"anti": "#2E8B57", "chill": "#2F6FD6", "glow": "#D7263D"}

# ---------------------------------------------------------------- maths
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def lerp(a, b, t): return a + (b - a) * t
def seg(t, t0, t1): return clamp((t - t0) / max(1e-6, (t1 - t0)))
def ease_out(t): return 1 - (1 - t) ** 3
def ease_in(t): return t ** 3
def ease_io(t): return 3 * t * t - 2 * t * t * t
def back_out(t, s=1.7):
    t -= 1; return t * t * ((s + 1) * t + s) + 1
def elastic(t):
    if t <= 0: return 0
    if t >= 1: return 1
    return 2 ** (-10 * t) * math.sin((t * 10 - 0.75) * (2 * math.pi) / 3) + 1
def damped(t, f=3.0, d=3.0): return math.exp(-d * t) * math.sin(2 * math.pi * f * t)

def hexc(h, a=1.0):
    h = h.lstrip("#")
    if len(h) == 3: h = "".join(c * 2 for c in h)
    return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255, a)
def mix(c1, c2, t):
    a, b = hexc(c1) if isinstance(c1, str) else c1, hexc(c2) if isinstance(c2, str) else c2
    return tuple(lerp(a[i], b[i], t) for i in range(4))
def col(c, a=None):
    c = hexc(c) if isinstance(c, str) else c
    return c if a is None else (c[0], c[1], c[2], a)

# ---------------------------------------------------------------- drawing helpers
def new_surface():
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); return s, cairo.Context(s)

def setc(ctx, c, a=None): ctx.set_source_rgba(*col(c, a))

def rrect(ctx, x, y, w, h, r):
    r = min(r, w / 2, h / 2)
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0); ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi); ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()

def ellipse(ctx, x, y, rx, ry):
    ctx.save(); ctx.translate(x, y); ctx.scale(max(rx, 0.01), max(ry, 0.01)); ctx.arc(0, 0, 1, 0, 2 * math.pi); ctx.restore()

def lin_grad(x0, y0, x1, y1, stops):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    for o, c in stops: g.add_color_stop_rgba(o, *col(c))
    return g
def rad_grad(x, y, r0, r1, stops):
    g = cairo.RadialGradient(x, y, r0, x, y, r1)
    for o, c in stops: g.add_color_stop_rgba(o, *col(c))
    return g

def fill_bg(ctx, c1, c2=None):
    ctx.set_source(lin_grad(0, 0, 0, H, [(0, c1), (1, c2 or c1)])); ctx.paint()

def font(ctx, family="Poppins", size=60, bold=True, italic=False):
    ctx.select_font_face(family, cairo.FONT_SLANT_ITALIC if italic else cairo.FONT_SLANT_NORMAL,
                         cairo.FONT_WEIGHT_BOLD if bold else cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(size)

def text_w(ctx, s): return ctx.text_extents(s)[4]

def wrap(ctx, s, maxw):
    lines, cur = [], ""
    for wd in s.split(" "):
        trial = (cur + " " + wd).strip()
        if text_w(ctx, trial) <= maxw or not cur: cur = trial
        else: lines.append(cur); cur = wd
    if cur: lines.append(cur)
    return lines

def text(ctx, s, x, y, size=60, color="#FFFFFF", family="Poppins", bold=True, align="center",
         maxw=None, lh=1.18, outline=None, ow=8, shadow=None, alpha=1.0, italic=False, chars=None):
    """Draw (multi-line) text with baseline of first line at y. Returns bottom y."""
    font(ctx, family, size, bold, italic)
    lines = wrap(ctx, s, maxw) if maxw else s.split("\n")
    if chars is not None:  # typewriter reveal
        out, n = [], chars
        for ln in lines:
            out.append(ln[:max(0, n)]); n -= len(ln)
        lines = out
    for i, ln in enumerate(lines):
        full_w = text_w(ctx, ln)
        xx = x - full_w / 2 if align == "center" else (x - full_w if align == "right" else x)
        yy = y + i * size * lh
        if shadow:
            ctx.move_to(xx + 4, yy + 6); ctx.text_path(ln); setc(ctx, shadow, 0.35 * alpha); ctx.fill()
        if outline:
            ctx.move_to(xx, yy); ctx.text_path(ln); setc(ctx, outline, alpha)
            ctx.set_line_width(ow); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
        ctx.move_to(xx, yy); ctx.text_path(ln); setc(ctx, color, alpha); ctx.fill()
    return y + len(lines) * size * lh

def subtitle(ctx, s, alpha=1.0, y=1560):
    """Burned-in subtitle: white bold on a dark rounded pill, bottom third."""
    if not s or alpha <= 0: return
    font(ctx, "Poppins", 50, True)
    lines = wrap(ctx, s, 900)
    lh = 64; h = len(lines) * lh + 34
    w = max(text_w(ctx, l) for l in lines) + 70
    rrect(ctx, W / 2 - w / 2, y - 52, w, h, 30); setc(ctx, "#000000", 0.62 * alpha); ctx.fill()
    for i, l in enumerate(lines):
        ctx.move_to(W / 2 - text_w(ctx, l) / 2, y + i * lh); ctx.text_path(l); setc(ctx, "#FFFFFF", alpha); ctx.fill()

def star(ctx, x, y, r, n=4, inner=0.35, rot=0):
    ctx.new_path()
    for i in range(n * 2):
        a = rot + i * math.pi / n; rr = r if i % 2 == 0 else r * inner
        ctx.line_to(x + rr * math.cos(a), y + rr * math.sin(a))
    ctx.close_path()

def sparkle(ctx, x, y, r, a=1.0, color="#FFFFFF", rot=0):
    if r <= 0 or a <= 0: return
    star(ctx, x, y, r, 4, 0.22, rot); setc(ctx, color, a); ctx.fill()

def sweat(ctx, x, y, s=1.0, a=1.0):
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
    ctx.move_to(0, -26); ctx.curve_to(14, -4, 16, 10, 0, 16); ctx.curve_to(-16, 10, -14, -4, 0, -26)
    setc(ctx, "#7EC8F2", a); ctx.fill_preserve(); setc(ctx, "#2B6E9E", a); ctx.set_line_width(3); ctx.stroke()
    ellipse(ctx, -4, 4, 3, 5); setc(ctx, "#FFFFFF", a * 0.8); ctx.fill(); ctx.restore()

def leaf(ctx, x, y, s, rot, c1="#3DAA5C", c2="#1F6E3A", a=1.0):
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s)
    ctx.move_to(0, -40); ctx.curve_to(30, -20, 30, 20, 0, 40); ctx.curve_to(-30, 20, -30, -20, 0, -40)
    setc(ctx, c1, a); ctx.fill_preserve(); setc(ctx, c2, a); ctx.set_line_width(3); ctx.stroke()
    ctx.move_to(0, -36); ctx.line_to(0, 36); ctx.stroke(); ctx.restore()

# ---------------------------------------------------------------- product photo
_prod_cache = {}
def product_surface(key):
    p = PRODUCTS[key]
    if not os.path.exists(p): return None
    if key not in _prod_cache: _prod_cache[key] = cairo.ImageSurface.create_from_png(p)
    return _prod_cache[key]

def draw_product(ctx, key, cx, cy, h, a=1.0, rot=0.0, shadow=True, glow=None, sweep=None, sx=1.0):
    """Paint the user's ORIGINAL product photo (unaltered) centred at cx,cy with height h.
    If no photo uploaded yet, paint a clearly marked placeholder slot."""
    surf = product_surface(key)
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot)
    if glow:
        ctx.set_source(rad_grad(0, 0, 0, h * 0.9, [(0, col(glow, 0.55 * a)), (1, col(glow, 0))]))
        ctx.arc(0, 0, h * 0.9, 0, 2 * math.pi); ctx.fill()
    if shadow:
        ellipse(ctx, 0, h * 0.5, h * 0.28, h * 0.05); setc(ctx, "#000000", 0.25 * a); ctx.fill()
    if surf is not None:
        sw, sh = surf.get_width(), surf.get_height(); sc = h / sh
        ctx.scale(sc * sx, sc); ctx.set_source_surface(surf, -sw / 2, -sh / 2)
        ctx.get_source().set_filter(cairo.FILTER_BEST)
        ctx.paint_with_alpha(a)
        if sweep is not None:
            x0 = -sw / 2 + (sw * 1.6) * sweep - sw * 0.3
            g = cairo.LinearGradient(x0 - 60, -sh / 2, x0 + 60, sh / 2)
            g.add_color_stop_rgba(0, 1, 1, 1, 0); g.add_color_stop_rgba(0.5, 1, 1, 1, 0.55 * a); g.add_color_stop_rgba(1, 1, 1, 1, 0)
            ctx.set_source(g); ctx.mask_surface(surf, -sw / 2, -sh / 2)
    else:
        w = h * 0.5
        rrect(ctx, -w / 2, -h / 2, w, h, w * 0.18); setc(ctx, "#FFFFFF", 0.92 * a); ctx.fill_preserve()
        ctx.set_dash([18, 12]); ctx.set_line_width(6); setc(ctx, PRODUCT_COL[key], a); ctx.stroke(); ctx.set_dash([])
        font(ctx, "Poppins", max(14, h * 0.07), True)
        for i, ln in enumerate(["YOUR", PRODUCT_NAMES[key].replace("Candii ", "").upper(), "PHOTO", "HERE"]):
            ctx.move_to(-text_w(ctx, ln) / 2, -h * 0.12 + i * h * 0.085); ctx.text_path(ln); setc(ctx, PRODUCT_COL[key], a); ctx.fill()
    ctx.restore()

# ---------------------------------------------------------------- character
DEFAULT_STATE = dict(lean=0, tilt=0, arms=(4, 0, 4, 0), eyes=(0, 0), blink=0, brows="neutral",
                     mouth="smile", talk=0, blush=0, squash=1.0)

def _stroke_fill(ctx, fill, style, lw=5, outline=None):
    if style == "line":
        c = col(fill); lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
        setc(ctx, mix(fill, "#FFFFFF", 0.7) if lum > 0.5 else c); ctx.fill_preserve()
        setc(ctx, "#1A1A1A"); ctx.set_line_width(lw + 2); ctx.stroke()
    else:
        setc(ctx, fill); ctx.fill_preserve()
        setc(ctx, outline or mix(fill, "#000000", 0.45)); ctx.set_line_width(lw); ctx.stroke()

def _limb(ctx, x0, y0, x1, y1, w, c, style):
    oc = "#1A1A1A" if style == "line" else mix(c, "#000000", 0.45)
    cc = col(c); lum = 0.3 * cc[0] + 0.59 * cc[1] + 0.11 * cc[2]
    fc = (mix(c, "#FFFFFF", 0.7) if lum > 0.5 else cc) if style == "line" else cc
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.move_to(x0, y0); ctx.line_to(x1, y1); setc(ctx, oc); ctx.set_line_width(w + 10); ctx.stroke()
    ctx.move_to(x0, y0); ctx.line_to(x1, y1); setc(ctx, fc); ctx.set_line_width(w); ctx.stroke()

def draw_person(ctx, P, x, y, scale=1.0, S=None, style="flat", flip=False):
    """Draw a flat cartoon person standing with feet at (x,y). Full height ~ 1000*scale px.
    Returns dict of key points in device coords: hands, head."""
    st = dict(DEFAULT_STATE); st.update(S or {})
    pts = {}
    ctx.save(); ctx.translate(x, y); ctx.scale(scale * (-1 if flip else 1), scale * st["squash"])
    ctx.rotate(math.radians(st["lean"]))
    skin, top, bottom = P["skin"], P["top"], P.get("bottom", "#333344")
    ex = P.get("extras", set())
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ts = P.get("top_style", "shirt")
    # ---- back items
    if "backpack" in ex:
        rrect(ctx, -110, -660, 220, 240, 40); _stroke_fill(ctx, "#22252B", style)
    # back hair
    hs, hc = P.get("hair_style", "short"), P.get("hair", "#141414")
    hx, hy, hr = 0, -830, 105
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(math.radians(st["tilt"])); ctx.translate(-hx, -hy)
    if hs in ("long", "plait"):
        ctx.move_to(-115, -860); ctx.curve_to(-150, -700, -130, -620, -95, -600)
        ctx.line_to(95, -600); ctx.curve_to(130, -620, 150, -700, 115, -860); ctx.close_path(); _stroke_fill(ctx, hc, style)
    if hs == "bob":
        ctx.move_to(-122, -860); ctx.curve_to(-140, -760, -130, -720, -110, -712)
        ctx.line_to(110, -712); ctx.curve_to(130, -720, 140, -760, 122, -860); ctx.close_path(); _stroke_fill(ctx, hc, style)
    if hs == "ponytail":
        ctx.move_to(70, -880); ctx.curve_to(170, -860, 160, -720, 130, -660); ctx.curve_to(120, -720, 110, -800, 60, -840)
        ctx.close_path(); _stroke_fill(ctx, hc, style)
    if hs in ("bun", "messybun"):
        ellipse(ctx, 0 if hs == "bun" else 40, -948 if hs == "bun" else -940, 62, 52); _stroke_fill(ctx, hc, style)
        if "jasmine" in ex:
            for i in range(9):
                a = math.pi * (0.1 + 0.9 * i / 8)
                ellipse(ctx, 62 * math.cos(a) * 1.05, -948 + 52 * math.sin(a) * 0.9 + 10, 11, 11); _stroke_fill(ctx, "#FFFFFF", style, 2, "#B5B5B5")
        if "pen" in ex:
            ctx.move_to(-10, -1000); ctx.line_to(110, -900); setc(ctx, "#1E4FBF"); ctx.set_line_width(12); ctx.stroke()
    ctx.restore()
    # ---- legs
    long_skirt = ts in ("saree",)
    if not long_skirt:
        for sx in (-1, 1):
            rrect(ctx, sx * 62 - 33, -440, 66, 420, 30); _stroke_fill(ctx, bottom, style)
            ellipse(ctx, sx * 66, -12, 52, 24); _stroke_fill(ctx, P.get("shoe", "#1C1C1C"), style)
    # ---- torso
    if ts == "saree":
        ctx.move_to(-115, -430); ctx.curve_to(-150, -250, -175, -100, -185, -5); ctx.line_to(185, -5)
        ctx.curve_to(175, -100, 150, -250, 115, -430); ctx.close_path(); _stroke_fill(ctx, top, style)
        bc = P.get("border", "#E8B923")
        ctx.move_to(-185, -30); ctx.line_to(185, -30); setc(ctx, bc); ctx.set_line_width(26); ctx.stroke()
        for sx in (-1, 1):
            ellipse(ctx, sx * 60, -8, 44, 18); _stroke_fill(ctx, skin, style)
    blouse = P.get("blouse", top)
    rrect(ctx, -125, -690, 250, 290 if ts != "kurta" and ts != "kurti" else 420, 70)
    _stroke_fill(ctx, blouse if ts == "saree" else top, style)
    if ts in ("kurta", "kurti", "nightsuit") and P.get("pattern"):
        rows = 4 if ts in ("kurta", "kurti") else 3
        for i in range(3):
            for j in range(rows):
                ellipse(ctx, -70 + i * 70, -620 + j * 85, 9, 9); setc(ctx, P["pattern"], 0.8); ctx.fill()
    if ts == "shirt":
        ctx.move_to(0, -680); ctx.line_to(0, -410); setc(ctx, mix(top, "#000000", 0.3)); ctx.set_line_width(4); ctx.stroke()
        for i in range(4): ellipse(ctx, 0, -640 + i * 60, 6, 6); ctx.fill()
        ctx.move_to(-40, -690); ctx.line_to(0, -650); ctx.line_to(40, -690); setc(ctx, mix(top, "#FFFFFF", 0.3)); ctx.set_line_width(14); ctx.stroke()
    if ts == "hoodie":
        ctx.move_to(-70, -690); ctx.curve_to(-60, -640, 60, -640, 70, -690); setc(ctx, mix(top, "#000000", 0.25)); ctx.set_line_width(16); ctx.stroke()
        rrect(ctx, -80, -520, 160, 80, 20); setc(ctx, mix(top, "#000000", 0.15)); ctx.fill()
    if ts == "saree":  # pallu diagonal
        ctx.move_to(-125, -690); ctx.line_to(-40, -690); ctx.line_to(125, -420); ctx.line_to(30, -410); ctx.close_path()
        _stroke_fill(ctx, top, style)
        ctx.move_to(-40, -690); ctx.line_to(125, -420); setc(ctx, P.get("border", "#E8B923")); ctx.set_line_width(18); ctx.stroke()
    if "lanyard" in ex:
        ctx.move_to(-45, -690); ctx.line_to(0, -560); ctx.line_to(45, -690); setc(ctx, "#C8102E"); ctx.set_line_width(7); ctx.stroke()
        rrect(ctx, -30, -565, 60, 80, 8); _stroke_fill(ctx, "#FFFFFF", style, 3)
        rrect(ctx, -18, -550, 36, 22, 4); setc(ctx, "#5B8DEF"); ctx.fill()
    if "backpack" in ex:
        for sx in (-1, 1):
            ctx.move_to(sx * 85, -690); ctx.curve_to(sx * 95, -600, sx * 100, -520, sx * 90, -450)
            setc(ctx, "#22252B"); ctx.set_line_width(20); ctx.stroke()
    if "tote" in ex:
        rrect(ctx, 95, -470, 120, 140, 14); _stroke_fill(ctx, "#C69C6D", style)
        ctx.move_to(120, -470); ctx.line_to(105, -690); ctx.move_to(190, -470); ctx.line_to(125, -690)
        setc(ctx, "#8B6B45"); ctx.set_line_width(8); ctx.stroke()
    # ---- neck
    rrect(ctx, -26, -740, 52, 60, 14); _stroke_fill(ctx, skin, style, 3)
    # ---- arms
    sleeve_long = ts in ("hoodie", "shirt_long", "nightsuit")
    la, le, ra, re_ = st["arms"]
    for side, (a, e) in ((-1, (la, le)), (1, (ra, re_))):
        sx, sy = side * 118, -660
        a1 = math.radians(a); a2 = math.radians(a + e)
        ex1, ey1 = sx + side * 150 * math.sin(a1), sy + 150 * math.cos(a1)
        hx2, hy2 = ex1 + side * 140 * math.sin(a2), ey1 + 140 * math.cos(a2)
        armc = blouse if ts == "saree" else top
        _limb(ctx, sx, sy, ex1, ey1, 50, armc, style)
        _limb(ctx, ex1, ey1, hx2, hy2, 42, armc if sleeve_long else skin, style)
        ellipse(ctx, hx2, hy2, 28, 28); _stroke_fill(ctx, skin, style, 4)
        if "watch" in ex and side == -1:
            wx, wy = lerp(ex1, hx2, 0.8), lerp(ey1, hy2, 0.8)
            ctx.arc(wx, wy, 14, 0, 2 * math.pi); setc(ctx, "#C0C0C0"); ctx.fill()
        if "bangles" in ex:
            wx, wy = lerp(ex1, hx2, 0.82), lerp(ey1, hy2, 0.82)
            ctx.arc(wx, wy, 22, 0, 2 * math.pi); setc(ctx, "#E8B923"); ctx.set_line_width(6); ctx.stroke()
        pts["hand_L" if side == -1 else "hand_R"] = ctx.user_to_device(hx2, hy2)
    # ---- head
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(math.radians(st["tilt"])); ctx.translate(-hx, -hy)
    for sx in (-1, 1):
        ellipse(ctx, sx * 102, -825, 18, 26); _stroke_fill(ctx, skin, style, 4)
        if "earrings" in ex or "jewellery" in ex:
            ctx.arc(sx * 104, -790, 9 if "jewellery" in ex else 6, 0, 2 * math.pi); setc(ctx, "#E8B923"); ctx.fill()
    ellipse(ctx, 0, -830, 100, 110); _stroke_fill(ctx, skin, style)
    if "stubble" in ex:
        ctx.move_to(-85, -810); ctx.curve_to(-70, -720, 70, -720, 85, -810); ctx.curve_to(50, -760, -50, -760, -85, -810)
        setc(ctx, "#2A2A2A", 0.22); ctx.fill()
    # front hair
    ctx.move_to(-104, -820)
    if hs == "short":
        ctx.curve_to(-120, -930, -40, -975, 20, -955); ctx.curve_to(70, -975, 125, -930, 104, -820)
        ctx.curve_to(90, -880, 40, -905, 0, -895); ctx.curve_to(-50, -910, -90, -880, -104, -820)
    else:
        ctx.curve_to(-115, -940, 115, -960, 104, -820); ctx.curve_to(90, -890, 30, -905, 5, -900)
        ctx.curve_to(-20, -890, -90, -880, -104, -820)
    ctx.close_path(); _stroke_fill(ctx, hc, style)
    if hs == "plait":
        for i in range(5):
            ellipse(ctx, 120, -700 + i * 50, 24, 30); _stroke_fill(ctx, hc, style, 3)
    if "jasmine" in ex and hs not in ("bun", "messybun"):
        for i in range(7):
            ellipse(ctx, -95 + i * 6, -900 + i * 18, 10, 10); _stroke_fill(ctx, "#FFFFFF", style, 2, "#B5B5B5")
    # face
    ey = -838; edx, edy = st["eyes"]; bl = clamp(st["blink"])
    for sx in (-1, 1):
        ellipse(ctx, sx * 38, ey, 19, 23 * (1 - bl) + 1.5); setc(ctx, "#FFFFFF"); ctx.fill_preserve()
        setc(ctx, "#1A1A1A"); ctx.set_line_width(3); ctx.stroke()
        if bl < 0.8:
            ellipse(ctx, sx * 38 + edx * 7, ey + edy * 6 + 3, 11, 12 * (1 - bl)); setc(ctx, "#2A1A12"); ctx.fill()
            ellipse(ctx, sx * 38 + edx * 7 + 4, ey + edy * 6 - 2, 3.5, 3.5); setc(ctx, "#FFFFFF"); ctx.fill()
    # brows
    bmode = st["brows"]
    ang = {"neutral": 0, "up": -8, "worried": 18, "angry": -18, "sly": 0, "sad": 14}[bmode]
    by = ey - (52 if bmode in ("up",) else 42)
    for sx in (-1, 1):
        ctx.save(); ctx.translate(sx * 38, by); ctx.rotate(math.radians(-ang * sx))
        if bmode == "sly" and sx == 1: ctx.translate(0, -10)
        ctx.move_to(-20, 0); ctx.line_to(20, 0); setc(ctx, hc if style == "flat" else "#1A1A1A")
        ctx.set_line_width(8); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke(); ctx.restore()
    if "glasses" in ex:
        for sx in (-1, 1):
            ctx.arc(sx * 38, ey, 32, 0, 2 * math.pi); setc(ctx, "#B8860B"); ctx.set_line_width(5); ctx.stroke()
        ctx.move_to(-6, ey); ctx.line_to(6, ey); ctx.stroke()
    if "bindi" in ex:
        ctx.arc(0, -890, 7, 0, 2 * math.pi); setc(ctx, P.get("bindi_col", "#1A1A1A")); ctx.fill()
    # nose
    ctx.move_to(-6, -812); ctx.curve_to(-10, -795, 6, -790, 10, -798); setc(ctx, mix(skin, "#000000", 0.4)); ctx.set_line_width(4); ctx.stroke()
    if "nosestud" in ex:
        ctx.arc(14, -800, 5, 0, 2 * math.pi); setc(ctx, "#F2C94C"); ctx.fill()
    if st["blush"] > 0:
        for sx in (-1, 1):
            ellipse(ctx, sx * 62, -795, 22, 12); setc(ctx, "#FF6F7D", 0.45 * st["blush"]); ctx.fill()
    # mouth
    my = -768; m = st["mouth"]; tk = clamp(st["talk"])
    setc(ctx, "#5A1A1A"); ctx.set_line_width(6); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    if tk > 0.05 or m in ("open", "laugh", "o"):
        op = max(tk, {"open": 0.6, "laugh": 0.9, "o": 0.5}.get(m, 0))
        wdt = 16 if m == "o" else 30
        if m == "laugh":
            ctx.move_to(-36, my - 6); ctx.curve_to(-30, my + 30 + 20 * op, 30, my + 30 + 20 * op, 36, my - 6); ctx.close_path()
        else:
            ellipse(ctx, 0, my + 4, wdt, 6 + 22 * op)
        setc(ctx, "#5A1A1A"); ctx.fill_preserve(); setc(ctx, "#1A1A1A"); ctx.set_line_width(3); ctx.stroke()
        ellipse(ctx, 0, my + 10 + 12 * op, wdt * 0.55, 5 + 6 * op); setc(ctx, "#E86A7A"); ctx.fill()
    elif m == "smile":
        ctx.move_to(-30, my - 4); ctx.curve_to(-15, my + 18, 15, my + 18, 30, my - 4); ctx.stroke()
    elif m == "grin":
        ctx.move_to(-40, my - 8); ctx.curve_to(-20, my + 30, 20, my + 30, 40, my - 8); ctx.close_path()
        setc(ctx, "#FFFFFF"); ctx.fill_preserve(); setc(ctx, "#1A1A1A"); ctx.set_line_width(4); ctx.stroke()
    elif m == "flat":
        ctx.move_to(-22, my + 4); ctx.line_to(22, my + 4); ctx.stroke()
    elif m == "sad":
        ctx.move_to(-24, my + 10); ctx.curve_to(-10, my - 4, 10, my - 4, 24, my + 10); ctx.stroke()
    elif m == "wavy":
        ctx.move_to(-30, my + 4)
        for i in range(1, 7): ctx.line_to(-30 + i * 10, my + 4 + (6 if i % 2 else -6))
        ctx.stroke()
    pts["head"] = ctx.user_to_device(0, -830)
    pts["mouth"] = ctx.user_to_device(0, my)
    ctx.restore()  # head
    if "glasses_chain" in ex:
        ctx.move_to(-104, -790); ctx.curve_to(-118, -640, 118, -640, 104, -790); setc(ctx, "#C9A227"); ctx.set_line_width(3); ctx.stroke()
        for sx in (-1, 1):
            ctx.arc(sx * 26, -640, 18, 0, 2 * math.pi); setc(ctx, "#8B6B2E"); ctx.set_line_width(4); ctx.stroke()
    if "necklace" in ex or "jewellery" in ex:
        ctx.move_to(-60, -690); ctx.curve_to(-50, -610, 50, -610, 60, -690); setc(ctx, "#E8B923"); ctx.set_line_width(10); ctx.stroke()
        for i in range(5): ctx.arc(-40 + i * 20, -630 + abs(i - 2) * -6 + 6, 7, 0, 2 * math.pi); ctx.fill()
    ctx.restore()
    return pts

def blink_at(t, seed=0):
    """Natural blinks: returns 0..1."""
    rnd = random.Random(seed); times = []; tt = rnd.uniform(0.5, 2)
    while tt < 60: times.append(tt); tt += rnd.uniform(2.2, 4.5)
    for b in times:
        d = t - b
        if 0 <= d < 0.16: return 1 - abs(d - 0.08) / 0.08
    return 0

# ---------------------------------------------------------------- audio
def resample(x, sr_in, sr_out=SR):
    n = int(len(x) * sr_out / sr_in)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)

def tts(text, voice, speed=1.0):
    from kokoro_onnx import Kokoro
    global _K
    try: _K
    except NameError: _K = Kokoro("/home/claude/models/kokoro.onnx", "/home/claude/models/voices.bin")
    s, sr = _K.create(text, voice=voice, speed=speed, lang="en-us")
    s = resample(np.asarray(s, dtype=np.float32), sr)
    s = s / (np.max(np.abs(s)) + 1e-6) * 0.9
    return s

def envelope(x, fps=FPS):
    """Mouth openness per video frame from audio."""
    hop = SR // fps; n = len(x) // hop + 1
    e = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2) + 1e-9) for i in range(n)])
    e = e / (e.max() + 1e-6)
    return np.clip((e - 0.08) * 1.6, 0, 1)

class Track:
    def __init__(self, dur): self.buf = np.zeros(int(dur * SR) + SR, dtype=np.float32)
    def add(self, x, t, gain=1.0):
        i = int(t * SR); n = min(len(x), len(self.buf) - i)
        if n > 0 and i >= 0: self.buf[i:i + n] += x[:n] * gain

def adsr(n, a=0.005, r=0.2):
    env = np.ones(n, dtype=np.float32); na, nr = int(a * SR), int(r * SR)
    if na: env[:na] = np.linspace(0, 1, na)
    if nr and nr < n: env[-nr:] *= np.linspace(1, 0, nr)
    return env

def pluck(freq, dur, bright=0.5, decay=0.996, seed=0):
    rng = np.random.default_rng(seed); n = int(dur * SR); p = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, p).astype(np.float32); out = np.zeros(n, dtype=np.float32)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = decay * (bright * buf[i % p] + (1 - bright) * buf[(i + 1) % p] if True else 0) * 1.0
    return out * adsr(n, 0.001, 0.05)

def pluck_fast(freq, dur, decay=0.994, seed=0, bright=0.5):
    """Vectorised Karplus-Strong approximation via comb filtering."""
    rng = np.random.default_rng(seed); n = int(dur * SR); p = max(2, int(round(SR / freq)))
    reps = n // p + 1
    burst = rng.uniform(-1, 1, p).astype(np.float32)
    out = np.zeros(reps * p, dtype=np.float32); cur = burst.copy()
    for r in range(reps):
        out[r * p:(r + 1) * p] = cur
        cur = decay * (bright * cur + (1 - bright) * np.roll(cur, -1))
    return out[:n] * adsr(n, 0.001, 0.04)

def sine(freq, dur, amp=1.0):
    t = np.arange(int(dur * SR)) / SR; return (amp * np.sin(2 * np.pi * freq * t)).astype(np.float32)

def noise(dur, seed=0):
    return np.random.default_rng(seed).uniform(-1, 1, int(dur * SR)).astype(np.float32)

def lowpass(x, cutoff):
    a = math.exp(-2 * math.pi * cutoff / SR); y = np.zeros_like(x); s = 0.0
    from scipy.signal import lfilter
    return lfilter([1 - a], [1, -a], x).astype(np.float32)

def highpass(x, cutoff): return (x - lowpass(x, cutoff)).astype(np.float32)

def note(n):  # midi -> hz
    return 440.0 * 2 ** ((n - 69) / 12)

def kick(dur=0.35):
    t = np.arange(int(dur * SR)) / SR; f = 120 * np.exp(-t * 18) + 45
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)).astype(np.float32)

def tabla(pitch=1.0, dur=0.3, seed=0):
    t = np.arange(int(dur * SR)) / SR; f = 330 * pitch * (1 + 0.3 * np.exp(-t * 40))
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 14)
    tick = highpass(noise(dur, seed), 3000) * np.exp(-t * 80) * 0.4
    return (body + tick).astype(np.float32)

def hat(dur=0.08, seed=0):
    t = np.arange(int(dur * SR)) / SR; return (highpass(noise(dur, seed), 6000) * np.exp(-t * 60) * 0.5).astype(np.float32)

def shaker(dur=0.12, seed=0):
    t = np.arange(int(dur * SR)) / SR; return (highpass(noise(dur, seed), 4000) * np.sin(np.pi * t / dur) * 0.3).astype(np.float32)

def pad(freqs, dur, bright=900):
    t = np.arange(int(dur * SR)) / SR; x = np.zeros_like(t)
    for f in freqs:
        for d in (-0.4, 0.4):
            x += 2 * ((t * (f + d)) % 1) - 1
    x = lowpass(x.astype(np.float32) / (2 * len(freqs)), bright)
    return (x * adsr(len(x), 0.4, 0.6)).astype(np.float32)

def flute(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5 * t) * np.clip(t * 2, 0, 1)
    x = np.sin(2 * np.pi * np.cumsum(freq * vib) / SR) + 0.25 * np.sin(4 * np.pi * np.cumsum(freq * vib) / SR)
    x += lowpass(noise(dur), 2500) * 0.08
    return (x * adsr(len(x), 0.08, 0.25) * 0.5).astype(np.float32)

# --- sound effects
def sfx_whoosh(dur=0.5, up=True):
    t = np.arange(int(dur * SR)) / SR; n = noise(dur, 3)
    from scipy.signal import lfilter
    out = np.zeros_like(n); cuts = np.linspace(400, 4000, 8) if up else np.linspace(4000, 400, 8)
    seglen = len(n) // 8 + 1
    for i, c in enumerate(cuts): out[i * seglen:(i + 1) * seglen] = lowpass(n, c)[i * seglen:(i + 1) * seglen]
    return (out * np.sin(np.pi * t / dur) ** 2 * 0.6).astype(np.float32)
def sfx_ping(freq=1320, dur=0.5):
    t = np.arange(int(dur * SR)) / SR
    return ((np.sin(2 * np.pi * freq * t) + 0.4 * np.sin(2 * np.pi * freq * 2.01 * t)) * np.exp(-t * 9) * 0.4).astype(np.float32)
def sfx_chime():
    a = sfx_ping(988, 0.9); b = sfx_ping(784, 0.9); out = np.zeros(int(1.4 * SR), dtype=np.float32)
    out[:len(a)] += a; out[int(0.35 * SR):int(0.35 * SR) + len(b)] += b; return out
def sfx_boing(dur=0.6):
    t = np.arange(int(dur * SR)) / SR; f = 180 + 120 * np.sin(2 * np.pi * 9 * t) * np.exp(-t * 4) + 80 * t
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4) * 0.6).astype(np.float32)
def sfx_screech(dur=0.9):
    t = np.arange(int(dur * SR)) / SR; f = 2600 - 600 * t
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.25 + highpass(noise(dur, 5), 2000) * 0.25
    return (x * np.sin(np.pi * t / dur) * 0.6).astype(np.float32)
def sfx_sparkle(dur=0.9):
    out = np.zeros(int(dur * SR), dtype=np.float32)
    for i, f in enumerate([2093, 2637, 3136, 3951, 3136]):
        p = sfx_ping(f, 0.4) * 0.5; s = int(i * 0.08 * SR); out[s:s + len(p)] += p[:len(out) - s]
    return out
def sfx_pop():
    t = np.arange(int(0.12 * SR)) / SR; f = 600 + 900 * np.exp(-t * 40)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 35) * 0.6).astype(np.float32)
def sfx_tick():
    t = np.arange(int(0.05 * SR)) / SR; return (highpass(noise(0.05, 9), 3000) * np.exp(-t * 120) * 0.5).astype(np.float32)
def sfx_clink():
    return (sfx_ping(2400, 0.5) + sfx_ping(3100, 0.5) * 0.6).astype(np.float32)
def sfx_birds(dur=2.0, seed=1):
    rng = np.random.default_rng(seed); out = np.zeros(int(dur * SR), dtype=np.float32)
    for _ in range(int(dur * 3)):
        s = rng.uniform(0, dur - 0.2); d = rng.uniform(0.06, 0.14); t = np.arange(int(d * SR)) / SR
        f = rng.uniform(3000, 4200) + 1500 * np.sin(np.pi * t / d)
        ch = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t / d) * 0.15
        i = int(s * SR); out[i:i + len(ch)] += ch[:len(out) - i]
    return out
def sfx_hum(dur):
    t = np.arange(int(dur * SR)) / SR
    x = lowpass(noise(dur, 7), 180) * 2.5 + 0.08 * np.sin(2 * np.pi * 50 * t) * (1 + 0.3 * np.sin(2 * np.pi * 0.7 * t))
    return (x * 0.35).astype(np.float32)
def sfx_marker(dur, seed=2):
    t = np.arange(int(dur * SR)) / SR
    x = highpass(noise(dur, seed), 1500) * (0.5 + 0.5 * np.abs(np.sin(2 * np.pi * 3.3 * t)))
    return (lowpass(x, 6000) * 0.18).astype(np.float32)

def write_wav(path, x):
    import soundfile as sf
    x = np.clip(x, -1, 1); sf.write(path, x, SR, subtype="PCM_16")

def master(buf, target_peak=0.92):
    from scipy.signal import lfilter
    x = buf.copy(); x = np.tanh(x * 1.2) / np.tanh(1.2)
    return (x / (np.max(np.abs(x)) + 1e-6) * target_peak).astype(np.float32)

# ---------------------------------------------------------------- render
def render_scene(path, dur, draw, start_t=0.0):
    """draw(ctx, t_local, t_global) for each frame; streams raw frames into ffmpeg."""
    n = int(round(dur * FPS)); tmp = path.replace(".mp4", ".part.mp4")
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{W}x{H}",
                          "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                          "-pix_fmt", "yuv420p", "-r", str(FPS), tmp], stdin=subprocess.PIPE)
    surf, ctx = new_surface()
    for i in range(n):
        ctx.save(); ctx.set_operator(cairo.OPERATOR_SOURCE); ctx.set_source_rgba(0, 0, 0, 1); ctx.paint(); ctx.restore()
        ctx.save(); draw(ctx, i / FPS, start_t + i / FPS); ctx.restore()
        surf.flush(); p.stdin.write(bytes(surf.get_data()))
    p.stdin.close(); rc = p.wait()
    if rc == 0: os.replace(tmp, path)
    else: raise RuntimeError("ffmpeg failed " + path)

def still(path, draw, t):
    surf, ctx = new_surface(); ctx.set_source_rgba(0, 0, 0, 1); ctx.paint(); draw(ctx, t); surf.write_to_png(path)

def join(scene_files, audio_wav, out):
    lst = out + ".txt"
    with open(lst, "w") as f:
        for s in scene_files: f.write(f"file '{s}'\n")
    tmpv = out.replace(".mp4", ".video.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", tmpv], check=True)
    tmp = out.replace(".mp4", ".part.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmpv, "-i", audio_wav, "-map", "0:v", "-map", "1:a",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", tmp], check=True)
    os.replace(tmp, out)
