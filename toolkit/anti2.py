import sys, pickle, math, random
sys.path.insert(0, "/home/claude/ads")
from kit import *
from chars import SK_WHEAT

D = "/home/claude/ads/d2/anti"
VO = pickle.load(open(f"{D}/vo.pkl", "rb"))
ENV = {k: envelope(v) for k, v in VO.items()}
T = dict(s1=0.0, s2=3.4, s3=8.4, s4=13.4, s5=20.1, s6=25.0, end=30.0)
VOAT = dict(hook=0.2, m1=3.5, a1=8.5, a2=13.5, m2=20.2, a3=23.1, end=25.3)
SPEAKER = dict(hook="A", m1="M", a1="A", a2="A", m2="M", a3="A")
SUBS = {"hook": ["Does your antiperspirant stop the smell,", "or just the sweat?"],
        "m1": ["I use antiperspirant every morning.", "But after the gym? The smell is back."],
        "a1": ["Antiperspirant works outside, on your skin.", "Candii Anti-Odor works from within."],
        "a2": ["Sodium copper chlorophyllin, organic parsley", "and organic peppermint.", "One capsule a day, after a light meal."],
        "m2": ["So it's not another spray.", "It's a daily habit."],
        "a3": ["Exactly. Freshness from within."]}
ARJUN = dict(skin="#8F5E3F", hair="#121212", hair_style="short", top="#1F2937", top_style="tee", bottom="#222",
             extras={"stubble", "watch"})
MEERA = dict(skin=SK_WHEAT, hair="#141414", hair_style="ponytail", top="#F29BB0", top_style="hoodie", bottom="#333",
             extras={"earrings", "bindi"})
GREEN, DARK = "#1F7A4D", "#0E2F2B"

def vo_dur(k): return len(VO[k]) / SR
def talk(k, tg):
    i = int((tg - VOAT[k]) * FPS); e = ENV[k]
    return float(e[i]) if 0 <= i < len(e) else 0.0
def talking(who, tg):
    return max([talk(k, tg) for k, s in SPEAKER.items() if s == who] + [0])
def level(tg):
    return max(talk(k, tg) for k in VO)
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

def neon(ctx, s, x, y, size, color, t):
    flick = 0.9 + 0.1 * math.sin(t * 23) * math.sin(t * 7)
    font(ctx, "Anton", size, False)
    w = text_w(ctx, s)
    for lw, a in ((34, 0.10), (22, 0.18), (12, 0.35)):
        ctx.move_to(x - w / 2, y); ctx.text_path(s); setc(ctx, color, a * flick); ctx.set_line_width(lw)
        ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
    ctx.move_to(x - w / 2, y); ctx.text_path(s); setc(ctx, "#FFFFFF", 0.95 * flick); ctx.fill()

