import sys, pickle, math
sys.path.insert(0, "/home/claude/ads")
from kit import *
from chars import *

D = "/home/claude/ads/anti"
VO = pickle.load(open(f"{D}/vo.pkl", "rb"))
ENV = {k: envelope(v) for k, v in VO.items()}
# scene boundaries (global seconds)
T = dict(s1=0.0, s2=3.2, s3=6.4, s4=8.8, s5=12.6, s6=21.0, s7=24.4, end=30.0)
VOAT = dict(hook=0.35, k1=6.55, r1=8.95, k2=12.75, later=21.15, end=24.6)
SUBS = {
    "k1": ["Why are you standing there like a robot?"],
    "r1": ["Sweat smell... even with deo,", "it doesn't last till afternoon."],
    "k2": ["I use this!", "Chlorophyll, parsley and peppermint.", "One capsule a day, after a light meal.", "Deo works outside.", "This supports you inside."],
}

def talk(key, tg):
    i = int((tg - VOAT[key]) * FPS)
    e = ENV[key]
    return float(e[i]) if 0 <= i < len(e) else 0.0

def vo_dur(k): return len(VO[k]) / SR

def sub_at(tg):
    for k, parts in SUBS.items():
        t0 = VOAT[k]; d = vo_dur(k)
        if t0 - 0.05 <= tg <= t0 + d + 0.25:
            tot = sum(len(p) for p in parts); acc = t0
            for p in parts:
                pd = d * len(p) / tot
                if tg <= acc + pd + (0.25 if p == parts[-1] else 0): return p
                acc += pd
    return None

# ------------------------------------------------------------ metro set
def metro(ctx, tg, zoom=1.0, cx=540, cy=960, sway=0.0, bright=0.0, scroll_speed=900):
    ctx.save()
    ctx.translate(cx + sway, cy); ctx.scale(zoom, zoom); ctx.translate(-540, -960)
    # wall
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, mix("#DCE6EE", "#FFFFFF", bright)), (1, mix("#B9C7D3", "#E8F0F5", bright))]))
    ctx.rectangle(-600, -400, 2280, 2900); ctx.fill()
    # windows with moving city
    for wx in (-260, 300, 860):
        ctx.save(); rrect(ctx, wx, 420, 420, 480, 40); ctx.clip()
        ctx.set_source(lin_grad(0, 420, 0, 900, [(0, mix("#8EC9F5", "#BFE6FF", bright)), (1, mix("#F7D9A8", "#FFF1D6", bright))])); ctx.paint()
        off = (tg * scroll_speed) % 600
        for k in range(-2, 4):
            bx = wx + k * 200 - off + 400
            for j, (bw, bh) in enumerate([(70, 220), (50, 160), (90, 260)]):
                rrect(ctx, bx + j * 62, 900 - bh, bw, bh, 6); setc(ctx, mix("#7A8BA6", "#A9B7CC", bright), 0.9); ctx.fill()
        ctx.restore()
        rrect(ctx, wx, 420, 420, 480, 40); setc(ctx, "#8A97A3"); ctx.set_line_width(14); ctx.stroke()
    # seats band
    rrect(ctx, -600, 1180, 2280, 160, 30); setc(ctx, "#6A4C93"); ctx.fill()
    rrect(ctx, -600, 1340, 2280, 60, 10); setc(ctx, "#4B3470"); ctx.fill()
    # floor
    ctx.set_source(lin_grad(0, 1400, 0, 2300, [(0, "#9AA3AD"), (1, "#707A85")])); ctx.rectangle(-600, 1400, 2280, 1200); ctx.fill()
    for i in range(-6, 12):
        ctx.move_to(i * 160, 1400); ctx.line_to(i * 160 - 300, 2400); setc(ctx, "#FFFFFF", 0.06); ctx.set_line_width(4); ctx.stroke()
    # overhead rail + handles
    ctx.move_to(-600, 260); ctx.line_to(1680, 260); setc(ctx, "#C9D1D9"); ctx.set_line_width(22); ctx.stroke()
    ctx.move_to(-600, 260); ctx.line_to(1680, 260); setc(ctx, "#FFFFFF", 0.5); ctx.set_line_width(5); ctx.stroke()
    ctx.restore()

