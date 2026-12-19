import sys, pickle, math, random
sys.path.insert(0, "/home/claude/ads")
from kit import *
from chars import *

D = "/home/claude/ads/glow"
VO = pickle.load(open(f"{D}/vo.pkl", "rb"))
ENV = {k: envelope(v) for k, v in VO.items()}
T = dict(s1=0.0, s2=4.9, s3=7.0, s4=11.8, s5=15.3, s6=18.8, s7=24.4, s8=27.3, end=30.0)
VOAT = dict(g1=0.25, g2=5.0, g3=7.15, g4=11.9, g5=15.4, g6=18.95, g7=27.4)
SUBS = {"g1": ["The wedding is one week away!", "If I take one capsule, will I glow by tomorrow?"],
        "g2": ["Come. Let's clear three myths first."],
        "g3": ["Skin needs care, not shortcuts.", "Take it daily, as part of your routine."],
        "g4": ["Glow means healthy skin.", "Beautiful on every skin tone."],
        "g5": ["Sleep, water, food, and", "nourishment from within. All matter."],
        "g6": ["Marine collagen, glutathione, vitamin C,", "zinc, biotin, beetroot and amla."]}
RED, BLUSH, CREAM, GOLD, DEEP = "#D7263D", "#FFD6DC", "#FFF4E6", "#F2B705", "#5C0F1C"

def vo_dur(k): return len(VO[k]) / SR
def talk(key, tg):
    i = int((tg - VOAT[key]) * FPS); e = ENV[key]
    return float(e[i]) if 0 <= i < len(e) else 0.0
def sub_at(tg):
    for k, parts in SUBS.items():
        t0 = VOAT[k]; d = vo_dur(k)
        if t0 - 0.05 <= tg <= t0 + d + 0.2:
            tot = sum(len(p) for p in parts); acc = t0
            for p in parts:
                pd = d * len(p) / tot
                if tg <= acc + pd + (0.2 if p == parts[-1] else 0): return p
                acc += pd
    return None

def bg(ctx, t, c1=BLUSH, c2="#FFB3C1", accent=RED):
    ctx.set_source(lin_grad(0, 0, 1080, 1920, [(0, c1), (1, c2)])); ctx.paint()
    for i in range(7):  # drifting geometric shapes
        x = (i * 173 + t * (20 + i * 6)) % 1300 - 110; y = (i * 311) % 1900
        r = 40 + (i % 3) * 35
        ctx.arc(x, y, r, 0, 6.3); setc(ctx, accent if i % 2 else "#FFFFFF", 0.10 if i % 2 else 0.35)
        ctx.set_line_width(10); ctx.stroke() if i % 3 == 0 else ctx.fill()
    ctx.save(); ctx.translate(540, 960); ctx.rotate(-0.35)
    for i in range(-6, 7):
        ctx.rectangle(i * 180 - 20 + (t * 30) % 180, -1400, 40, 2800); setc(ctx, "#FFFFFF", 0.07); ctx.fill()
    ctx.restore()

def circle_out(ctx, t, dur, color=RED, cx=540, cy=960):
    k = ease_in(seg(t, dur - 0.28, dur))
    if k > 0: ctx.arc(cx, cy, 1200 * k, 0, 6.3); setc(ctx, color); ctx.fill()
def circle_in(ctx, t, color=RED, cx=540, cy=960):
    k = 1 - ease_out(seg(t, 0, 0.3))
    if k > 0:
        ctx.save(); ctx.rectangle(0, 0, W, H); ctx.arc_negative(cx, cy, 1200 * (1 - k), 6.3, 0); ctx.clip()
        setc(ctx, color); ctx.paint(); ctx.restore()

def kinetic(ctx, s, x, y, size, t0, t, color="#FFFFFF", fam="Anton", outline=None, rot=0):
    k = back_out(seg(t, t0, t0 + 0.35))
    if k <= 0: return
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(k, k)
    text(ctx, s, 0, size * 0.35, size, color, family=fam, bold=fam != "Anton", outline=outline, ow=14)
    ctx.restore()

def stamp_x(ctx, x, y, k, r=70):
    if k <= 0: return
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.rotate(0.1)
    ctx.arc(0, 0, r, 0, 6.3); setc(ctx, "#E5484D"); ctx.fill()
    ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_width(18); setc(ctx, "#FFFFFF")
    ctx.move_to(-28, -28); ctx.line_to(28, 28); ctx.move_to(28, -28); ctx.line_to(-28, 28); ctx.stroke(); ctx.restore()
