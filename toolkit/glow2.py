import sys, pickle, math, random
sys.path.insert(0, "/home/claude/ads")
from kit import *

D = "/home/claude/ads/d2/glow"
VO = pickle.load(open(f"{D}/vo.pkl", "rb"))
T = dict(l1=0.0, l2=3.8, l3=11.0, l4=17.0, end=25.0)
VOAT = dict(v1=0.9, v2=4.0, v3=11.3, v4=17.6)
GOLD, CRIM = "#E9C46A", "#B3122E"
INGS = [("Marine collagen", "Skin's structural protein"), ("Glutathione", "A powerful antioxidant"),
        ("Vitamin C", "Antioxidant that supports collagen"), ("Zinc", "An essential mineral for skin"),
        ("Biotin", "For skin, hair & nails"), ("Beetroot extract", "Rich in antioxidants"), ("Amla", "Indian gooseberry, rich in vitamin C")]
V2TXT = "Marine collagen. Glutathione. Vitamin C. Zinc. Biotin. Beetroot. And amla."
KEYS = ["Marine", "Glutathione", "Vitamin", "Zinc", "Biotin", "Beetroot", "amla"]
def vo_dur(k): return len(VO[k]) / SR
ING_T = [VOAT["v2"] + vo_dur("v2") * V2TXT.index(k) / len(V2TXT) for k in KEYS]

rnd = random.Random(5)
BOKEH = [(rnd.uniform(0, 1080), rnd.uniform(0, 1920), rnd.uniform(30, 110), rnd.uniform(0.04, 0.14), rnd.uniform(5, 18)) for _ in range(22)]
DROPS = [(rnd.uniform(80, 1000), rnd.uniform(0, 1), rnd.uniform(10, 22), rnd.uniform(90, 160)) for _ in range(9)]

def stage(ctx, tg, bright=1.0):
    ctx.set_source(rad_grad(540, 900, 30, 1250, [(0, mix("#7A0F22", "#000000", 1 - bright)), (0.55, mix("#3A0610", "#000000", 1 - bright)), (1, "#080103")])); ctx.paint()
    for x, y, r, a, sp in BOKEH:
        yy = (y - tg * sp) % 2100 - 90
        ctx.set_source(rad_grad(x, yy, 0, r, [(0, col("#FFC9A8", a * bright)), (1, col("#FFC9A8", 0))])); ctx.arc(x, yy, r, 0, 6.3); ctx.fill()

def silk(ctx, tg, y0, amp, color, phase, alpha=0.8):
    ctx.new_path(); n = 40
    top = [(i * 1200 / n - 60, y0 + amp * math.sin(i * 0.25 + tg * 0.8 + phase) + 30 * math.sin(i * 0.6 + tg * 1.3)) for i in range(n + 1)]
    bot = [(x, y + 90 + 40 * math.sin(i * 0.3 + tg + phase)) for i, (x, y) in enumerate(top)]
    ctx.move_to(*top[0])
    for p in top[1:]: ctx.line_to(*p)
    for p in reversed(bot): ctx.line_to(*p)
    ctx.close_path()
    ctx.set_source(lin_grad(0, y0 - amp, 0, y0 + amp + 120, [(0, col(color, alpha)), (0.45, col("#FF8FA3", alpha)), (1, col(color, alpha * 0.6))])); ctx.fill()

def droplets(ctx, tg, a=1.0):
    for x, ph, r, sp in DROPS:
        y = ((ph * 2200) + tg * sp) % 2200 - 100
        ctx.set_source(rad_grad(x - r * 0.3, y - r * 0.3, 0, r, [(0, col("#FFFFFF", 0.7 * a)), (0.5, col("#FFB3C1", 0.25 * a)), (1, col("#FF4D6D", 0.08 * a))]))
        ctx.arc(x, y, r, 0, 6.3); ctx.fill()