def handles(ctx, tg, zoom=1.0, cx=540, cy=960, sway=0.0, swing=0.0, skip=None):
    ctx.save(); ctx.translate(cx + sway, cy); ctx.scale(zoom, zoom); ctx.translate(-540, -960)
    for i, hx in enumerate(range(-460, 1700, 190)):
        if skip is not None and abs(hx - skip) < 60: continue
        ang = math.radians(6 * math.sin(tg * 2.2 + i * 0.7) + swing)
        ctx.save(); ctx.translate(hx, 260); ctx.rotate(ang)
        ctx.move_to(0, 0); ctx.line_to(0, 130); setc(ctx, "#2F3B48"); ctx.set_line_width(14); ctx.stroke()
        ctx.move_to(-38, 130); ctx.line_to(38, 130); ctx.line_to(0, 205); ctx.close_path()
        setc(ctx, "#F4C430"); ctx.set_line_width(14); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
        ctx.restore()
    ctx.restore()

def pole(ctx, x, zoom=1.0, cx=540, cy=960, sway=0):
    ctx.save(); ctx.translate(cx + sway, cy); ctx.scale(zoom, zoom); ctx.translate(-540, -960)
    ctx.set_source(lin_grad(x - 16, 0, x + 16, 0, [(0, "#8E9AA6"), (0.5, "#F2F5F7"), (1, "#7C8894")]))
    ctx.rectangle(x - 16, 250, 32, 2200); ctx.fill(); ctx.restore()

def commuter(ctx, x, y, s, colr, hair="#1A1A1A", tg=0, seed=0):
    P = dict(skin="#8B6248", hair=hair, hair_style=["short", "long", "bob", "short"][seed % 4], top=colr,
             top_style="shirt" if seed % 2 == 0 else "kurta", bottom="#2E3440", extras=set())
    draw_person(ctx, P, x, y, s, dict(mouth="flat", blink=blink_at(tg, seed + 30), eyes=(math.sin(seed), 0),
                                      lean=1.5 * math.sin(tg * 2 + seed)))

def hook_card(ctx, t, txt="Scared to raise your arm\nin the metro?"):
    k = back_out(seg(t, 0.1, 0.55)); a = seg(t, 0.1, 0.3)
    if k <= 0: return
    ctx.save(); ctx.translate(540, 300); ctx.scale(k, k); ctx.rotate(math.radians(-2))
    rrect(ctx, -470, -130, 940, 260, 50); setc(ctx, "#FFFFFF", a); ctx.fill_preserve()
    setc(ctx, "#1F7A4D", a); ctx.set_line_width(10); ctx.stroke()
    text(ctx, txt, 0, -30, 66, "#1A1A1A", alpha=a)
    ctx.restore()

def vignette(ctx, a=0.35):
    ctx.set_source(rad_grad(540, 960, 500, 1300, [(0, col("#000000", 0.0)), (1, col("#000000", a))])); ctx.paint()

# ------------------------------------------------------------ scenes
def s1(ctx, t, tg):
    sway = 10 * math.sin(tg * 2.3)
    metro(ctx, tg, 1.35, sway=sway)
    handles(ctx, tg, 1.35, sway=sway)
    pole(ctx, 120, 1.35, sway=sway)
    dart = [(-1, 0), (1, 0), (-1, 0), (1, -0.5), (0, 0)][int(t * 2.6) % 5]
    draw_person(ctx, RAHUL, 560 + sway * 1.2, 2350, 1.4,
                dict(arms=(2, -2, 2, -2), eyes=dart, brows="worried", mouth="wavy", blush=0.35,
                     blink=blink_at(tg, 1), lean=1.5 * math.sin(tg * 2.3), squash=1 - 0.01 * math.sin(tg * 12)))
    for i, (sx, sy) in enumerate([(330, 1020), (790, 980)]):
        ph = (t * 0.9 + i * 0.5) % 1.4
        if t > 0.8: sweat(ctx, sx + sway, sy + ph * 120, 1.4, clamp(1 - ph / 1.4))
    hook_card(ctx, t)
    vignette(ctx, 0.28)