def stamp_tick(ctx, x, y, k, r=70):
    if k <= 0: return
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
    ctx.arc(0, 0, r, 0, 6.3); setc(ctx, "#1F9D55"); ctx.fill()
    ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.set_line_width(18); setc(ctx, "#FFFFFF")
    ctx.move_to(-30, 0); ctx.line_to(-8, 24); ctx.line_to(32, -24); ctx.stroke(); ctx.restore()

def myth_card(ctx, t, n, myth, fact, t_fact, y=520):
    """Card with MYTH (struck) flipping to FACT."""
    k = back_out(seg(t, 0.25, 0.6))
    if k <= 0: return
    flip = seg(t, t_fact - 0.15, t_fact + 0.15)
    sx = abs(math.cos(flip * math.pi)); showing_fact = flip > 0.5
    ctx.save(); ctx.translate(540, y); ctx.scale(k * max(sx, 0.02), k)
    rrect(ctx, -460, -200, 920, 400, 46); setc(ctx, "#FFFFFF"); ctx.fill()
    rrect(ctx, -460, -200, 920, 400, 46); setc(ctx, "#1F9D55" if showing_fact else "#E5484D"); ctx.set_line_width(12); ctx.stroke()
    tag = "FACT" if showing_fact else f"MYTH {n}"
    rrect(ctx, -150, -235, 300, 76, 38); setc(ctx, "#1F9D55" if showing_fact else "#E5484D"); ctx.fill()
    text(ctx, tag, 0, -180, 52, "#FFFFFF", family="Anton", bold=False)
    body = fact if showing_fact else myth
    text(ctx, body, 0, -30, 66 if len(body) < 26 else 56, DEEP, family="Montserrat", maxw=820)
    ctx.restore()
    if not showing_fact:
        kx = back_out(seg(t, 1.0, 1.25)); stamp_x(ctx, 920, y - 180, kx)
        if kx > 0.5:
            a = clamp((kx - 0.5) * 2)
            ctx.move_to(170, y - 10); ctx.line_to(910, y + 10); setc(ctx, "#E5484D", a * 0.9); ctx.set_line_width(10); ctx.stroke()
    else:
        stamp_tick(ctx, 920, y - 180, back_out(seg(t, t_fact + 0.15, t_fact + 0.4)))

# ------------------------------------------------------------ scenes
def mirror_room(ctx, t):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#FBE3D6"), (1, "#F0C9B5")])); ctx.paint()
    rrect(ctx, 210, 240, 660, 820, 330); setc(ctx, "#C98B5E"); ctx.fill()
    rrect(ctx, 240, 270, 600, 760, 300); ctx.set_source(lin_grad(240, 270, 840, 1030, [(0, "#E9F4FA"), (1, "#C6DDE8")])); ctx.fill()
    for i in range(9):
        a = math.pi * (1.05 + i / 8 * 0.9)
        x, y = 540 + 360 * math.cos(a), 640 + 420 * math.sin(a)
        ctx.arc(x, y, 22, 0, 6.3); setc(ctx, "#FFF3B0", 0.7 + 0.3 * math.sin(t * 4 + i)); ctx.fill()
    rrect(ctx, 80, 1240, 920, 70, 18); setc(ctx, "#8B5A3C"); ctx.fill()
    for i, c in enumerate(["#F7C6D0", "#E8D5F2", "#FFE6A7"]):
        rrect(ctx, 600 + i * 95, 1150, 70, 92, 14); setc(ctx, c); ctx.fill_preserve(); setc(ctx, "#8B5A3C"); ctx.set_line_width(4); ctx.stroke()
    rrect(ctx, 150, 1165, 260, 80, 8); setc(ctx, "#FFF8E7"); ctx.fill_preserve(); setc(ctx, GOLD); ctx.set_line_width(6); ctx.stroke()
    text(ctx, "Wedding", 280, 1218, 34, RED, family="Lora")
    for i in range(14):
        ctx.arc(60 + i * 70, 130 + 25 * math.sin(i * 0.8), 26, 0, 6.3); setc(ctx, "#F59E0B" if i % 2 else "#FBBF24"); ctx.fill()