def bottle(ctx, tg, cx, cy, h, a=1.0, sweep=None):
    sx = 1 + 0.025 * math.sin(tg * 0.9)
    # reflection
    ctx.save(); ctx.translate(cx, cy + h * 1.0); ctx.scale(1, -0.55)
    draw_product(ctx, "glow", 0, 0, h, a=0.22 * a, shadow=False, sx=sx); ctx.restore()
    ctx.set_source(lin_grad(0, cy + h * 0.5, 0, cy + h * 1.0, [(0, col("#080103", 0)), (1, col("#080103", 0.95))]))
    ctx.rectangle(cx - h, cy + h * 0.5, 2 * h, h * 0.6); ctx.fill()
    draw_product(ctx, "glow", cx, cy, h, a=a, shadow=False, glow="#FF6B81", sweep=sweep, sx=sx)

def serif(ctx, s, x, y, size, color, a=1.0, italic=True):
    text(ctx, s, x, y, size, color, family="Lora", bold=False, italic=italic, alpha=a)

def l1(ctx, t, tg):
    stage(ctx, tg, bright=ease_out(seg(t, 0, 1.2)))
    silk(ctx, tg, 1500, 70, CRIM, 0.0, 0.7 * seg(t, 0.3, 1.2))
    k = ease_out(seg(t, 0.2, 1.4))
    bottle(ctx, tg, 540, 950 + 60 * (1 - k), 800, a=k, sweep=seg(t, 1.2, 2.6))
    droplets(ctx, tg, seg(t, 0.5, 1.5))
    a = seg(t, 1.0, 1.6)
    serif(ctx, "What's really inside", 540, 260, 74, "#FFFFFF", a)
    serif(ctx, "your glow?", 540, 360, 92, GOLD, a)
    fo = seg(t, 3.5, 3.8)
    if fo > 0: setc(ctx, "#000000", fo * 0.6); ctx.paint()

def card_big(ctx, i, k, y=1480):
    if k <= 0: return
    name, role = INGS[i]
    ctx.save(); ctx.translate(540, y); ctx.scale(k, k)
    rrect(ctx, -440, -110, 880, 220, 36); setc(ctx, "#1A0307", 0.72); ctx.fill()
    rrect(ctx, -440, -110, 880, 220, 36); setc(ctx, GOLD, 0.9); ctx.set_line_width(4); ctx.stroke()
    text(ctx, f"0{i + 1}", -380, -40, 34, GOLD, family="Montserrat", align="left")
    text(ctx, name, 0, 0, 70, "#FFFFFF", family="Lora", bold=False)
    text(ctx, role, 0, 70, 38, "#FFD7DE", family="Montserrat", bold=False)
    ctx.restore()

def ring(ctx, tg, n_shown, cx=540, cy=950, rx=420, ry=150, spin=0.0, front=True, a=1.0):
    for i in range(n_shown):
        ang = spin + i / 7 * 2 * math.pi
        s = math.sin(ang)
        if (s >= 0) != front: continue
        x = cx + rx * math.cos(ang); y = cy + ry * s; sc = 0.75 + 0.25 * (s + 1) / 2
        ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc)
        name = INGS[i][0]; font(ctx, "Montserrat", 34, True); w = text_w(ctx, name) + 50
        rrect(ctx, -w / 2, -32, w, 64, 32); setc(ctx, "#2A050C", 0.85 * a * (0.6 + 0.4 * sc)); ctx.fill()
        rrect(ctx, -w / 2, -32, w, 64, 32); setc(ctx, GOLD, 0.9 * a); ctx.set_line_width(3); ctx.stroke()
        text(ctx, name, 0, 12, 34, GOLD, family="Montserrat", alpha=a)
        ctx.restore()

def l2(ctx, t, tg):
    stage(ctx, tg)
    silk(ctx, tg, 1650, 60, CRIM, 1.0, 0.65)
    shown = sum(1 for it in ING_T if tg >= it + 0.7)
    spin = tg * 0.45
    ring(ctx, tg, shown, spin=spin, front=False)
    bottle(ctx, tg, 540, 820, 600, sweep=(t * 0.35) % 1.4 - 0.2)
    ring(ctx, tg, shown, spin=spin, front=True)
    droplets(ctx, tg, 0.8)
    for i, it in enumerate(ING_T):
        k = back_out(seg(tg, it - 0.05, it + 0.3)) * (1 - ease_in(seg(tg, it + 0.55, it + 0.75)))
        nxt = ING_T[i + 1] if i + 1 < 7 else it + 1.2
        if tg < nxt + 0.2: card_big(ctx, i, k)
    fi = 1 - seg(t, 0, 0.3)
    if fi > 0: setc(ctx, "#000000", fi * 0.6); ctx.paint()