def s2(ctx, t, tg):
    tb = t - 0.55  # brake moment
    lurch = 0 if tb < 0 else -16 * damped(tb, 1.4, 1.6)
    sway = 6 * math.sin(tg * 2.3) + (0 if tb < 0 else 30 * damped(tb, 1.4, 2.2))
    metro(ctx, tg, 1.0, sway=sway, scroll_speed=900 if tb < 0 else 900 * math.exp(-tb * 1.5))
    handles(ctx, tg, 1.0, sway=sway, swing=-lurch * 1.6)
    for i, (x, c) in enumerate([(80, "#C55A11"), (240, "#4A7C59"), (1000, "#5B6C8F")]):
        commuter(ctx, x + sway, 1560, 0.72, c, tg=tg, seed=i)
    pole(ctx, 330, sway=sway)
    wob = 0 if tb < 0 else -28 * damped(tb, 1.6, 1.3)
    rah = dict(arms=(2, -2, 2, -2), eyes=(1 if tb > 0.2 else 0, -0.4 if tb > 0 else 0), brows="worried",
               mouth="o" if 0 < tb < 1.2 else "wavy", blush=0.4, blink=blink_at(tg, 1), lean=wob + lurch * 0.3,
               squash=1 + (0.05 * damped(tb, 2.5, 3) if tb > 0 else 0))
    draw_person(ctx, RAHUL, 450 + sway + wob * 3, 1800, 0.95, rah)
    side = t > 1.5
    draw_person(ctx, AUNTY, 900 + sway, 1790, 0.9,
                dict(eyes=(-1, 0) if side else (0, 0), brows="sly" if side else "neutral", mouth="flat",
                     blink=0 if side else blink_at(tg, 3), lean=lurch * 0.4, tilt=-6 if side else 0, arms=(6, -10, 20, -40)))
    if 0 < tb < 0.9:
        a = 1 - tb / 0.9
        for i in range(6):
            y = 700 + i * 140; ctx.move_to(1080, y); ctx.line_to(1080 - 260 * a - 80, y)
            setc(ctx, "#FFFFFF", 0.7 * a); ctx.set_line_width(8); ctx.stroke()
    if side:
        k = back_out(seg(t, 1.5, 1.8))
        ctx.save(); ctx.translate(900, 760); ctx.scale(k, k)
        text(ctx, "Hmm...", 0, 0, 56, "#7D1C2C", outline="#FFFFFF", ow=12); ctx.restore()
    for i, (sx, sy) in enumerate([(420, 900), (640, 880)]):
        if tb > 0:
            ph = (tb * 1.2 + i * 0.4) % 1.2
            sweat(ctx, sx + wob * 3 + sway, sy + ph * 90, 1.0, clamp(1 - ph / 1.2))
    vignette(ctx, 0.25)

def s3(ctx, t, tg):
    sway = 6 * math.sin(tg * 2.3)
    metro(ctx, tg, 1.25, sway=sway); handles(ctx, tg, 1.25, sway=sway)
    tk = talk("k1", tg)
    laugh = t < 0.35
    draw_person(ctx, KAVYA, 300 + sway, 2150, 1.12,
                dict(arms=(6, -6, 72, 12), eyes=(1, 0), mouth="laugh" if laugh else "smile", talk=tk, brows="up",
                     blink=blink_at(tg, 2), lean=-2 + 1.5 * math.sin(t * 5)))
    draw_person(ctx, RAHUL, 830 + sway, 2150, 1.12,
                dict(arms=(2, -2, 2, -2), eyes=(-1, 0), mouth="grin", brows="worried", blush=0.5, blink=blink_at(tg, 1)))
    subtitle(ctx, sub_at(tg))
    vignette(ctx, 0.25)

def s4(ctx, t, tg):
    sway = 4 * math.sin(tg * 2.3)
    zoom = 1.6 + 0.08 * ease_io(seg(t, 0, 3.8))
    metro(ctx, tg, zoom, sway=sway)
    draw_person(ctx, KAVYA, -60 + sway, 2700, 1.6, dict(eyes=(1, 0), brows="up", mouth="o", blink=blink_at(tg, 2)))
    tk = talk("r1", tg)
    draw_person(ctx, RAHUL, 620 + sway, 2760, 1.65,
                dict(arms=(-15, -160, 2, -2), eyes=(-1, 0.3), brows="worried", mouth="flat", talk=tk * 0.6,
                     blush=1.0, lean=-7, tilt=-6, blink=blink_at(tg, 1)))
    for i, (sx, sy) in enumerate([(820, 720), (380, 700), (870, 900)]):
        ph = (t * 1.0 + i * 0.45) % 1.3
        sweat(ctx, sx + sway, sy + ph * 110, 1.5, clamp(1 - ph / 1.3))
    k = back_out(seg(t, 0.15, 0.45))
    ctx.save(); ctx.translate(300, 470); ctx.scale(k, k); ctx.rotate(-0.12)
    text(ctx, "psst...", 0, 0, 64, "#1A1A1A", italic=True, outline="#FFFFFF", ow=12); ctx.restore()
    subtitle(ctx, sub_at(tg))
    vignette(ctx, 0.3)