def s1(ctx, t, tg):
    mirror_room(ctx, t)
    shake = 6 * math.sin(t * 40) * (1 - seg(t, 0.2, 1.2)) if t > 0.2 else 0
    tk = talk("g1", tg)
    draw_person(ctx, ANANYA_NIGHT, 540 + shake, 2280, 1.15,
                dict(arms=(6, -4, 150, -120), mouth="o", talk=tk, brows="worried", eyes=(0, -0.2), blink=blink_at(tg, 11), blush=0.3))
    k = back_out(seg(t, 0.15, 0.5))
    if k > 0:
        ctx.save(); ctx.translate(820, 330); ctx.scale(k, k); ctx.rotate(0.12)
        rrect(ctx, -150, -150, 300, 300, 30); setc(ctx, "#FFFFFF"); ctx.fill()
        rrect(ctx, -150, -150, 300, 90, 30); setc(ctx, RED); ctx.fill(); ctx.rectangle(-150, -90, 300, 30); ctx.fill()
        n = 7 - int(seg(t, 0.6, 1.6) * 6) if t < 1.6 else 1
        text(ctx, str(max(n, 1)), 0, 95, 150, DEEP, family="Anton", bold=False)
        text(ctx, "DAYS LEFT" if n > 1 else "WEEK LEFT", 0, -90, 34, "#FFFFFF", family="Montserrat")
        ctx.restore()
    kinetic(ctx, "1 WEEK TO GO!", 540, 1000, 120, 1.6, t, "#FFFFFF", outline=RED, rot=-0.05)
    subtitle(ctx, sub_at(tg))
    circle_out(ctx, t, T["s2"] - T["s1"])

def s2(ctx, t, tg):
    bg(ctx, tg)
    circle_in(ctx, t)
    slide = ease_out(seg(t, 0.1, 0.5))
    draw_person(ctx, ANANYA_NIGHT, lerp(540, 300, slide), 2150, 1.05,
                dict(arms=(6, -4, 6, -4), mouth="o", brows="up", eyes=(1, 0), blink=blink_at(tg, 11)))
    draw_person(ctx, DEEPA, lerp(1300, 790, slide), 2150, 1.08,
                dict(arms=(8, -6, 120, -60), mouth="smile", talk=talk("g2", tg), brows="up", eyes=(-1, 0), blink=blink_at(tg, 12)))
    k = back_out(seg(t, 0.7, 1.05))
    if k > 0:
        ctx.save(); ctx.translate(540, 520); ctx.scale(k, k); ctx.rotate(-0.06)
        ctx.arc(0, 0, 230, 0, 6.3); setc(ctx, RED); ctx.fill()
        ctx.arc(0, 0, 230, 0, 6.3); setc(ctx, "#FFFFFF"); ctx.set_line_width(12); ctx.stroke()
        text(ctx, "3", 0, 60, 200, "#FFFFFF", family="Anton", bold=False)
        text(ctx, "MYTHS", 0, 140, 64, GOLD, family="Anton", bold=False)
        ctx.restore()
    subtitle(ctx, sub_at(tg))
    circle_out(ctx, t, T["s3"] - T["s2"], CREAM)

def deepa_corner(ctx, t, tg, key, pose=None, x=300):
    S = dict(arms=(8, -6, 100, -40), mouth="smile", talk=talk(key, tg), brows="up", eyes=(1, -0.3), blink=blink_at(tg, 12))
    if pose: S.update(pose)
    draw_person(ctx, DEEPA, x, 2300 if x > 800 else 2250, 1.05, S)