def l3(ctx, t, tg):
    stage(ctx, tg)
    silk(ctx, tg, 1550, 80, CRIM, 2.0, 0.7); silk(ctx, tg, 1700, 50, "#7A0F22", 3.0, 0.6)
    spin = tg * 0.45 + t * t * 0.08
    ring(ctx, tg, 7, spin=spin, front=False)
    bottle(ctx, tg, 540, 820, 620, sweep=seg(t, 0.3, 1.6))
    ring(ctx, tg, 7, spin=spin, front=True)
    droplets(ctx, tg, 0.8)
    k1 = back_out(seg(t, 0.3, 0.7)); k2 = back_out(seg(t, 1.2, 1.6))
    if k1 > 0:
        ctx.save(); ctx.translate(540, 1390); ctx.scale(k1, k1)
        text(ctx, "7 ingredients", 0, 0, 84, "#FFFFFF", family="Lora", bold=False); ctx.restore()
    if k2 > 0:
        ctx.save(); ctx.translate(540, 1500); ctx.scale(k2, k2)
        text(ctx, "1 capsule", 0, 0, 84, GOLD, family="Lora", bold=False, italic=True); ctx.restore()
    a = seg(t, 2.6, 3.0)
    text(ctx, "After meals, every day", 540, 1610, 46, "#FFD7DE", family="Montserrat", bold=False, alpha=a)
    fl = seg(t, 5.6, 6.0)
    if fl > 0:
        ctx.set_source(rad_grad(540, 820, 0, 900 * fl + 1, [(0, col("#FFF3E0", fl)), (1, col("#FFF3E0", 0))])); ctx.paint()

def l4(ctx, t, tg):
    stage(ctx, tg)
    silk(ctx, tg, 1480, 60, CRIM, 4.0, 0.55)
    k = ease_out(seg(t, 0, 0.8))
    bottle(ctx, tg, 540, 960, 700 + 40 * k, sweep=seg(t, 0.6, 1.8))
    for i in range(10):
        a = i / 10 * 6.283 + t * 0.6; r = 420
        sparkle(ctx, 540 + r * 0.8 * math.cos(a), 960 + r * math.sin(a), 14 + 6 * math.sin(t * 5 + i), 0.85, "#FFE8C2", t)
    fl = 1 - seg(t, 0, 0.5)
    if fl > 0: setc(ctx, "#FFF3E0", fl * 0.9); ctx.paint()
    a1 = seg(t, 0.5, 1.0)
    text(ctx, "Candii Glow", 540, 230, 104, "#FFFFFF", family="Lora", bold=False, alpha=a1)
    serif(ctx, "Glow naturally from within", 540, 320, 54, GOLD, seg(t, 0.8, 1.3))
    a3 = seg(t, 1.2, 1.7)
    rrect(ctx, 60, 1430, 960, 120, 30); setc(ctx, "#1A0307", 0.7 * a3); ctx.fill()
    text(ctx, "Marine collagen  •  Glutathione  •  Vitamin C", 540, 1478, 34, GOLD, family="Montserrat", alpha=a3)
    text(ctx, "Zinc  •  Biotin  •  Beetroot extract  •  Amla", 540, 1526, 34, GOLD, family="Montserrat", alpha=a3)
    kb = back_out(seg(t, 1.8, 2.2))
    if kb > 0:
        ctx.save(); ctx.translate(540, 1660); ctx.scale(kb * (1 + 0.025 * math.sin(t * 5)), kb)
        rrect(ctx, -420, -66, 840, 132, 66); ctx.set_source(lin_grad(-420, 0, 420, 0, [(0, "#C9A227"), (0.5, "#F3D98B"), (1, "#C9A227")])); ctx.fill()
        text(ctx, "Order today at getcandii.in", 0, 17, 48, "#2A050C", family="Montserrat"); ctx.restore()
    a4 = seg(t, 2.2, 2.6)
    text(ctx, "Free delivery  •  Cash on delivery", 540, 1785, 36, "#FFD7DE", family="Montserrat", bold=False, alpha=a4)
    text(ctx, "*Collagen sourced from fish - not suitable for vegetarians. Results may vary.", 540, 1860, 27, "#FFD7DE",
         family="Montserrat", bold=False, alpha=a4, maxw=980)