def icon_chip(ctx, x, y, k, label, kind):
    if k <= 0: return
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
    font(ctx, "Poppins", 42, True); w = text_w(ctx, label) + 150
    rrect(ctx, -w / 2, -48, w, 96, 48); setc(ctx, "#FFFFFF", 0.96); ctx.fill_preserve()
    setc(ctx, "#2E8B57"); ctx.set_line_width(5); ctx.stroke()
    ix = -w / 2 + 52
    if kind == "drop":
        ctx.move_to(ix, -30); ctx.curve_to(ix + 26, 0, ix + 24, 26, ix, 28); ctx.curve_to(ix - 24, 26, ix - 26, 0, ix, -30)
        setc(ctx, "#1E9E4A"); ctx.fill()
    elif kind == "parsley":
        for j in range(3): leaf(ctx, ix - 12 + j * 12, -6 + (j % 2) * 8, 0.42, -0.6 + j * 0.6, "#2E9E45", "#1B5E2A")
    else:
        leaf(ctx, ix, 0, 0.6, 0.5, "#4CC38A", "#1F7A4D")
    text(ctx, label, ix + 40, 15, 42, "#1A3D2A", align="left")
    ctx.restore()

def s5(ctx, t, tg):
    sway = 4 * math.sin(tg * 2.3)
    metro(ctx, tg, 1.2, sway=sway, bright=0.15); handles(ctx, tg, 1.2, sway=sway)
    tk = talk("k2", tg)
    raise_k = ease_out(seg(t, 0.15, 0.7))
    ra = lerp(8, 128, raise_k); re = lerp(-6, -52, raise_k)
    pts = draw_person(ctx, KAVYA, 380 + sway, 2150, 1.1,
                      dict(arms=(6, -6, ra, re), eyes=(1, -0.3), mouth="smile", talk=tk, brows="up",
                           blink=blink_at(tg, 2), lean=-2))
    draw_person(ctx, RAHUL, 1010 + sway, 2200, 1.1,
                dict(arms=(2, -2, 2, -2), eyes=(-1, -0.4), mouth="o" if t < 2 else "smile", brows="up", blink=blink_at(tg, 1)))
    hx, hy = pts["hand_R"]
    ph = back_out(seg(t, 0.35, 0.9)); bob = 6 * math.sin(t * 2.5)
    draw_product(ctx, "anti", hx + 10, hy - 210 * ph + bob, 520 * ph, a=clamp(ph * 1.4), glow="#BFF5D0")
    if ph > 0.6:
        for i in range(6):
            a = (t * 0.8 + i / 6) * 2 * math.pi; r = 300 + 20 * math.sin(t * 3 + i)
            sparkle(ctx, hx + r * math.cos(a) * 0.8, hy - 210 + r * math.sin(a), 18 + 8 * math.sin(t * 6 + i), 0.85, "#FFFFFF", t)
    d = vo_dur("k2"); base = VOAT["k2"] - T["s5"]
    chips = [(base + d * 0.15, 260, "Chlorophyll", "drop"), (base + d * 0.25, 360, "Parsley", "parsley"), (base + d * 0.36, 460, "Peppermint", "mint")]
    for (ts, y, lab, kind) in chips:
        k = back_out(seg(t, ts, ts + 0.35)) * (1 - ease_in(seg(t, base + d * 0.5, base + d * 0.58)))
        icon_chip(ctx, 300 if kind != "parsley" else 280, y, k, lab, kind)
    k = back_out(seg(t, base + d * 0.46, base + d * 0.56)) * (1 - ease_in(seg(t, base + d * 0.66, base + d * 0.72)))
    if k > 0:
        ctx.save(); ctx.translate(540, 330); ctx.scale(k, k)
        rrect(ctx, -430, -95, 860, 190, 40); setc(ctx, "#1F7A4D", 0.96); ctx.fill()
        text(ctx, "1 capsule a day", 0, -10, 58, "#FFFFFF"); text(ctx, "after a light meal", 0, 55, 42, "#D7F5E3", bold=False)
        ctx.restore()
    for j, (ts, lab, sub, c, yy) in enumerate([(base + d * 0.70, "DEO", "works outside", "#6B7A8F", 250),
                                               (base + d * 0.84, "CANDII", "supports inside", "#1F7A4D", 430)]):
        k = back_out(seg(t, ts, ts + 0.35))
        if k <= 0: continue
        ctx.save(); ctx.translate(560, yy); ctx.scale(k, k)
        rrect(ctx, -400, -75, 800, 150, 75); setc(ctx, c, 0.95); ctx.fill()
        text(ctx, lab, -330, 22, 64, "#FFFFFF", align="left"); text(ctx, sub, 360, 18, 46, "#FFFFFF", align="right", bold=False)
        ctx.restore()
    subtitle(ctx, sub_at(tg))
    vignette(ctx, 0.22)