def s3(ctx, t, tg):
    bg(ctx, tg, CREAM, "#FFE3C4", GOLD); circle_in(ctx, t, CREAM)
    t_fact = VOAT["g3"] - T["s3"] + 0.05
    myth_card(ctx, t, 1, "Glow comes overnight", "Skin needs care, not shortcuts", t_fact + 0.3)
    steps = [("capsule", "1 capsule"), ("meal", "After meals"), ("tick", "Every day")]
    for i, (kind, lab) in enumerate(steps):
        k = back_out(seg(t, t_fact + 1.2 + i * 0.45, t_fact + 1.5 + i * 0.45))
        if k <= 0: continue
        x = 220 + i * 320; y = 1000
        ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
        ctx.arc(0, 0, 95, 0, 6.3); setc(ctx, "#FFFFFF"); ctx.fill_preserve(); setc(ctx, RED); ctx.set_line_width(8); ctx.stroke()
        if kind == "capsule":
            ctx.save(); ctx.rotate(-0.6); rrect(ctx, -60, -24, 120, 48, 24); setc(ctx, RED); ctx.fill()
            ctx.rectangle(0, -24, 36, 48); setc(ctx, "#FFFFFF"); ctx.fill(); rrect(ctx, -60, -24, 120, 48, 24); setc(ctx, RED); ctx.set_line_width(5); ctx.stroke(); ctx.restore()
        elif kind == "meal":
            ctx.arc(0, 8, 55, 0, 6.3); setc(ctx, "#F2E8DA"); ctx.fill_preserve(); setc(ctx, DEEP); ctx.set_line_width(4); ctx.stroke()
            ctx.arc(-14, 4, 18, 0, 6.3); setc(ctx, "#E53935"); ctx.fill(); ctx.arc(18, 14, 14, 0, 6.3); setc(ctx, "#8BC34A"); ctx.fill()
        else:
            stamp_tick(ctx, 0, 0, 0.9, 60)
        ctx.restore()
        text(ctx, lab, x, 1150, 44, DEEP, family="Montserrat", alpha=clamp(k))
    if i >= 0 and t > t_fact + 1.2:
        a = seg(t, t_fact + 2.8, t_fact + 3.1)
        if a > 0: text(ctx, "Consistency is the key", 540, 1250, 56, RED, family="Montserrat", alpha=a)
    deepa_corner(ctx, t, tg, "g3", x=860)
    subtitle(ctx, sub_at(tg))
    circle_out(ctx, t, T["s4"] - T["s3"], "#F7B9C4")

def s4(ctx, t, tg):
    bg(ctx, tg, "#F7B9C4", "#F49AAC", RED); circle_in(ctx, t, "#F7B9C4")
    t_fact = 1.35
    myth_card(ctx, t, 2, "Glow means becoming fairer", "Glow = healthy skin, on every skin tone", t_fact)
    tones = ["#F1C9A5", "#D9A27A", "#B98262", "#9C6B4A", "#7E5236", "#5C3A24"]
    for i, c in enumerate(tones):
        k = back_out(seg(t, t_fact + 0.4 + i * 0.1, t_fact + 0.7 + i * 0.1))
        if k <= 0: continue
        x = 190 + i * 140; y = 940
        ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
        ctx.set_source(rad_grad(0, 0, 0, 80, [(0, col("#FFF6C8", 0.9)), (1, col("#FFF6C8", 0))])); ctx.arc(0, 0, 80, 0, 6.3); ctx.fill()
        ctx.arc(0, 0, 52, 0, 6.3); setc(ctx, c); ctx.fill_preserve(); setc(ctx, "#FFFFFF"); ctx.set_line_width(6); ctx.stroke()
        sparkle(ctx, 30, -30, 16 + 6 * math.sin(t * 6 + i), 0.95, "#FFFFFF", t)
        ctx.restore()
    deepa_corner(ctx, t, tg, "g4", pose=dict(arms=(8, -6, 150, -150), mouth="smile", eyes=(0, 0)), x=540)
    subtitle(ctx, sub_at(tg))
    circle_out(ctx, t, T["s5"] - T["s4"], CREAM)

def icon(ctx, kind, x, y, k):
    if k <= 0: return
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
    ctx.arc(0, 0, 90, 0, 6.3); setc(ctx, "#FFFFFF"); ctx.fill_preserve(); setc(ctx, RED); ctx.set_line_width(6); ctx.stroke()
    if kind == "sleep":
        ctx.arc(0, 0, 48, 0, 6.3); ctx.arc_negative(22, -14, 44, 6.3, 0); setc(ctx, "#5B5BD6"); ctx.fill()
        text(ctx, "z", 40, -30, 34, "#5B5BD6", family="Montserrat")
    elif kind == "water":
        ctx.move_to(0, -55); ctx.curve_to(38, -5, 40, 40, 0, 52); ctx.curve_to(-40, 40, -38, -5, 0, -55); setc(ctx, "#38A3E8"); ctx.fill()
    elif kind == "food":
        ctx.arc(-15, 8, 34, 0, 6.3); setc(ctx, "#E53935"); ctx.fill(); ctx.arc(24, 14, 26, 0, 6.3); setc(ctx, "#8BC34A"); ctx.fill()
        leaf(ctx, -10, -35, 0.4, 0.6, "#43A047", "#1B5E20")
    else:
        for i in range(3): sparkle(ctx, -20 + i * 22, -10 + (i % 2) * 30, 30 - i * 5, 1, GOLD, 0)
    ctx.restore()

