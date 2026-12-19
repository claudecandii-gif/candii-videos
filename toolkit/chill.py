import sys, pickle, math, random
sys.path.insert(0, "/home/claude/ads")
from kit import *
from chars import *

D = "/home/claude/ads/chill"
VO = pickle.load(open(f"{D}/vo.pkl", "rb"))
T = dict(s1=0.0, s2=3.0, s3=9.1, s4=14.05, s5=21.45, s6=23.1, s7=24.6, end=30.0)
VOAT = dict(c1=0.3, c2=3.1, c3=9.2, c4=14.15, c5=24.75)
SUBS = {"c1": ["How many coffees today?", "...This is the fourth."],
        "c2": ["My body is tired, but my mind won't stop.", "Even when I lie down, I'm thinking about tomorrow's work."],
        "c4": ["Ashwagandha KSM-66. L-Theanine. Tyrosine.", "Vitamins B6 and B12. No caffeine."]}
INK, BLUE = "#1A1A1A", "#2F6FD6"
HAND = "Comic Relief"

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

# paper texture (drawn once)
_paper = None
def paper(ctx):
    global _paper
    if _paper is None:
        _paper, c = new_surface()
        c.set_source(lin_grad(0, 0, 0, H, [(0, "#FCFCF9"), (1, "#F1F0EA")])); c.paint()
        rnd = random.Random(4)
        for _ in range(2500):
            c.arc(rnd.uniform(0, W), rnd.uniform(0, H), rnd.uniform(0.5, 1.6), 0, 6.3)
            c.set_source_rgba(0, 0, 0, rnd.uniform(0.02, 0.06)); c.fill()
    ctx.set_source_surface(_paper, 0, 0); ctx.paint()

class Pen:
    def __init__(self): self.pos = None
def reveal(ctx, t, t0, t1, box, fn, pen, vertical=False):
    """Whiteboard 'draw-on' reveal: clips the element and moves the marker along the edge."""
    if t < t0: return
    x, y, w, h = box
    p = 1.0 if t >= t1 else (t - t0) / (t1 - t0)
    ctx.save()
    if p < 1:
        if vertical: ctx.rectangle(x - 20, y - 20, w + 40, (h + 40) * p); ex, ey = x + w * (0.5 + 0.45 * math.sin(t * 40)), y + h * p
        else: ctx.rectangle(x - 20, y - 20, (w + 40) * p, h + 40); ex, ey = x + w * p, y + h * (0.5 + 0.45 * math.sin(t * 37))
        ctx.clip(); pen.pos = (ex, ey)
    fn(ctx); ctx.restore()

def marker(ctx, pen):
    if pen.pos is None: return
    x, y = pen.pos
    ctx.save(); ctx.translate(x, y); ctx.rotate(math.radians(-35))
    rrect(ctx, -14, -230, 28, 200, 10); setc(ctx, "#222222"); ctx.fill()
    rrect(ctx, -16, -60, 32, 40, 6); setc(ctx, BLUE); ctx.fill()
    ctx.move_to(-10, -20); ctx.line_to(10, -20); ctx.line_to(0, 0); ctx.close_path(); setc(ctx, "#111111"); ctx.fill()
    # simple hand
    ctx.translate(0, -150); ellipse(ctx, 22, 0, 62, 48); setc(ctx, "#F3D9C2"); ctx.fill_preserve(); setc(ctx, INK); ctx.set_line_width(4); ctx.stroke()
    for i in range(3):
        rrect(ctx, -40, -32 + i * 26, 56, 24, 12); setc(ctx, "#F3D9C2"); ctx.fill_preserve(); setc(ctx, INK); ctx.stroke()
    ctx.restore()

def hand_text(ctx, s, x, y, size, color=INK, align="center", maxw=None):
    return text(ctx, s, x, y, size, color, family=HAND, bold=True, align=align, maxw=maxw)