SCENES = [("l1", l1), ("l2", l2), ("l3", l3), ("l4", l4)]
ORDER = ["l1", "l2", "l3", "l4", "end"]

def build_audio():
    dur = T["end"]; tr = Track(dur); mus = Track(dur)
    from scipy.signal import fftconvolve
    def piano(f, d=2.5):
        tt = np.arange(int(d * SR)) / SR
        x = sum(np.sin(2 * np.pi * f * k * tt) * (0.6 ** (k - 1)) for k in (1, 2, 3)) * np.exp(-tt * 2.2)
        return (x * adsr(len(tt), 0.003, 0.3) * 0.3).astype(np.float32)
    mus.add(pad([note(45), note(52), note(57)], dur, 600), 0, 0.55)
    mel = [69, 72, 76, 74, 72, 76, 79, 77, 76, 72, 74, 69]
    t = 0.6; i = 0
    while t < dur - 1.5:
        mus.add(piano(note(mel[i % len(mel)])), t, 0.5)
        if i % 4 == 0: mus.add(piano(note(mel[i % len(mel)] - 24), 3.0), t, 0.4)
        t += 0.95; i += 1
    for it in ING_T:
        mus.add(kick(0.6) * 0.8, it, 0.6); mus.add(sfx_ping(1760, 0.9), it, 0.25)
    rev = np.random.default_rng(1).standard_normal(int(1.6 * SR)).astype(np.float32) * np.exp(-np.arange(int(1.6 * SR)) / SR * 3.5)
    wet = fftconvolve(mus.buf, rev)[:len(mus.buf)].astype(np.float32)
    wet = wet / (np.max(np.abs(wet)) + 1e-6) * np.max(np.abs(mus.buf)) * 0.5
    m = mus.buf + wet
    duck = np.ones_like(m)
    for k, t0 in VOAT.items():
        i0, i1 = int((t0 - 0.1) * SR), int((t0 + vo_dur(k) + 0.1) * SR); duck[max(0, i0):i1] = 0.5
    from scipy.ndimage import uniform_filter1d
    tr.buf += m * uniform_filter1d(duck, int(0.15 * SR))
    n = int(1.0 * SR); e = int(dur * SR); tr.buf[e - n:e] *= np.linspace(1, 0, n); tr.buf[e:] = 0
    tr.add(sfx_whoosh(1.2), 0.1, 0.4); tr.add(sfx_sparkle(1.2), 1.3, 0.35)
    tr.add(sfx_whoosh(0.6), T["l2"] - 0.2, 0.35); tr.add(sfx_sparkle(1.4), T["l4"] - 0.1, 0.5)
    for k, t0 in VOAT.items(): tr.add(VO[k], t0, 1.0)
    write_wav(f"{D}/audio.wav", master(tr.buf[:int(dur * SR)]))

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode == "stills":
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]
            for frac in (0.45, 0.9):
                still(f"{D}/still_{name}_{int(frac*10)}.png", lambda c, tt, fn=fn, t0=t0: fn(c, tt, t0 + tt), (t1 - t0) * frac)
    else:
        build_audio(); files = []
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]; p = f"{D}/{name}.mp4"
            render_scene(p, t1 - t0, lambda c, tl, tg, fn=fn: fn(c, tl, tg), t0); files.append(p); print("rendered", name, flush=True)
        join(files, f"{D}/audio.wav", f"{D}/Candii_Glow_SevenIngredients.mp4"); print("done")