def s5(ctx, t, tg):
    bg(ctx, tg, CREAM, "#FFE3C4", GOLD); circle_in(ctx, t, CREAM)
    t_fact = 1.2
    myth_card(ctx, t, 3, "Applying cream is enough", "What's inside matters too", t_fact, y=480)
    d = vo_dur("g5"); b = VOAT["g5"] - T["s5"]
    for i, (kind, lab, f) in enumerate([("sleep", "Sleep", 0.0), ("water", "Water", 0.14), ("food", "Food", 0.28), ("glow", "Nourishment", 0.42)]):
        x = 175 + i * 243; ts = b + d * f + 0.1
        icon(ctx, kind, x, 960, back_out(seg(t, ts, ts + 0.3)))
        if t > ts + 0.2: text(ctx, lab, x, 1100, 38 if lab != "Nourishment" else 32, DEEP, family="Montserrat", alpha=seg(t, ts + 0.2, ts + 0.4))
    deepa_corner(ctx, t, tg, "g5", x=540)
    subtitle(ctx, sub_at(tg))
    circle_out(ctx, t, T["s6"] - T["s5"], RED)

def s6(ctx, t, tg):
    ctx.set_source(rad_grad(540, 900, 50, 1200, [(0, "#FF6B81"), (1, "#8E0F24")])); ctx.paint()
    circle_in(ctx, t, RED)
    for i in range(14):
        a = i / 14 * 2 * math.pi + t * 0.25
        ctx.move_to(540, 900); ctx.line_to(540 + 1500 * math.cos(a), 900 + 1500 * math.sin(a))
        ctx.line_to(540 + 1500 * math.cos(a + 0.12), 900 + 1500 * math.sin(a + 0.12)); ctx.close_path()
        setc(ctx, "#FFFFFF", 0.05); ctx.fill()
    k = back_out(seg(t, 0.15, 0.7))
    draw_product(ctx, "glow", 540, 880, 700 * k * (1 + 0.03 * math.sin(t * 2)), a=clamp(k * 1.5), glow="#FFD1DA")
    d = vo_dur("g6"); b = VOAT["g6"] - T["s6"]
    ings = ["Marine collagen", "Glutathione", "Vitamin C", "Zinc", "Biotin", "Beetroot", "Amla"]
    fr = [0.0, 0.22, 0.42, 0.56, 0.66, 0.77, 0.9]
    for i, lab in enumerate(ings):
        ts = b + d * fr[i]
        kk = back_out(seg(t, ts, ts + 0.3))
        if kk <= 0: continue
        side = -1 if i % 2 == 0 else 1
        x = 540 + side * 330; y = 470 + i * 112
        ctx.save(); ctx.translate(x, y); ctx.scale(kk, kk)
        font(ctx, "Montserrat", 40, True); w = text_w(ctx, lab) + 60
        rrect(ctx, -w / 2, -38, w, 76, 38); setc(ctx, "#FFFFFF"); ctx.fill()
        text(ctx, lab, 0, 14, 40, RED, family="Montserrat")
        ctx.restore()
    kt = back_out(seg(t, b + d + 0.05, b + d + 0.35))
    if kt > 0:
        ctx.save(); ctx.translate(540, 1390); ctx.scale(kt, kt)
        rrect(ctx, -330, -55, 660, 110, 55); setc(ctx, GOLD); ctx.fill()
        text(ctx, "After meals, daily", 0, 17, 46, DEEP, family="Montserrat"); ctx.restore()
    if k > 0.8:
        for i in range(8):
            a = i / 8 * 6.283 + t * 0.9; r = 420
            sparkle(ctx, 540 + r * 0.75 * math.cos(a), 880 + r * math.sin(a), 20 + 8 * math.sin(t * 5 + i), 0.9, "#FFFFFF", t)
    subtitle(ctx, sub_at(tg))
    # light-flare transition out
    fl = seg(t, (T["s7"] - T["s6"]) - 0.3, T["s7"] - T["s6"])
    if fl > 0: setc(ctx, "#FFF6D6", fl); ctx.paint()