def mug(ctx, x, y, s=1.0, full=False, t=0):
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.set_line_width(7); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ctx.move_to(-60, -70); ctx.line_to(-52, 70); ctx.curve_to(-40, 85, 40, 85, 52, 70); ctx.line_to(60, -70); ctx.close_path()
    setc(ctx, "#FFFFFF"); ctx.fill_preserve(); setc(ctx, INK); ctx.stroke()
    ctx.arc(72, 0, 30, -math.pi / 2, math.pi / 2); ctx.stroke()
    ellipse(ctx, 0, -70, 60, 12); setc(ctx, "#6B3E26" if full else "#FFFFFF"); ctx.fill_preserve(); setc(ctx, INK); ctx.set_line_width(5); ctx.stroke()
    if full:
        for i in range(3):
            ctx.move_to(-25 + i * 25, -95)
            for j in range(1, 6): ctx.line_to(-25 + i * 25 + 10 * math.sin(j + t * 6 + i), -95 - j * 18)
            setc(ctx, "#9A9A9A"); ctx.set_line_width(5); ctx.stroke()
    ctx.restore()

def arm_reach(ctx, x_tip, y):
    ctx.save(); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.move_to(1150, y + 40); ctx.line_to(x_tip + 40, y); setc(ctx, INK); ctx.set_line_width(70); ctx.stroke()
    ctx.move_to(1150, y + 40); ctx.line_to(x_tip + 40, y); setc(ctx, "#D8DCE3"); ctx.set_line_width(58); ctx.stroke()
    ellipse(ctx, x_tip, y, 52, 40); setc(ctx, "#F3D9C2"); ctx.fill_preserve(); setc(ctx, INK); ctx.set_line_width(6); ctx.stroke()
    for i in range(3):
        ctx.move_to(x_tip - 30, y - 22 + i * 20); ctx.line_to(x_tip - 70, y - 26 + i * 22); setc(ctx, INK); ctx.set_line_width(20); ctx.stroke()
        ctx.move_to(x_tip - 30, y - 22 + i * 20); ctx.line_to(x_tip - 70, y - 26 + i * 22); setc(ctx, "#F3D9C2"); ctx.set_line_width(12); ctx.stroke()
    ctx.restore()

def bubble(ctx, x, y, k, label):
    if k <= 0: return
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k)
    font(ctx, HAND, 40, True); w = text_w(ctx, label) + 110
    rrect(ctx, -w / 2, -45, w, 90, 24); setc(ctx, "#FFFFFF"); ctx.fill_preserve(); setc(ctx, BLUE); ctx.set_line_width(6); ctx.stroke()
    ctx.arc(-w / 2 + 40, 0, 14, 0, 6.3); setc(ctx, "#E5484D"); ctx.fill()
    text(ctx, label, -w / 2 + 70, 14, 40, INK, family=HAND, align="left")
    ctx.restore()

def scribble(ctx, cx, cy, r, t, n=60):
    rnd = random.Random(1); ctx.move_to(cx + r, cy)
    for i in range(n):
        a = i * 0.9 + t * 3; rr = r * (0.3 + 0.7 * rnd.random())
        ctx.line_to(cx + rr * math.cos(a), cy + rr * 0.7 * math.sin(a))
    setc(ctx, INK); ctx.set_line_width(5); ctx.stroke()

def cloud(ctx, cx, cy, w, h):
    ctx.new_path()
    for i in range(10):
        a = i / 10 * 2 * math.pi
        ctx.arc(cx + w * 0.5 * math.cos(a), cy + h * 0.5 * math.sin(a), h * 0.28, 0, 6.3)
    setc(ctx, "#FFFFFF"); ctx.fill()
    for i in range(10):
        a = i / 10 * 2 * math.pi; ctx.new_sub_path(); ctx.arc(cx + w * 0.5 * math.cos(a), cy + h * 0.5 * math.sin(a), h * 0.28, 0, 6.3)
    setc(ctx, INK); ctx.set_line_width(5); ctx.stroke()
    ellipse(ctx, cx, cy, w * 0.5, h * 0.5); setc(ctx, "#FFFFFF"); ctx.fill()