def studio(ctx, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#123F3D"), (1, "#0A2624")])); ctx.paint()
    for r in range(9):
        for c in range(6):
            x, y = 40 + c * 170, 60 + r * 150
            rrect(ctx, x, y, 150, 130, 18); setc(ctx, "#0D3331"); ctx.fill()
            for k in range(3):
                ctx.move_to(x + 20, y + 30 + k * 35); ctx.line_to(x + 130, y + 30 + k * 35)
                setc(ctx, "#174745", 0.8); ctx.set_line_width(10); ctx.stroke()
    rrect(ctx, 150, 330, 780, 220, 30); setc(ctx, "#081F1D", 0.85); ctx.fill()
    neon(ctx, "FRESH TALK", 540, 485, 150, "#4BE38A", tg)
    on = 0.75 + 0.25 * math.sin(tg * 4)
    rrect(ctx, 820, 120, 200, 80, 14); setc(ctx, "#2A0B0B"); ctx.fill()
    rrect(ctx, 820, 120, 200, 80, 14); setc(ctx, "#FF3B3B", 0.9 * on); ctx.set_line_width(5); ctx.stroke()
    text(ctx, "ON AIR", 920, 177, 44, "#FF5A5A", family="Anton", bold=False, alpha=on)
    # shelf + plants
    ctx.rectangle(40, 900, 300, 18); setc(ctx, "#6B4A2E"); ctx.fill()
    for i in range(4): leaf(ctx, 110 + i * 22, 850 - (i % 2) * 25, 0.9, -0.8 + i * 0.5, "#3FA265", "#1F5E38")
    rrect(ctx, 85, 860, 70, 45, 8); setc(ctx, "#D9A066"); ctx.fill()

def desk(ctx, tg):
    ctx.set_source(lin_grad(0, 1480, 0, 1520, [(0, "#B98552"), (1, "#8A5E36")])); rrect(ctx, -20, 1470, 1120, 60, 16); ctx.fill()
    ctx.set_source(lin_grad(0, 1520, 0, 1920, [(0, "#1B1B1F"), (1, "#0F0F12")])); ctx.rectangle(0, 1525, 1080, 400); ctx.fill()
    lv = level(tg)
    for i in range(40):
        h = 10 + 140 * lv * (0.4 + 0.6 * abs(math.sin(i * 1.7 + tg * 18)))
        rrect(ctx, 140 + i * 20, 1760 - h / 2, 10, h, 5); setc(ctx, "#4BE38A", 0.8); ctx.fill()

def mic(ctx, x, y, side):
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ax = 0 if side < 0 else 1080
    ctx.move_to(ax, 700); ctx.line_to(x + side * 60, 900); ctx.line_to(x + side * 10, y - 60)
    setc(ctx, "#2B2B30"); ctx.set_line_width(14); ctx.stroke()
    rrect(ctx, x - 38, y - 80, 76, 150, 38); setc(ctx, "#3A3A42"); ctx.fill()
    for k in range(6):
        ctx.move_to(x - 30, y - 60 + k * 22); ctx.line_to(x + 30, y - 60 + k * 22); setc(ctx, "#55555F"); ctx.set_line_width(4); ctx.stroke()
    rrect(ctx, x - 44, y + 20, 88, 22, 8); setc(ctx, "#1A1A1E"); ctx.fill()

def headphones(ctx, pts, s, color):
    hx, hy = pts["head"]
    ctx.save(); ctx.translate(hx, hy); ctx.scale(s, s)
    ctx.arc(0, 0, 120, math.pi * 1.05, math.pi * 1.95); setc(ctx, "#1A1A1E"); ctx.set_line_width(20); ctx.stroke()
    for sx in (-1, 1):
        rrect(ctx, sx * 118 - 26, -40, 52, 90, 22); setc(ctx, color); ctx.fill_preserve(); setc(ctx, "#111"); ctx.set_line_width(4); ctx.stroke()
    ctx.restore()

def scene_people(ctx, tg, focus=None):
    ta, tm = talking("A", tg), talking("M", tg)
    pa = draw_person(ctx, ARJUN, 300, 1900, 1.0,
                     dict(arms=(30, -70, 25, -60), talk=ta, mouth="smile", brows="up" if ta > 0.1 else "neutral",
                          eyes=(1, 0), blink=blink_at(tg, 21), tilt=3 * math.sin(tg * 1.3) + (2 * math.sin(tg * 8) if ta > 0.1 else 0)))
    headphones(ctx, pa, 1.0, GREEN)
    pm = draw_person(ctx, MEERA, 790, 1900, 0.98,
                     dict(arms=(30, -70, 25, -60), talk=tm, mouth="smile", brows="up" if tm > 0.1 else "neutral",
                          eyes=(-1, 0), blink=blink_at(tg, 22), tilt=-3 * math.sin(tg * 1.1) + (4 * math.sin(tg * 3) if ta > 0.1 else 0)))
    headphones(ctx, pm, 0.98, "#E5487A")
    mic(ctx, 445, 1170, -1); mic(ctx, 645, 1170, 1)

def camera(ctx, t, z, cx, cy):
    ctx.translate(540, 960); ctx.scale(z, z); ctx.translate(-cx, -cy)

def world(ctx, tg):
    studio(ctx, tg); scene_people(ctx, tg); desk(ctx, tg)

def lower_third(ctx, t):
    k = ease_out(seg(t, 0.2, 0.6))
    if k <= 0: return
    x = lerp(-700, 40, k)
    rrect(ctx, x, 1300, 700, 130, 20); setc(ctx, "#FFFFFF", 0.95); ctx.fill()
    rrect(ctx, x, 1300, 18, 130, 6); setc(ctx, GREEN); ctx.fill()
    text(ctx, "FRESH TALK  •  EP. 12", x + 50, 1350, 34, GREEN, align="left")
    text(ctx, "Antiperspirant vs Candii", x + 50, 1405, 46, DARK, align="left")

def s1(ctx, t, tg):
    z = lerp(1.0, 1.08, ease_io(seg(t, 0, 3.4)))
    ctx.save(); camera(ctx, t, z, 540, 940); world(ctx, tg); ctx.restore()
    lower_third(ctx, t)
    subtitle(ctx, sub_at(tg), y=1620)

def s2(ctx, t, tg):
    z = 1.55 + 0.05 * t / 5
    ctx.save(); camera(ctx, t, z, 770, 1120); world(ctx, tg); ctx.restore()
    subtitle(ctx, sub_at(tg), y=1620)

def split_card(ctx, t, t0):
    k1 = ease_out(seg(t, t0, t0 + 0.4)); k2 = ease_out(seg(t, t0 + 0.9, t0 + 1.3))
    if k1 > 0:
        x = lerp(-540, 0, k1)
        rrect(ctx, x + 30, 150, 500, 640, 36); setc(ctx, "#E8EEF3", 0.97); ctx.fill()
        text(ctx, "ANTIPERSPIRANT", x + 280, 250, 46, "#40505E", family="Anton", bold=False)
        ctx.save(); ctx.translate(x + 280, 430)
        rrect(ctx, -55, -100, 110, 190, 24); setc(ctx, "#B8C4CE"); ctx.fill()
        rrect(ctx, -55, -140, 110, 50, 14); setc(ctx, "#8796A3"); ctx.fill(); ctx.restore()
        text(ctx, "Applied outside", x + 280, 620, 40, "#40505E")
        text(ctx, "on your skin", x + 280, 675, 40, "#40505E", bold=False)
    if k2 > 0:
        x = lerp(1080, 540, k2)
        rrect(ctx, x + 10, 150, 500, 640, 36); setc(ctx, GREEN, 0.97); ctx.fill()
        text(ctx, "CANDII", x + 260, 250, 52, "#FFFFFF", family="Anton", bold=False)
        ctx.save(); ctx.translate(x + 260, 430); ctx.rotate(-0.5)
        rrect(ctx, -110, -45, 220, 90, 45); setc(ctx, "#C8F07A"); ctx.fill()
        ctx.rectangle(0, -45, 110, 90); ctx.clip(); rrect(ctx, -110, -45, 220, 90, 45); setc(ctx, "#FFFFFF"); ctx.fill(); ctx.restore()
        text(ctx, "1 capsule a day", x + 260, 620, 40, "#FFFFFF")
        text(ctx, "works from within", x + 260, 675, 40, "#D7F5E3", bold=False)

def s3(ctx, t, tg):
    z = 1.45
    ctx.save(); camera(ctx, t, z, 320, 1120); world(ctx, tg); ctx.restore()
    split_card(ctx, t, 1.2)
    subtitle(ctx, sub_at(tg), y=1620)

def chip(ctx, x, y, k, label, kind):
    if k <= 0: return
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
    font(ctx, "Poppins", 38, True); w = text_w(ctx, label) + 130
    rrect(ctx, -60, -44, w, 88, 44); setc(ctx, "#FFFFFF", 0.96); ctx.fill_preserve(); setc(ctx, GREEN); ctx.set_line_width(5); ctx.stroke()
    if kind == "drop":
        ctx.move_to(-10, -28); ctx.curve_to(14, 0, 12, 24, -10, 26); ctx.curve_to(-32, 24, -34, 0, -10, -28); setc(ctx, "#1E9E4A"); ctx.fill()
    elif kind == "parsley":
        for j in range(3): leaf(ctx, -22 + j * 12, -4 + (j % 2) * 8, 0.38, -0.6 + j * 0.6, "#2E9E45", "#1B5E2A")
    elif kind == "mint":
        leaf(ctx, -10, 0, 0.55, 0.5, "#4CC38A", "#1F7A4D")
    else:
        ctx.save(); ctx.rotate(-0.5); rrect(ctx, -34, -14, 68, 28, 14); setc(ctx, GREEN); ctx.fill(); ctx.restore()
    text(ctx, label, 30, 13, 38, "#14532D", align="left")
    ctx.restore()

def s4(ctx, t, tg):
    ctx.save(); camera(ctx, t, 1.0, 540, 960); world(ctx, tg); ctx.restore()
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, col(DARK, 0.86)), (1, col(DARK, 0.6))])); ctx.paint()
    k = back_out(seg(t, 0.1, 0.6)); bob = 8 * math.sin(t * 2.4)
    draw_product(ctx, "anti", 760, 980 + bob, 660 * k, a=clamp(k * 1.5), glow="#7FE3A6")
    d = vo_dur("a2"); b = VOAT["a2"] - T["s4"]
    items = [(b + 0.0, "Sodium copper", "drop", 330), (b + d * 0.10, "chlorophyllin", None, 410),
             (b + d * 0.30, "Organic parsley leaf", "parsley", 540), (b + d * 0.45, "Organic peppermint leaf", "mint", 670),
             (b + d * 0.62, "1 capsule a day", "cap", 1170), (b + d * 0.80, "after a light meal", None, 1250)]
    for ts, lab, kind, y in items:
        kk = back_out(seg(t, ts, ts + 0.3))
        if kind is None:
            if kk > 0: text(ctx, lab, 130, y + 14, 38, "#D7F5E3", align="left", alpha=clamp(kk))
        else:
            chip(ctx, 130, y, kk, lab, kind)
    if t > 0.6:
        for i in range(6):
            a = (t * 0.7 + i / 6) * 2 * math.pi
            sparkle(ctx, 760 + 330 * math.cos(a) * 0.7, 980 + 360 * math.sin(a), 16 + 6 * math.sin(t * 5 + i), 0.85, "#FFFFFF", t)
    subtitle(ctx, sub_at(tg), y=1620)