def mandap(ctx, t):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#7A1020"), (0.5, "#B8323F"), (1, "#5A0B17")])); ctx.paint()
    ctx.set_source(rad_grad(540, 900, 50, 900, [(0, col("#FFD27A", 0.75)), (1, col("#FFD27A", 0))])); ctx.paint()
    for px in (110, 970):
        ctx.rectangle(px - 35, 150, 70, 1700); ctx.set_source(lin_grad(px - 35, 0, px + 35, 0, [(0, "#B8860B"), (0.5, "#FFE08A"), (1, "#9A6E0A")])); ctx.fill()
        for j in range(5): leaf(ctx, px + (40 if px < 500 else -40), 1500 + j * 60, 2.2, (0.8 if px < 500 else -0.8), "#3F8F3A", "#1E4D1C")
    for row in range(3):
        for i in range(18):
            x = 60 + i * 56; y = 180 + row * 26 + 40 * math.sin(i / 17 * math.pi)
            ctx.arc(x, y, 20, 0, 6.3); setc(ctx, "#F59E0B" if (i + row) % 2 else "#FBBF24"); ctx.fill()
    for i in range(6):
        x = 150 + i * 156; L = 300 + 80 * math.sin(i)
        for j in range(int(L / 36)):
            ctx.arc(x, 220 + j * 36, 15, 0, 6.3); setc(ctx, "#F59E0B" if j % 2 else "#FDE68A"); ctx.fill()
    for x in (250, 830):
        ctx.move_to(x - 40, 1640); ctx.line_to(x + 40, 1640); ctx.line_to(x + 22, 1560); ctx.line_to(x - 22, 1560); ctx.close_path()
        setc(ctx, "#D4A017"); ctx.fill()
        fl = 1 + 0.15 * math.sin(t * 18 + x)
        ctx.move_to(x, 1560); ctx.curve_to(x + 18, 1530, x + 8 * fl, 1500 - 20 * fl, x, 1480 - 20 * fl); ctx.curve_to(x - 8 * fl, 1500 - 20 * fl, x - 18, 1530, x, 1560)
        setc(ctx, "#FFB300"); ctx.fill()

def s7(ctx, t, tg):
    mandap(ctx, t)
    z = 1.0 + 0.06 * ease_io(seg(t, 0, 2.9))
    ctx.save(); ctx.translate(540, 1100); ctx.scale(z, z); ctx.translate(-540, -1100)
    draw_person(ctx, ANANYA_BRIDE, 540, 2200, 1.28,
                dict(arms=(10, -10, 10, -10), mouth="smile", eyes=(0, 0), blink=blink_at(tg, 13), tilt=-3 * math.sin(t), blush=0.4))
    ctx.restore()
    rnd = random.Random(7)
    for i in range(40):
        x0 = rnd.uniform(0, 1080); sp = rnd.uniform(160, 300); ph = rnd.uniform(0, 1)
        y = (ph * 2200 + t * sp) % 2200 - 150; x = x0 + 40 * math.sin(t * 2 + i)
        ellipse(ctx, x, y, 14, 9); setc(ctx, "#F59E0B" if i % 3 else "#FDE68A", 0.95); ctx.fill()
    for i in range(10):
        sparkle(ctx, rnd.uniform(100, 980), rnd.uniform(300, 1400), 14 + 8 * math.sin(t * 5 + i), 0.9, "#FFF4C2", t)
    a = seg(t, 0.5, 0.9)
    rrect(ctx, 60, 1480, 960, 230, 40); setc(ctx, "#000000", 0.45 * a); ctx.fill()
    text(ctx, "Not just for this wedding...", 540, 1570, 56, "#FFFFFF", family="Lora", alpha=a, italic=True)
    text(ctx, "start now for every day ahead.", 540, 1660, 56, GOLD, family="Lora", alpha=seg(t, 1.0, 1.4), italic=True)
    fl = 1 - seg(t, 0, 0.35)
    if fl > 0: setc(ctx, "#FFF6D6", fl); ctx.paint()
    circle_out(ctx, t, T["s8"] - T["s7"], BLUSH)