def tick(ctx, x, y, s=1.0, c="#1F9D55"):
    ctx.move_to(x - 22 * s, y); ctx.line_to(x - 4 * s, y + 20 * s); ctx.line_to(x + 30 * s, y - 26 * s)
    setc(ctx, c); ctx.set_line_width(10 * s); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()

# ------------------------------------------------------------ scenes
def s1(ctx, t, tg):
    paper(ctx); pen = Pen()
    reveal(ctx, t, 0.0, 0.55, (90, 210, 900, 130), lambda c: hand_text(c, "11:47 PM", 540, 320, 110, BLUE), pen)
    for i in range(4):
        x = 170 + i * 245; t0 = 0.55 + i * 0.3
        reveal(ctx, t, t0, t0 + 0.28, (x - 90, 980, 200, 200), lambda c, x=x: mug(c, x, 1090), pen, vertical=True)
        reveal(ctx, t, t0 + 0.1, t0 + 0.3, (x - 40, 830, 80, 90), lambda c, x=x, i=i: hand_text(c, str(i + 1), x, 900, 80, BLUE), pen)
    if t > 1.9:
        reveal(ctx, t, 1.9, 2.15, (440, 1260, 220, 260), lambda c: mug(c, 540, 1420, 1.25, True, t), pen, vertical=True)
        if t > 2.15:
            arm_reach(ctx, lerp(1150, 700, ease_out(seg(t, 2.2, 2.8))), 1370)
    marker(ctx, pen)
    subtitle(ctx, sub_at(tg))

def s2(ctx, t, tg):
    paper(ctx); pen = Pen()
    def desk(c):
        c.set_line_cap(cairo.LINE_CAP_ROUND)
        c.move_to(60, 1300); c.line_to(1020, 1300); setc(c, INK); c.set_line_width(9); c.stroke()
        c.move_to(110, 1300); c.line_to(110, 1700); c.move_to(970, 1300); c.line_to(970, 1700); c.stroke()
        rrect(c, 560, 1040, 380, 240, 14); setc(c, "#EAF1FE"); c.fill_preserve(); setc(c, INK); c.stroke()
        c.move_to(520, 1296); c.line_to(980, 1296); c.set_line_width(16); c.stroke()
        for i in range(4): mug(c, 160 + i * 95, 1255, 0.45)
    reveal(ctx, t, 0.0, 0.7, (50, 1030, 980, 700), desk, pen)
    def person(c):
        draw_person(c, SNEHA_NIGHT, 360, 1950, 1.05,
                    dict(arms=(6, -10, 160, -150), eyes=(0.3, 0.6), brows="sad", mouth="flat", blink=max(blink_at(tg, 5), 0.35), tilt=6), style="line")
    reveal(ctx, t, 0.5, 1.4, (60, 850, 620, 1000), person, pen, vertical=True)
    def clock(c):
        c.arc(860, 330, 120, 0, 6.3); setc(c, "#FFFFFF"); c.fill_preserve(); setc(c, INK); c.set_line_width(8); c.stroke()
        c.move_to(860, 330); c.line_to(860 - 60, 330 - 10); c.move_to(860, 330); c.line_to(860 + 20, 330 + 90); c.stroke()
        hand_text(c, "11:47", 860, 520, 56, BLUE)
    reveal(ctx, t, 1.3, 1.8, (720, 190, 280, 360), clock, pen)
    if t > 1.8:
        cloud(ctx, 320, 560, 420, 260); scribble(ctx, 320, 560, 130, t)
        for i, (cx, cy) in enumerate([(380, 760), (400, 820)]):
            ctx.arc(cx, cy, 18 - i * 6, 0, 6.3); setc(ctx, "#FFFFFF"); ctx.fill_preserve(); setc(ctx, INK); ctx.set_line_width(5); ctx.stroke()
    for i, (lab, x, y) in enumerate([("Urgent!", 750, 760), ("By 9 AM?", 760, 880), ("Quick call?", 720, 640), ("Pls review", 780, 1000)]):
        bubble(ctx, x, y, back_out(seg(t, 2.0 + i * 0.75, 2.3 + i * 0.75)), lab)
    marker(ctx, pen)
    subtitle(ctx, sub_at(tg))