def s5(ctx, t, tg):
    z = lerp(1.15, 1.05, ease_io(seg(t, 0, 4.9)))
    ctx.save(); camera(ctx, t, z, 540, 1000); world(ctx, tg); ctx.restore()
    ts = VOAT["a3"] - T["s5"]
    k = back_out(seg(t, ts, ts + 0.35))
    if k > 0:
        ctx.save(); ctx.translate(540, 330); ctx.scale(k, k); ctx.rotate(-0.06)
        rrect(ctx, -380, -95, 760, 190, 40); setc(ctx, GREEN); ctx.fill()
        rrect(ctx, -380, -95, 760, 190, 40); setc(ctx, "#FFFFFF"); ctx.set_line_width(8); ctx.stroke()
        text(ctx, "DAILY HABIT", -40, 35, 96, "#FFFFFF", family="Anton", bold=False)
        stamp = 1
        ctx.arc(270, 0, 52, 0, 6.3); setc(ctx, "#C8F07A"); ctx.fill()
        ctx.move_to(245, 0); ctx.line_to(265, 22); ctx.line_to(298, -22); setc(ctx, DARK); ctx.set_line_width(12)
        ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()
        ctx.restore()
    subtitle(ctx, sub_at(tg), y=1620)

def s6(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#E9FBF1"), (0.55, "#BDEFD3"), (1, "#7FD6A8")])); ctx.paint()
    ctx.set_source(rad_grad(540, 1000, 50, 700, [(0, col("#FFFFFF", 0.85)), (1, col("#FFFFFF", 0))])); ctx.paint()
    for i in range(8):
        ph = (t * 0.14 + i * 0.125) % 1
        leaf(ctx, 90 + (i * 131) % 900 + 25 * math.sin(t + i), 1950 - ph * 2100, 0.8, t * 0.6 + i, "#5FCF8E", "#1F7A4D", a=0.7)
    k = back_out(seg(t, 0.0, 0.5))
    draw_product(ctx, "anti", 540, 1010, 740 * k * (1 + 0.04 * t / 5), a=clamp(k * 1.5), glow="#FFFFFF")
    a1 = seg(t, 0.2, 0.5)
    text(ctx, "Candii Anti-Odor", 540, 290, 92, "#14532D", alpha=a1)
    text(ctx, "Freshness from within", 540, 380, 52, GREEN, bold=False, alpha=seg(t, 0.4, 0.8))
    a3 = seg(t, 0.6, 1.0)
    if a3 > 0:
        rrect(ctx, 90, 420, 900, 120, 30); setc(ctx, "#FFFFFF", 0.85 * a3); ctx.fill()
        text(ctx, "Made with: Sodium copper chlorophyllin", 540, 468, 36, "#14532D", alpha=a3)
        text(ctx, "Organic parsley leaf  •  Organic peppermint leaf", 540, 516, 34, "#14532D", bold=False, alpha=a3)
    kb = back_out(seg(t, 0.9, 1.3))
    if kb > 0:
        ctx.save(); ctx.translate(540, 1610); ctx.scale(kb * (1 + 0.03 * math.sin(t * 6)), kb)
        rrect(ctx, -420, -70, 840, 140, 70); setc(ctx, "#14532D"); ctx.fill()
        text(ctx, "Order today at getcandii.in", 0, 18, 50, "#FFFFFF"); ctx.restore()
    a2 = seg(t, 1.3, 1.7)
    text(ctx, "Free delivery  •  Cash on delivery", 540, 1745, 38, "#14532D", bold=False, alpha=a2)
    text(ctx, "*Results may vary from person to person.", 540, 1850, 30, "#14532D", bold=False, alpha=a2 * 0.85)

SCENES = [("s1", s1), ("s2", s2), ("s3", s3), ("s4", s4), ("s5", s5), ("s6", s6)]
ORDER = ["s1", "s2", "s3", "s4", "s5", "s6", "end"]

def rhodes(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    x = (np.sin(2 * np.pi * freq * t) + 0.3 * np.sin(4 * np.pi * freq * t)) * np.exp(-t * 1.8) * (1 + 0.15 * np.sin(2 * np.pi * 5 * t))
    return (x * 0.3).astype(np.float32)

def build_audio():
    dur = T["end"]; tr = Track(dur); mus = Track(dur)
    bpm = 88; b = 60 / bpm
    chords = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]]
    t = 0.0; bar = 0
    snare = lambda: (highpass(noise(0.18, 4), 1200) * np.exp(-np.arange(int(0.18 * SR)) / SR * 22) * 0.5).astype(np.float32)
    while t < T["s6"]:
        ch = chords[bar % 4]
        for j, n in enumerate(ch): mus.add(rhodes(note(n), 4 * b), t + j * 0.015, 0.35)
        for e in range(8):
            tt = t + e * b / 2
            if e in (0, 5): mus.add(kick(), tt, 0.55)
            if e in (2, 6): mus.add(snare(), tt, 0.4)
            mus.add(hat(0.05, e), tt + (0.03 if e % 2 else 0), 0.14)
        mus.add(sine(note(ch[0] - 24), 4 * b, 0.4) * adsr(int(4 * b * SR), 0.02, 0.3), t, 0.4)
        t += 4 * b; bar += 1
    b2 = 60 / 118; t = T["s6"]; bar = 0
    chords2 = [[60, 64, 67, 72], [67, 71, 74, 79], [69, 72, 76, 81], [65, 69, 72, 77]]
    while t < dur - 0.3:
        ch = chords2[bar % 4]
        for e in range(8):
            tt = t + e * b2 / 2
            if tt > dur - 0.3: break
            for j, n in enumerate(ch): mus.add(pluck_fast(note(n + (12 if e % 2 else 0)), 0.4, 0.992, seed=j + e, bright=0.7), tt + j * 0.008, 0.08)
            if e % 2 == 0: mus.add(kick(), tt, 0.5)
            mus.add(hat(0.05, e), tt + b2 / 4, 0.15)
        t += 4 * b2; bar += 1
    duck = np.ones_like(mus.buf)
    for k, t0 in VOAT.items():
        i0, i1 = int((t0 - 0.1) * SR), int((t0 + vo_dur(k) + 0.1) * SR); duck[max(0, i0):i1] = 0.38
    from scipy.ndimage import uniform_filter1d
    tr.buf += mus.buf * uniform_filter1d(duck, int(0.15 * SR))
    n = int(0.6 * SR); e = int(dur * SR); tr.buf[e - n:e] *= np.linspace(1, 0, n); tr.buf[e:] = 0
    tr.add(sfx_whoosh(0.5), 0.0, 0.5); tr.add(sfx_chime(), 0.05, 0.35)
    tr.add(sfx_whoosh(0.4), T["s3"] + 1.2, 0.5); tr.add(sfx_whoosh(0.4), T["s3"] + 2.1, 0.5)
    tr.add(sfx_sparkle(), T["s4"] + 0.15, 0.5)
    d = vo_dur("a2")
    for f in (0.0, 0.30, 0.45, 0.62): tr.add(sfx_pop(), VOAT["a2"] + f * d, 0.4)
    stamp = (kick(0.25) + highpass(noise(0.25, 2), 1500) * np.exp(-np.arange(int(0.25 * SR)) / SR * 25) * 0.6).astype(np.float32)
    tr.add(stamp, VOAT["a3"], 0.6)
    tr.add(sfx_whoosh(0.5), T["s6"] - 0.15, 0.5); tr.add(sfx_sparkle(1.0), T["s6"] + 0.15, 0.45)
    for k, t0 in VOAT.items(): tr.add(VO[k], t0, 1.0)
    write_wav(f"{D}/audio.wav", master(tr.buf[:int(dur * SR)]))

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode == "stills":
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]
            still(f"{D}/still_{name}.png", lambda c, tt, fn=fn, t0=t0: fn(c, tt, t0 + tt), (t1 - t0) * 0.7)
    else:
        build_audio(); files = []
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]; p = f"{D}/{name}.mp4"
            render_scene(p, t1 - t0, lambda c, tl, tg, fn=fn: fn(c, tl, tg), t0); files.append(p); print("rendered", name, flush=True)
        join(files, f"{D}/audio.wav", f"{D}/Candii_AntiOdor_FreshTalkPodcast.mp4"); print("done")