def s6(ctx, t, tg):
    sway = 4 * math.sin(tg * 2.3)
    metro(ctx, tg, 1.15, sway=sway, bright=0.55)
    up = ease_out(seg(t, 1.45, 1.95))
    hand_x = 540 + 118 * 1.15 + 20
    handles(ctx, tg, 1.15, sway=sway, skip=None if up < 0.5 else 700)
    ra = lerp(4, 168, up); wave = 0 if t < 2.0 else 22 * math.sin((t - 2.0) * 9)
    la = lerp(4, 140, ease_out(seg(t, 1.9, 2.3)))
    pts = draw_person(ctx, RAHUL, 560 + sway, 2150, 1.15,
                      dict(arms=(la, 25 + wave if t > 1.9 else 0, ra, 4), eyes=(0, -0.3), mouth="grin" if t > 1.6 else "smile",
                           brows="up", blink=blink_at(tg, 1), lean=-1))
    hx, hy = pts["hand_R"]
    if up > 0.5:
        ctx.save(); ctx.translate(hx, hy - 40)
        ctx.move_to(0, -40); ctx.line_to(0, -400); setc(ctx, "#2F3B48"); ctx.set_line_width(16); ctx.stroke()
        ctx.move_to(-45, -40); ctx.line_to(45, -40); ctx.line_to(0, 45); ctx.close_path()
        setc(ctx, "#F4C430"); ctx.set_line_width(16); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke(); ctx.restore()
    draw_person(ctx, AUNTY, 1020 + sway, 2180, 1.0, dict(eyes=(-1, 0), mouth="smile", brows="neutral", blink=blink_at(tg, 3)))
    if t > 2.0:
        for i in range(8):
            a = i / 8 * 2 * math.pi + t; r = 330 + 30 * math.sin(t * 4 + i)
            sparkle(ctx, 560 + r * math.cos(a), 1050 + r * 0.8 * math.sin(a), 22 + 10 * math.sin(t * 7 + i), 0.9, "#FFF7C2", t * 2)
        for i in range(3):
            ph = ((t - 2.0) * 0.7 + i / 3) % 1
            ctx.save(); ctx.translate(250 + i * 300, 1300 - ph * 600)
            leaf(ctx, 0, 0, 0.7, ph * 4 + i, "#7EDCA6", "#2E8B57", a=1 - ph); ctx.restore()
    # title card swipe
    if t < 1.5:
        x_in = lerp(1080, 0, ease_out(seg(t, 0, 0.28))); x_out = lerp(0, -1080, ease_in(seg(t, 1.15, 1.45)))
        x = x_in if t < 1.15 else x_out
        ctx.save(); ctx.translate(x, 0)
        ctx.set_source(lin_grad(0, 0, 1080, 1920, [(0, "#1F7A4D"), (1, "#2EA66B")])); ctx.rectangle(0, 0, 1080, 1920); ctx.fill()
        for i in range(5):
            leaf(ctx, 140 + i * 200, 1500 + 60 * math.sin(i), 1.2, i, "#3DBE7A", "#16603B", a=0.5)
        text(ctx, "Now, with a new daily routine...", 540, 930, 80, "#FFFFFF", maxw=900, chars=int(seg(t, 0.25, 0.9) * 32) if t < 0.9 else None)
        ctx.restore()
    vignette(ctx, 0.15)