def s3(ctx, t, tg):
    paper(ctx); pen = Pen()
    mug(ctx, 300, 760, 1.5, True, t)
    reach = ease_out(seg(t, 0.0, 0.5)); back = ease_in(seg(t, 1.0, 1.5))
    x = lerp(1150, 470, reach); x = lerp(x, 1150, back)
    if x < 1140: arm_reach(ctx, x, 700)
    if 0.6 < t < 1.3:
        k = back_out(seg(t, 0.6, 0.85)); ctx.save(); ctx.translate(560, 520); ctx.scale(k, k)
        hand_text(ctx, "Wait...", 0, 0, 80, "#E5484D"); ctx.restore()
    reveal(ctx, t, 1.4, 2.6, (80, 1050, 920, 230), lambda c: hand_text(c, "Nobody has a stress-free life.", 540, 1130, 72, INK, maxw=900), pen)
    def l2(c):
        hand_text(c, "But the routine to handle it", 540, 1340, 66, INK)
        hand_text(c, "is in our hands.", 540, 1430, 82, BLUE)
        c.move_to(250, 1460); c.curve_to(450, 1480, 650, 1450, 840, 1465); setc(c, BLUE); c.set_line_width(8); c.stroke()
    reveal(ctx, t, 2.7, 4.3, (80, 1270, 920, 230), l2, pen)
    marker(ctx, pen)

def s4(ctx, t, tg):
    paper(ctx); pen = Pen()
    def sun(c):
        c.arc(880, 300, 95, 0, 6.3); setc(c, "#FFE08A"); c.fill_preserve(); setc(c, INK); c.set_line_width(7); c.stroke()
        for i in range(10):
            a = i / 10 * 6.283; c.move_to(880 + 125 * math.cos(a), 300 + 125 * math.sin(a)); c.line_to(880 + 165 * math.cos(a), 300 + 165 * math.sin(a))
        c.set_line_cap(cairo.LINE_CAP_ROUND); c.stroke()
    reveal(ctx, t, 0.35, 0.8, (700, 120, 360, 360), sun, pen)
    def rail(c):
        for i in range(9): c.move_to(60 + i * 120, 1480); c.line_to(60 + i * 120, 1760)
        c.move_to(30, 1480); c.line_to(1050, 1480); setc(c, INK); c.set_line_width(8); c.stroke()
        for px in (130, 950):
            c.move_to(px - 70, 1380); c.line_to(px - 50, 1480); c.line_to(px + 50, 1480); c.line_to(px + 70, 1380); c.close_path()
            setc(c, "#F2C6A0"); c.fill_preserve(); setc(c, INK); c.stroke()
            for j in range(5): leaf(c, px - 50 + j * 25, 1320 - (j % 2) * 30, 0.8, -0.8 + j * 0.4, "#9BD3A8", INK)
    reveal(ctx, t, 0.6, 1.2, (20, 1260, 1040, 520), rail, pen)
    def person(c):
        pts = draw_person(c, SNEHA_DAY, 330, 1910, 0.95, dict(arms=(6, -4, 70, -20), eyes=(1, -0.3), mouth="smile",
                                                              blink=blink_at(tg, 5)), style="line")
    reveal(ctx, t, 0.9, 1.8, (60, 820, 560, 1000), person, pen, vertical=True)
    if t > 1.7:
        k = back_out(seg(t, 1.7, 2.2)); bob = 5 * math.sin(t * 2.5)
        draw_product(ctx, "chill", 800, 1130 + bob, 470 * k, a=clamp(k * 1.4), glow="#CFE0FF")
    d = vo_dur("c4"); b = VOAT["c4"] - T["s4"]
    items = [(b + d * 0.02, "Ashwagandha KSM-66"), (b + d * 0.27, "L-Theanine"), (b + d * 0.42, "Tyrosine"), (b + d * 0.55, "Vitamins B6 + B12"), (b + d * 0.78, "No caffeine")]
    for i, (ts, lab) in enumerate(items):
        y = 480 + i * 92
        reveal(ctx, t, ts, ts + 0.6, (60, y - 70, 560, 100), lambda c, lab=lab, y=y: hand_text(c, lab, 140, y, 50, INK, align="left"), pen)
        if t > ts + 0.6:
            tick(ctx, 95, y - 16, 1.0 * back_out(seg(t, ts + 0.6, ts + 0.85)), "#1F9D55" if i < 4 else BLUE)
    wipe = seg(t, 0.0, 0.4)
    if wipe < 1:
        ctx.rectangle(0, 1920 * wipe, 1080, 1920); setc(ctx, "#F4F3EE"); ctx.fill()
        rrect(ctx, 200, 1920 * wipe - 60, 680, 120, 30); setc(ctx, "#5B7FD1"); ctx.fill()
    marker(ctx, pen)
    subtitle(ctx, sub_at(tg))