def s8(ctx, t, tg):
    bg(ctx, tg, BLUSH, "#FFC2CD", RED); circle_in(ctx, t, BLUSH)
    ctx.set_source(rad_grad(540, 950, 50, 700, [(0, col("#FFFFFF", 0.9)), (1, col("#FFFFFF", 0))])); ctx.paint()
    for i, (kind, x, y) in enumerate([("amla", 240, 1330), ("beet", 840, 1320), ("amla", 860, 700), ("beet", 220, 720)]):
        bob = 10 * math.sin(t * 2 + i)
        if kind == "amla":
            ctx.arc(x, y + bob, 55, 0, 6.3); setc(ctx, "#B5D334"); ctx.fill_preserve(); setc(ctx, "#6B8E23"); ctx.set_line_width(4); ctx.stroke()
            for j in range(3): ctx.move_to(x - 30 + j * 30, y - 45 + bob); ctx.curve_to(x - 20 + j * 20, y + bob, x - 20 + j * 20, y + bob, x - 30 + j * 30, y + 45 + bob); ctx.stroke()
        else:
            ctx.arc(x, y + bob, 60, 0, 6.3); setc(ctx, "#8E1B3A"); ctx.fill()
            for j in range(3): ctx.arc(x, y + bob, 15 + j * 15, 0, 6.3); setc(ctx, "#C2185B"); ctx.set_line_width(5); ctx.stroke()
    k = back_out(seg(t, 0.1, 0.55))
    draw_product(ctx, "glow", 540, 1020, 720 * k * (1 + 0.04 * t / 2.7), a=clamp(k * 1.5), glow="#FFFFFF")
    a1 = seg(t, 0.2, 0.5)
    text(ctx, "Candii Glow", 540, 300 - 30 * (1 - a1), 104, RED, family="Montserrat", alpha=a1)
    text(ctx, "Glow naturally from within", 540, 395, 52, DEEP, family="Montserrat", bold=False, alpha=seg(t, 0.4, 0.8))
    a3 = seg(t, 0.6, 1.0)
    if a3 > 0:
        rrect(ctx, 70, 430, 940, 120, 30); setc(ctx, "#FFFFFF", 0.85 * a3); ctx.fill()
        text(ctx, "Marine collagen  •  Glutathione  •  Vitamin C", 540, 478, 36, RED, family="Montserrat", alpha=a3)
        text(ctx, "Zinc  •  Biotin  •  Beetroot  •  Amla", 540, 526, 36, RED, family="Montserrat", alpha=a3)
    kb = back_out(seg(t, 0.8, 1.2))
    if kb > 0:
        ctx.save(); ctx.translate(540, 1600); ctx.scale(kb * (1 + 0.03 * math.sin(t * 6)), kb)
        rrect(ctx, -420, -70, 840, 140, 70); setc(ctx, RED); ctx.fill()
        text(ctx, "Order today at getcandii.in", 0, 18, 50, "#FFFFFF", family="Montserrat"); ctx.restore()
    a2 = seg(t, 1.1, 1.5)
    text(ctx, "Free delivery  •  Cash on delivery", 540, 1745, 38, DEEP, family="Montserrat", bold=False, alpha=a2)
    text(ctx, "*Collagen sourced from fish - not suitable for vegetarians. Results may vary.", 540, 1830, 28, DEEP,
         family="Montserrat", bold=False, alpha=a2, maxw=960)

SCENES = [("s1", s1), ("s2", s2), ("s3", s3), ("s4", s4), ("s5", s5), ("s6", s6), ("s7", s7), ("s8", s8)]
ORDER = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "end"]