def s7(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#E9FBF1"), (0.55, "#BDEFD3"), (1, "#7FD6A8")])); ctx.paint()
    ctx.set_source(rad_grad(540, 1000, 50, 700, [(0, col("#FFFFFF", 0.85)), (1, col("#FFFFFF", 0))])); ctx.paint()
    for i in range(10):
        ph = (t * 0.12 + i * 0.1) % 1
        x = 80 + (i * 113) % 940 + 30 * math.sin(t + i); y = 1950 - ph * 2100
        if i % 2: leaf(ctx, x, y, 0.9, t * 0.6 + i, "#5FCF8E", "#1F7A4D", a=0.75)
        else:
            for j in range(3): leaf(ctx, x - 14 + j * 14, y + (j % 2) * 10, 0.5, -0.6 + j * 0.6 + t * 0.3, "#2E9E45", "#1B5E2A", a=0.75)
    z = 1 + 0.05 * t / 5.6
    k = back_out(seg(t, 0.0, 0.5))
    ellipse(ctx, 540, 1430, 230, 40); setc(ctx, "#1F7A4D", 0.18); ctx.fill()
    draw_product(ctx, "anti", 540, 1010, 760 * z * k, a=clamp(k * 1.5), shadow=False, glow="#FFFFFF")
    a1 = seg(t, 0.25, 0.6)
    text(ctx, "Candii Anti-Odor", 540, 300 - 30 * (1 - a1), 92, "#14532D", alpha=a1)
    text(ctx, "Freshness from within", 540, 395, 54, "#1F7A4D", bold=False, alpha=seg(t, 0.5, 0.9))
    a3 = seg(t, 0.7, 1.1)
    if a3 > 0:
        rrect(ctx, 90, 430, 900, 120, 30); setc(ctx, "#FFFFFF", 0.85 * a3); ctx.fill()
        text(ctx, "Made with: Sodium copper chlorophyllin", 540, 478, 36, "#14532D", alpha=a3)
        text(ctx, "Organic parsley leaf  •  Organic peppermint leaf", 540, 526, 34, "#14532D", bold=False, alpha=a3)
    kb = back_out(seg(t, 1.0, 1.45))
    if kb > 0:
        ctx.save(); ctx.translate(540, 1610); ctx.scale(kb, kb)
        pulse = 1 + 0.03 * math.sin(t * 6)
        ctx.scale(pulse, pulse)
        rrect(ctx, -420, -70, 840, 140, 70); setc(ctx, "#14532D"); ctx.fill()
        text(ctx, "Order today at getcandii.in", 0, 18, 50, "#FFFFFF")
        ctx.restore()
    a2 = seg(t, 1.6, 2.0)
    text(ctx, "Free delivery  •  Cash on delivery", 540, 1745, 38, "#14532D", bold=False, alpha=a2)
    text(ctx, "*Results may vary from person to person.", 540, 1850, 30, "#14532D", bold=False, alpha=a2 * 0.85)
    fade = seg(t, 5.2, 5.6)
    if fade > 0: setc(ctx, "#FFFFFF", fade * 0.0); ctx.paint()

SCENES = [("s1", s1), ("s2", s2), ("s3", s3), ("s4", s4), ("s5", s5), ("s6", s6), ("s7", s7)]
ORDER = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "end"]