def s5(ctx, t, tg):
    paper(ctx); pen = Pen()
    draw_person(ctx, SNEHA_DAY, 280, 1830, 0.9, dict(eyes=(0, 0), mouth="smile", blink=1 if t < 0.7 else blink_at(tg, 5), arms=(8, -10, 8, -10)), style="line")
    br = seg(t, 0.0, 0.8)
    for i in range(3):
        rr = 60 + i * 40 + 60 * br
        ctx.arc(280, 990, rr, math.radians(200), math.radians(340)); setc(ctx, BLUE, 0.6 * (1 - br)); ctx.set_line_width(6); ctx.stroke()
    if t < 0.9: hand_text(ctx, "Breathe in...", 280, 760, 54, BLUE)
    tasks = ["Reply mails", "Finish report", "Team call"]
    for i, lab in enumerate(tasks):
        y = 780 + i * 170
        rrect(ctx, 560, y - 55, 70, 70, 10); setc(ctx, "#FFFFFF"); ctx.fill_preserve(); setc(ctx, INK); ctx.set_line_width(6); ctx.stroke()
        hand_text(ctx, lab, 660, y, 50, INK, align="left")
        ts = 0.5 + i * 0.35
        if t > ts: tick(ctx, 598, y - 22, back_out(seg(t, ts, ts + 0.2)) * 1.2)
    k = back_out(seg(t, 1.3, 1.6))
    if k > 0:
        ctx.save(); ctx.translate(760, 420); ctx.scale(k, k); hand_text(ctx, "Calm. Focused.", 0, 0, 72, BLUE); ctx.restore()
    marker(ctx, pen)

def s6(ctx, t, tg):
    paper(ctx); pen = Pen()
    def sofa(c):
        rrect(c, 80, 1260, 920, 330, 60); setc(c, "#DDE6F7"); c.fill_preserve(); setc(c, INK); c.set_line_width(8); c.stroke()
        rrect(c, 120, 1380, 840, 220, 40); setc(c, "#EDF2FB"); c.fill_preserve(); setc(c, INK); c.stroke()
    sofa(ctx)
    laugh = 0.5 + 0.5 * math.sin(t * 14)
    draw_person(ctx, SNEHA_DAY, 380, 1780, 0.82, dict(arms=(6, -4, 60, -100), mouth="laugh", talk=laugh * 0.6, eyes=(1, 0), blink=blink_at(tg, 5), lean=-3), style="line")
    draw_person(ctx, MOTHER, 720, 1780, 0.8, dict(arms=(60, -100, 6, -4), mouth="laugh", talk=laugh * 0.5, eyes=(-1, 0), blink=blink_at(tg, 9), lean=3), style="line")
    for x in (510, 590):
        rrect(ctx, x - 24, 1220, 48, 70, 8); setc(ctx, "#D9DDE3"); ctx.fill_preserve(); setc(ctx, INK); ctx.set_line_width(5); ctx.stroke()
    for i in range(3):
        k = back_out(seg(t, 0.3 + i * 0.3, 0.55 + i * 0.3))
        if k <= 0: continue
        x, y = 360 + i * 180, 520 + (i % 2) * 60
        ctx.save(); ctx.translate(x, y); ctx.scale(k * 1.6, k * 1.6)
        ctx.move_to(0, 15); ctx.curve_to(-40, -15, -15, -45, 0, -20); ctx.curve_to(15, -45, 40, -15, 0, 15)
        setc(ctx, "#E5484D"); ctx.fill(); ctx.restore()
    hand_text(ctx, "ha ha!", 540, 380, 70, BLUE)