def shehnai(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    vib = 1 + 0.01 * np.sin(2 * np.pi * 5.5 * t) * np.clip(t * 3, 0, 1)
    ph = 2 * np.pi * np.cumsum(freq * vib) / SR
    x = sum(np.sin(k * ph) / k for k in (1, 3, 5, 7)) + 0.3 * np.sin(2 * ph)
    return (lowpass(x.astype(np.float32), 3500) * adsr(len(t), 0.05, 0.15) * 0.35).astype(np.float32)

def build_audio():
    dur = T["end"]; tr = Track(dur); mus = Track(dur)
    scale = [60, 62, 64, 67, 69, 72, 74, 76]  # Mohanam-like pentatonic
    bpm = 104; b = 60 / bpm
    mus.add(pad([note(48), note(55), note(60)], T["s7"], 700), 0, 0.5)
    rnd = random.Random(3); t = 0.0; i = 0
    while t < T["s7"]:
        n = scale[[0, 2, 4, 3, 5, 4, 2, 1][i % 8] + (2 if (i // 8) % 2 else 0)]
        mus.add(pluck_fast(note(n), 0.7, 0.995, seed=i, bright=0.25), t, 0.22)
        if i % 2 == 0: mus.add(tabla(0.8 if i % 4 == 0 else 1.2, 0.3, i), t, 0.3)
        else: mus.add(tabla(1.6, 0.2, i), t, 0.12)
        if i % 4 == 0: mus.add(kick(0.3), t, 0.35)
        mus.add(hat(0.05, i), t + b / 4, 0.08)
        t += b / 2; i += 1
    # wedding swell
    mus.add(pad([note(48), note(55), note(64), note(67)], dur - T["s7"], 1400), T["s7"], 0.6)
    mel = [72, 74, 76, 79, 76, 74, 72, 74, 76]
    for j, n in enumerate(mel):
        s = T["s7"] + j * 0.31
        if s < dur - 0.4: mus.add(shehnai(note(n), 0.36), s, 0.5)
    t = T["s7"]; i = 0
    while t < dur - 0.3:
        mus.add(tabla(0.9 if i % 2 == 0 else 1.4, 0.3, i), t, 0.35); mus.add(kick(0.3), t, 0.3 if i % 2 == 0 else 0)
        t += b / 2; i += 1
    duck = np.ones_like(mus.buf)
    for k, t0 in VOAT.items():
        i0, i1 = int((t0 - 0.1) * SR), int((t0 + vo_dur(k) + 0.1) * SR); duck[max(0, i0):i1] = 0.45
    from scipy.ndimage import uniform_filter1d
    tr.buf += mus.buf * uniform_filter1d(duck, int(0.15 * SR))
    n = int(0.6 * SR); e = int(dur * SR); tr.buf[e - n:e] *= np.linspace(1, 0, n); tr.buf[e:] = 0
    stamp = (kick(0.25) + highpass(noise(0.25, 2), 1500) * np.exp(-np.arange(int(0.25 * SR)) / SR * 25) * 0.6).astype(np.float32)
    tr.add(sfx_pop(), 0.2, 0.5); tr.add(sfx_whoosh(0.4), 1.55, 0.5)
    for s in ("s2", "s3", "s4", "s5", "s6", "s8"): tr.add(sfx_whoosh(0.45), T[s] - 0.25, 0.55)
    tr.add(stamp, T["s2"] + 0.75, 0.6)
    for s, tf in (("s3", VOAT["g3"] - T["s3"] + 0.35), ("s4", 1.35), ("s5", 1.2)):
        tr.add(sfx_pop(), T[s] + 0.3, 0.4); tr.add(stamp, T[s] + 1.0, 0.6); tr.add(sfx_ping(1760, 0.6), T[s] + tf + 0.2, 0.45)
    d = vo_dur("g5")
    for f in (0.0, 0.14, 0.28, 0.42): tr.add(sfx_pop(), VOAT["g5"] + d * f + 0.1, 0.35)
    tr.add(sfx_sparkle(), T["s6"] + 0.2, 0.55)
    d = vo_dur("g6")
    for f in [0.0, 0.22, 0.42, 0.56, 0.66, 0.77, 0.9]: tr.add(sfx_pop(), VOAT["g6"] + d * f, 0.3)
    tr.add(sfx_sparkle(1.2), T["s7"], 0.5); tr.add(sfx_sparkle(), T["s8"] + 0.15, 0.45)
    for k, t0 in VOAT.items(): tr.add(VO[k], t0, 1.0)
    write_wav(f"{D}/audio.wav", master(tr.buf[:int(dur * SR)]))

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode == "stills":
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]
            for frac in (0.45, 0.85):
                still(f"{D}/still_{name}_{int(frac*10)}.png", lambda c, tt, fn=fn, t0=t0: fn(c, tt, t0 + tt), (t1 - t0) * frac)
    else:
        build_audio(); files = []
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]; p = f"{D}/{name}.mp4"
            render_scene(p, t1 - t0, lambda c, tl, tg, fn=fn: fn(c, tl, tg), t0); files.append(p); print("rendered", name, flush=True)
        join(files, f"{D}/audio.wav", f"{D}/Candii_Glow_GlowInOneWeek.mp4"); print("done")