# ------------------------------------------------------------ audio
def build_audio():
    dur = T["end"]; tr = Track(dur)
    # music part A: quirky ukulele + pizzicato + tabla (0 - 21)
    bpm = 112; beat = 60 / bpm
    chords = [[60, 64, 67, 72], [65, 69, 72, 77], [67, 71, 74, 79], [60, 64, 67, 72]]
    mus = Track(dur)
    t = 0.0; bar = 0
    while t < T["s6"] - 0.05:
        ch = chords[bar % 4]
        for e in range(8):
            tt = t + e * beat / 2
            if tt >= T["s6"]: break
            if e in (0, 3, 4, 6):
                for j, n in enumerate(ch): mus.add(pluck_fast(note(n), 0.5, 0.993, seed=j + e, bright=0.6), tt + j * 0.012, 0.11)
            if e % 2 == 0: mus.add(pluck_fast(note(ch[0] - 24), 0.35, 0.99, seed=9, bright=0.3), tt, 0.35)
            mus.add(tabla(1.0 if e % 4 == 0 else 1.5, 0.25, e), tt, 0.22 if e % 2 == 0 else 0.12)
            if e % 2: mus.add(shaker(0.1, e), tt, 0.12)
        t += 8 * beat / 2; bar += 1
    # music part B: upbeat (21 - 30)
    bpm2 = 122; b2 = 60 / bpm2; chords2 = [[60, 64, 67, 72], [67, 71, 74, 79], [69, 72, 76, 81], [65, 69, 72, 77]]
    t = T["s6"]; bar = 0
    while t < dur - 0.3:
        ch = chords2[bar % 4]
        for e in range(8):
            tt = t + e * b2 / 2
            if tt >= dur - 0.2: break
            for j, n in enumerate(ch): mus.add(pluck_fast(note(n + 12 if e % 2 else n), 0.4, 0.992, seed=j + e, bright=0.7), tt + j * 0.008, 0.09)
            if e % 2 == 0: mus.add(kick(), tt, 0.5); mus.add(pluck_fast(note(ch[0] - 24), 0.3, 0.99, seed=5, bright=0.3), tt, 0.4)
            if e in (2, 6): mus.add(highpass(noise(0.12, e), 1500) * np.exp(-np.arange(int(0.12 * SR)) / SR * 30), tt, 0.35)
            mus.add(hat(0.06, e), tt + b2 / 4, 0.18)
        t += 8 * b2 / 2; bar += 1
    # ducking under dialogue
    duck = np.ones_like(mus.buf)
    for k, t0 in VOAT.items():
        i0, i1 = int((t0 - 0.1) * SR), int((t0 + len(VO[k]) / SR + 0.1) * SR)
        duck[max(0, i0):i1] = 0.45
    from scipy.ndimage import uniform_filter1d
    duck = uniform_filter1d(duck, int(0.15 * SR))
    tr.buf += mus.buf * duck * 0.9
    # fade out end
    n = int(0.6 * SR); e = int(dur * SR); tr.buf[e - n:e] *= np.linspace(1, 0, n); tr.buf[e:] = 0
    # sfx
    tr.add(sfx_hum(T["s6"]), 0, 0.5)
    tr.add(sfx_chime(), 0.05, 0.5)
    tr.add(sfx_screech(), T["s2"] + 0.5, 0.55)
    tr.add(sfx_boing(), T["s2"] + 0.8, 0.55); tr.add(sfx_boing(0.5), T["s2"] + 1.4, 0.35)
    tr.add(sfx_pop(), T["s2"] + 1.5, 0.5)
    tr.add(sfx_pop(), T["s4"] + 0.15, 0.4)
    tr.add(sfx_sparkle(), T["s5"] + 0.4, 0.55)
    d = vo_dur("k2")
    for f in (0.15, 0.25, 0.36, 0.46, 0.70, 0.84): tr.add(sfx_pop(), VOAT["k2"] + d * f, 0.45)
    tr.add(sfx_whoosh(0.45), T["s6"] - 0.1, 0.7); tr.add(sfx_whoosh(0.4, False), T["s6"] + 1.1, 0.6)
    tr.add(sfx_sparkle(), T["s6"] + 2.0, 0.5)
    tr.add(sfx_whoosh(0.5), T["s7"] - 0.15, 0.6); tr.add(sfx_sparkle(1.0), T["s7"] + 0.2, 0.5)
    for k, t0 in VOAT.items(): tr.add(VO[k], t0, 1.0 if k != "r1" else 1.1)
    out = master(tr.buf[:int(dur * SR)])
    write_wav(f"{D}/audio.wav", out)

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode == "stills":
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]
            for frac in (0.3, 0.8):
                lt = (t1 - t0) * frac
                still(f"{D}/still_{name}_{int(frac*10)}.png", lambda c, tt, fn=fn, t0=t0: fn(c, tt, t0 + tt), lt)
    else:
        build_audio()
        files = []
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]
            p = f"{D}/{name}.mp4"
            render_scene(p, t1 - t0, lambda c, tl, tg, fn=fn: fn(c, tl, tg), t0)
            files.append(p); print("rendered", name, flush=True)
        join(files, f"{D}/audio.wav", f"{D}/Candii_AntiOdor_MetroHandleFear.mp4")
        print("done")