def s7(ctx, t, tg):
    paper(ctx); pen = Pen()
    k = back_out(seg(t, 0.1, 0.6))
    draw_product(ctx, "chill", 540, 1000, 700 * (1 + 0.04 * t / 5.4) * k, a=clamp(k * 1.5), glow="#DDE8FF")
    def circ(c):
        c.new_path()
        for i in range(73):
            a = -1.4 + i / 72 * 6.6; r = 430 + 12 * math.sin(i * 0.7)
            c.line_to(540 + r * 0.82 * math.cos(a), 1000 + r * math.sin(a))
        setc(c, BLUE); c.set_line_width(9); c.stroke()
    reveal(ctx, t, 0.5, 1.3, (160, 540, 760, 920), circ, pen, vertical=True)
    reveal(ctx, t, 0.0, 0.6, (120, 180, 840, 150), lambda c: hand_text(c, "Candii Chill", 540, 290, 110, BLUE), pen)
    reveal(ctx, t, 0.6, 1.1, (120, 350, 840, 90), lambda c: hand_text(c, "Relax  •  Restore  •  Unwind", 540, 420, 52, INK), pen)
    if t > 1.0:
        a3 = seg(t, 1.0, 1.4)
        text(ctx, "With Ashwagandha KSM-66  •  L-Theanine", 540, 490, 36, BLUE, family=HAND, alpha=a3)
        text(ctx, "Tyrosine  •  Vitamins B6 & B12  •  No caffeine", 540, 538, 36, BLUE, family=HAND, alpha=a3)
    def cta(c):
        rrect(c, 120, 1560, 840, 130, 30); setc(c, "#2F6FD6"); c.fill_preserve(); setc(c, INK); c.set_line_width(7); c.stroke()
        text(c, "Order today at getcandii.in", 540, 1645, 52, "#FFFFFF", family=HAND)
    reveal(ctx, t, 1.3, 1.9, (110, 1550, 860, 150), cta, pen)
    if t > 2.0:
        a = seg(t, 2.0, 2.4)
        text(ctx, "Free delivery  •  Cash on delivery", 540, 1770, 38, INK, family=HAND, alpha=a)
        text(ctx, "*Results may vary. If pregnant or on medication, consult a doctor.", 540, 1850, 28, INK, family="Poppins", bold=False, alpha=a, maxw=980)
    marker(ctx, pen)

SCENES = [("s1", s1), ("s2", s2), ("s3", s3), ("s4", s4), ("s5", s5), ("s6", s6), ("s7", s7)]
ORDER = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "end"]

def build_audio():
    dur = T["end"]; tr = Track(dur); mus = Track(dur)
    # part A: tense lo-fi (0 - 14.1): soft electric-piano minor chords + low pulse + clock tick
    bpm = 84; b = 60 / bpm
    chords = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]]
    t = 0.0; bar = 0
    while t < T["s4"]:
        ch = chords[bar % 4]
        for j, n in enumerate(ch):
            x = sine(note(n), 2.6, 0.3) * np.exp(-np.arange(int(2.6 * SR)) / SR * 1.6)
            mus.add(x, t + j * 0.02, 0.5)
        for e in range(4):
            mus.add(sine(note(ch[0] - 24), 0.5, 0.6) * adsr(int(0.5 * SR), 0.01, 0.4), t + e * b, 0.45)
            mus.add(sfx_tick(), t + e * b + b / 2, 0.25)
        t += 4 * b; bar += 1
    # part B: warm acoustic (14.1 - 30): guitar arpeggios + flute + shaker
    bpm2 = 96; b2 = 60 / bpm2
    chords2 = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]]
    t = T["s4"]; bar = 0
    melody = [76, 74, 72, 74, 76, 79, 76, 74]
    while t < dur - 0.3:
        ch = chords2[bar % 4]
        for e in range(8):
            tt = t + e * b2 / 2
            if tt > dur - 0.3: break
            mus.add(pluck_fast(note(ch[e % 4] if e < 4 else ch[3 - e % 4]), 0.9, 0.995, seed=e, bright=0.45), tt, 0.2)
            mus.add(shaker(0.1, e), tt, 0.08)
        mus.add(pluck_fast(note(ch[0] - 12), 1.5, 0.996, seed=3, bright=0.3), t, 0.35)
        if bar % 2 == 0 and t + 4 * b2 < dur:
            for i in range(2): mus.add(flute(note(melody[(bar * 2 + i) % 8]), b2 * 2), t + i * b2 * 2, 0.35)
        t += 4 * b2; bar += 1
    duck = np.ones_like(mus.buf)
    for k, t0 in VOAT.items():
        i0, i1 = int((t0 - 0.1) * SR), int((t0 + vo_dur(k) + 0.1) * SR); duck[max(0, i0):i1] = 0.5
    from scipy.ndimage import uniform_filter1d
    duck = uniform_filter1d(duck, int(0.15 * SR))
    tr.buf += mus.buf * duck
    n = int(0.6 * SR); e = int(dur * SR); tr.buf[e - n:e] *= np.linspace(1, 0, n); tr.buf[e:] = 0
    # sfx
    for i in range(4): tr.add(sfx_ping(1100 + i * 110, 0.3), 0.55 + i * 0.3 + 0.25, 0.25)
    tr.add(sfx_marker(0.5), 0.0, 0.8)
    tr.add(sfx_whoosh(0.4), 2.2, 0.4)
    tr.add(sfx_marker(1.6, 3), T["s2"], 0.7)
    for i in range(4): tr.add(sfx_ping(1568, 0.4), T["s2"] + 2.0 + i * 0.75, 0.45)
    tr.add(sfx_whoosh(0.4), T["s3"], 0.4); tr.add(sfx_pop(), T["s3"] + 0.6, 0.5)
    tr.add(sfx_marker(2.8, 4), T["s3"] + 1.4, 0.7)
    tr.add(sfx_whoosh(0.5, False), T["s4"], 0.6)
    tr.add(sfx_birds(3.0), T["s4"] + 0.4, 0.6)
    tr.add(sfx_marker(1.5, 5), T["s4"] + 0.35, 0.6); tr.add(sfx_sparkle(), T["s4"] + 1.7, 0.45)
    d = vo_dur("c4")
    for f in (0.02, 0.27, 0.42, 0.55, 0.78): tr.add(sfx_pop(), VOAT["c4"] + d * f + 0.65, 0.4)
    for i in range(3): tr.add(sfx_pop(), T["s5"] + 0.5 + i * 0.35, 0.4)
    tr.add(sfx_clink(), T["s6"] + 0.2, 0.35)
    tr.add(sfx_marker(1.8, 6), T["s7"], 0.5); tr.add(sfx_sparkle(), T["s7"] + 0.2, 0.4)
    for k, t0 in VOAT.items(): tr.add(VO[k], t0, 1.0)
    write_wav(f"{D}/audio.wav", master(tr.buf[:int(dur * SR)]))

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode == "stills":
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]
            for frac in (0.35, 0.85):
                still(f"{D}/still_{name}_{int(frac*10)}.png", lambda c, tt, fn=fn, t0=t0: fn(c, tt, t0 + tt), (t1 - t0) * frac)
    else:
        build_audio(); files = []
        for name, fn in SCENES:
            t0 = T[name]; t1 = T[ORDER[ORDER.index(name) + 1]]; p = f"{D}/{name}.mp4"
            render_scene(p, t1 - t0, lambda c, tl, tg, fn=fn: fn(c, tl, tg), t0); files.append(p); print("rendered", name, flush=True)
        join(files, f"{D}/audio.wav", f"{D}/Candii_Chill_TheFourthCoffee.mp4"); print("done")
