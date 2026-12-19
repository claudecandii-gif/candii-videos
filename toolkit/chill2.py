import sys, math, random
sys.path.insert(0, "/home/claude/ads")
from kit import *

D = "/home/claude/ads/d2/chill"
B = [("b1", 0.0, "7:00 AM"), ("b2", 3.4, "7:30 AM"), ("b3", 6.2, "8:00 AM"), ("b4", 10.2, "10:00 AM"), ("b5", 13.0, "1:00 PM"),
     ("b6", 15.8, "4:00 PM"), ("b7", 18.8, "7:00 PM"), ("b8", 21.6, "10:30 PM"), ("b9", 24.4, None)]
END = 30.0
ROHAN = dict(skin="#A06A48", hair="#121212", hair_style="short", top="#9AA5B1", top_style="tee", bottom="#2E3440", extras={"glasses"})
ROHAN_DAY = dict(ROHAN, top="#6FA8DC", top_style="shirt", bottom="#2F3E55")
ROHAN_EVE = dict(ROHAN, top="#2F6FD6", top_style="tee", bottom="#3B3B44")
PRIYA = dict(skin="#B98262", hair="#141414", hair_style="bob", top="#13838F", top_style="kurta", bottom="#F1E6D6", extras={"earrings", "bindi"}, pattern="#0D5E66")
BLUE, NAVY = "#2F6FD6", "#14254A"

def time_pill(ctx, t, label, dark=False):
    k = back_out(seg(t, 0.15, 0.5))
    if k <= 0 or not label: return
    ctx.save(); ctx.translate(60, 110); ctx.scale(k, k)
    font(ctx, "Montserrat", 58, True); w = text_w(ctx, label) + 140
    rrect(ctx, 0, -60, w, 110, 55); setc(ctx, "#FFFFFF" if not dark else "#1C2340", 0.95); ctx.fill()
    ctx.arc(60, -5, 30, 0, 6.3); setc(ctx, BLUE); ctx.set_line_width(6); ctx.stroke()
    ctx.move_to(60, -5); ctx.line_to(60, -24); ctx.move_to(60, -5); ctx.line_to(74, 4); ctx.stroke()
    text(ctx, label, 105, 16, 58, NAVY if not dark else "#FFFFFF", family="Montserrat", align="left")
    ctx.restore()
    # day progress dots
    idx = [b[2] for b in B].index(label)
    for i in range(8):
        ctx.arc(700 + i * 42, 105, 11 if i == idx else 8, 0, 6.3)
        setc(ctx, BLUE if i <= idx else ("#FFFFFF" if not dark else "#55608A"), 0.9); ctx.fill()

def swipe_in(ctx, t, color=BLUE):
    k = ease_in(seg(t, 0, 0.3))
    if k < 1:
        ctx.rectangle(1080 * k, 0, 1080, 1920); setc(ctx, color); ctx.fill()

def window(ctx, x, y, w, h, sky):
    rrect(ctx, x, y, w, h, 20); ctx.set_source(lin_grad(0, y, 0, y + h, sky)); ctx.fill()
    rrect(ctx, x, y, w, h, 20); setc(ctx, "#FFFFFF"); ctx.set_line_width(18); ctx.stroke()
    ctx.move_to(x + w / 2, y); ctx.line_to(x + w / 2, y + h); ctx.move_to(x, y + h / 2); ctx.line_to(x + w, y + h / 2); ctx.set_line_width(10); ctx.stroke()

def capsule(ctx, x, y, s=1.0, rot=-0.5):
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s)
    rrect(ctx, -30, -12, 60, 24, 12); setc(ctx, "#FFFFFF"); ctx.fill()
    ctx.save(); ctx.rectangle(-30, -12, 30, 24); ctx.clip(); rrect(ctx, -30, -12, 60, 24, 12); setc(ctx, BLUE); ctx.fill(); ctx.restore()
    rrect(ctx, -30, -12, 60, 24, 12); setc(ctx, NAVY); ctx.set_line_width(2); ctx.stroke(); ctx.restore()

def b1(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#FDE7D3"), (1, "#F6C9A8")])); ctx.paint()
    window(ctx, 640, 200, 360, 420, [(0, "#FFD89A"), (1, "#FFB37A")])
    rrect(ctx, 40, 1180, 1000, 140, 40); setc(ctx, "#8C5A3C"); ctx.fill()  # headboard
    pts = draw_person(ctx, ROHAN, 330, 2050, 1.0, dict(arms=(20, -60, 40, -100), eyes=(0.6, 0.7), mouth="flat", brows="worried",
                                                         blink=max(0.4 if t < 1 else 0, blink_at(tg, 31))))
    ctx.move_to(-20, 1500); ctx.curve_to(300, 1400, 700, 1460, 1100, 1420); ctx.line_to(1100, 1920); ctx.line_to(-20, 1920); ctx.close_path()
    setc(ctx, "#F4F1EA"); ctx.fill_preserve(); setc(ctx, "#D9D2C3"); ctx.set_line_width(6); ctx.stroke()
    hx, hy = pts["hand_R"]
    flip = ease_io(seg(t, 2.5, 3.0))
    ctx.save(); ctx.translate(hx + 10, hy - 50); ctx.scale(1, 1 - 2 * flip if flip < 0.5 else 2 * flip - 1)
    rrect(ctx, -55, -100, 110, 200, 18); setc(ctx, "#1A1A1A" if flip < 0.5 else "#3A3A3A"); ctx.fill()
    if flip < 0.5:
        rrect(ctx, -46, -88, 92, 176, 12); setc(ctx, "#E9F1FF"); ctx.fill()
    ctx.restore()
    n = min(14, int(seg(t, 0.3, 2.0) * 14) + (1 if t > 0.3 else 0))
    if flip < 0.5:
        for i in range(min(n, 6)):
            y = 1380 - i * 78; cx0 = 610
            rrect(ctx, cx0, y, 420, 64, 18); setc(ctx, "#FFFFFF", 0.95); ctx.fill()
            ctx.arc(cx0 + 35, y + 32, 16, 0, 6.3); setc(ctx, ["#E5484D", BLUE, "#F59E0B", "#22A06B"][i % 4]); ctx.fill()
            rrect(ctx, cx0 + 65, y + 18, 260 - (i % 3) * 40, 12, 6); setc(ctx, "#C9D3E3"); ctx.fill()
            rrect(ctx, cx0 + 65, y + 38, 180, 10, 5); setc(ctx, "#E1E7F0"); ctx.fill()
        ctx.arc(hx + 60, hy - 150, 40, 0, 6.3); setc(ctx, "#E5484D"); ctx.fill()
        text(ctx, str(n), hx + 60, hy - 135, 40, "#FFFFFF", family="Montserrat")
    time_pill(ctx, t, "7:00 AM")
    a = seg(t, 0.8, 1.2)
    rrect(ctx, 60, 1560, 960, 170, 36); setc(ctx, NAVY, 0.85 * a); ctx.fill()
    text(ctx, "Your day starts", 540, 1630, 62, "#FFFFFF", family="Montserrat", alpha=a)
    text(ctx, "before you do.", 540, 1705, 62, "#9EC5FF", family="Montserrat", alpha=a)

def b2(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#FFF3E2"), (1, "#FAD9B5")])); ctx.paint()
    sunr = ease_out(seg(t, 0, 2.5))
    window(ctx, 190, 220, 700, 900, [(0, "#9FD3FF"), (0.6, "#FFE1A8"), (1, "#FFC27A")])
    ctx.save(); rrect(ctx, 199, 229, 682, 882, 14); ctx.clip()
    ctx.arc(540, 1000 - 300 * sunr, 120, 0, 6.3); setc(ctx, "#FFD35A"); ctx.fill()
    for i in range(6):
        ctx.rectangle(200 + i * 120, 950 - 40 * (i % 3), 90, 200); setc(ctx, "#E9B98A"); ctx.fill()
    ctx.restore()
    st = ease_out(seg(t, 0.2, 0.9))
    draw_person(ctx, ROHAN, 540, 2080, 1.05, dict(arms=(lerp(5, 168, st), lerp(0, 8, st), lerp(5, 168, st), lerp(0, 8, st)),
                                                  eyes=(0, 0), mouth="smile", blink=1 if 0.6 < t < 1.8 else blink_at(tg, 31), squash=1 + 0.02 * st))
    rrect(ctx, 760, 1130, 60, 95, 10); setc(ctx, "#CFE8FF", 0.9); ctx.fill_preserve(); setc(ctx, "#7FA9D6"); ctx.set_line_width(4); ctx.stroke()
    rrect(ctx, 766, 1160, 48, 60, 6); setc(ctx, "#9CCBF5", 0.8); ctx.fill()
    time_pill(ctx, t, "7:30 AM"); swipe_in(ctx, t, "#FAD9B5")

def b3(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#EAF4FF"), (1, "#CFE3FA")])); ctx.paint()
    take = ease_out(seg(t, 0.5, 1.1))
    pts = draw_person(ctx, ROHAN_DAY, 330, 2000, 1.0, dict(arms=(6, -4, lerp(20, 120, take), lerp(-40, -110, take)), eyes=(0.6, -0.2),
                                                           mouth="smile", blink=blink_at(tg, 31)))
    rrect(ctx, -20, 1380, 1120, 60, 16); setc(ctx, "#C68B59"); ctx.fill()
    ctx.rectangle(0, 1440, 1080, 480); setc(ctx, "#A9744A"); ctx.fill()
    ellipse(ctx, 330, 1370, 170, 40); setc(ctx, "#FFFFFF"); ctx.fill()
    ellipse(ctx, 330, 1360, 130, 30); setc(ctx, "#F2C94C"); ctx.fill()
    rnd = random.Random(2)
    for _ in range(14):
        ellipse(ctx, 330 + rnd.uniform(-100, 100), 1360 + rnd.uniform(-18, 18), 7, 7); setc(ctx, "#5BAA3C"); ctx.fill()
    ctx.move_to(420, 1350); ctx.line_to(460, 1330); setc(ctx, "#C0C0C0"); ctx.set_line_width(10); ctx.stroke()
    rrect(ctx, 560, 1260, 70, 120, 10); setc(ctx, "#CFE8FF", 0.85); ctx.fill_preserve(); setc(ctx, "#7FA9D6"); ctx.set_line_width(4); ctx.stroke()
    draw_product(ctx, "chill", 820, 1215, 360, glow="#BFD7FF")
    hx, hy = pts["hand_R"]
    if take > 0.4: capsule(ctx, hx + 10, hy - 30, 1.3)
    items = ["Ashwagandha KSM-66", "L-Theanine", "Tyrosine", "Vitamins B6 & B12", "No caffeine"]
    for i, lab in enumerate(items):
        k = back_out(seg(t, 1.1 + i * 0.45, 1.4 + i * 0.45))
        if k <= 0: continue
        y = 300 + i * 120
        ctx.save(); ctx.translate(560, y); ctx.scale(k, k)
        font(ctx, "Montserrat", 42, True); w = text_w(ctx, lab) + 110
        rrect(ctx, -w / 2, -45, w, 90, 45); setc(ctx, BLUE if i < 4 else NAVY); ctx.fill()
        ctx.arc(-w / 2 + 45, 0, 18, 0, 6.3); setc(ctx, "#FFFFFF"); ctx.fill()
        ctx.move_to(-w / 2 + 36, 0); ctx.line_to(-w / 2 + 43, 8); ctx.line_to(-w / 2 + 55, -8); setc(ctx, BLUE); ctx.set_line_width(4); ctx.stroke()
        text(ctx, lab, -w / 2 + 75, 15, 42, "#FFFFFF", family="Montserrat", align="left")
        ctx.restore()
    time_pill(ctx, t, "8:00 AM"); swipe_in(ctx, t, "#CFE3FA")

def b4(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#F4F7FB"), (1, "#DDE6F2")])); ctx.paint()
    rrect(ctx, 90, 330, 900, 640, 30); setc(ctx, "#1E2433"); ctx.fill()
    rrect(ctx, 115, 355, 850, 520, 16); setc(ctx, "#2A3245"); ctx.fill()
    cols = ["#F6B99A", "#C9B6E4", "#A7D7C5", "#FFD58A"]
    for i in range(4):
        x, y = 125 + (i % 2) * 420, 365 + (i // 2) * 255
        rrect(ctx, x, y, 410, 245, 12); setc(ctx, "#3B455C"); ctx.fill()
        ctx.arc(x + 205, y + 105, 55, 0, 6.3); setc(ctx, cols[i]); ctx.fill()
        rrect(ctx, x + 130, y + 165, 150, 80, 40); setc(ctx, cols[i]); ctx.fill()
    rrect(ctx, 420, 895, 240, 56, 28); setc(ctx, "#22A06B" if t > 2.0 else "#E5484D"); ctx.fill()
    text(ctx, "Unmute" if t < 2.0 else "Speaking", 540, 934, 32, "#FFFFFF", family="Montserrat")
    draw_person(ctx, ROHAN_DAY, 540, 2250, 1.15, dict(arms=(20, -40, 20, -40), eyes=(0, -0.4),
                                                       mouth="flat" if t < 2 else "smile", blink=1 if 0.5 < t < 1.6 else blink_at(tg, 31),
                                                       talk=0.4 * abs(math.sin(t * 9)) if t > 2.1 else 0))
    br = seg(t, 0.4, 1.8)
    for i in range(3):
        r = 120 + i * 60 + 120 * br
        ctx.arc(540, 1250, r, 0, 6.3); setc(ctx, BLUE, 0.35 * (1 - br)); ctx.set_line_width(8); ctx.stroke()
    time_pill(ctx, t, "10:00 AM"); swipe_in(ctx, t, "#DDE6F2")

def b5(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#FFF9EC"), (1, "#F3E6C9")])); ctx.paint()
    notes = ["Reply to client", "Finish report", "Review designs", "Plan sprint"]
    for i, lab in enumerate(notes):
        x, y = 140 + (i % 2) * 420, 230 + (i // 2) * 300
        ctx.save(); ctx.translate(x + 180, y + 140); ctx.rotate(math.radians(-3 + i * 2))
        rrect(ctx, -180, -140, 360, 280, 10); setc(ctx, ["#FFE58A", "#BDE4FF", "#FFC9D6", "#C9F2C7"][i]); ctx.fill()
        text(ctx, lab, 0, -10, 42, NAVY, family="Comic Relief", maxw=300)
        ts = 0.5 + i * 0.5
        if t > ts:
            k = back_out(seg(t, ts, ts + 0.25)) * 1.3
            ctx.move_to(-40 * k, 70); ctx.line_to(-10 * k, 100); ctx.line_to(50 * k, 40); setc(ctx, "#22A06B"); ctx.set_line_width(14)
            ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()
        ctx.restore()
    draw_person(ctx, ROHAN_DAY, 540, 2060, 1.1, dict(arms=(40, -100, 40, -100), eyes=(0, 0.5), mouth="smile", brows="neutral", blink=blink_at(tg, 31)))
    rrect(ctx, -20, 1570, 1120, 400, 0); setc(ctx, "#B88457"); ctx.fill()
    rrect(ctx, 300, 1480, 480, 110, 14); setc(ctx, "#2A3245"); ctx.fill()
    for r in range(3):
        for c in range(10):
            on = (int(t * 12) + r * 3 + c) % 7 == 0
            rrect(ctx, 320 + c * 46, 1495 + r * 32, 38, 24, 5); setc(ctx, "#9EC5FF" if on else "#4A5570"); ctx.fill()
    time_pill(ctx, t, "1:00 PM"); swipe_in(ctx, t, "#F3E6C9")

def chai(ctx, x, y, steam_t):
    ctx.move_to(x - 32, y - 60); ctx.line_to(x - 24, y + 40); ctx.line_to(x + 24, y + 40); ctx.line_to(x + 32, y - 60); ctx.close_path()
    setc(ctx, "#FFFFFF", 0.6); ctx.fill_preserve(); setc(ctx, "#AAB4C3"); ctx.set_line_width(4); ctx.stroke()
    ctx.move_to(x - 30, y - 30); ctx.line_to(x - 25, y + 38); ctx.line_to(x + 25, y + 38); ctx.line_to(x + 30, y - 30); ctx.close_path()
    setc(ctx, "#C68A4E"); ctx.fill()
    for i in range(2):
        ctx.move_to(x - 10 + i * 20, y - 75)
        for j in range(1, 5): ctx.line_to(x - 10 + i * 20 + 8 * math.sin(j + steam_t * 5 + i), y - 75 - j * 18)
        setc(ctx, "#B8C2D0", 0.8); ctx.set_line_width(5); ctx.stroke()

def b6(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#FFF0E0"), (1, "#F8D8B8")])); ctx.paint()
    window(ctx, 140, 220, 800, 520, [(0, "#FFD7A0"), (1, "#FFB98A")])
    laugh = 0.5 + 0.5 * math.sin(t * 12)
    p1 = draw_person(ctx, ROHAN_DAY, 330, 2000, 1.0, dict(arms=(6, -4, 60, -110), eyes=(1, 0), mouth="laugh" if t > 1.2 else "smile",
                                                          talk=laugh * 0.5 if t > 1.2 else 0, blink=blink_at(tg, 31)))
    p2 = draw_person(ctx, PRIYA, 760, 2000, 0.97, dict(arms=(60, -110, 6, -4), eyes=(-1, 0), mouth="laugh" if t > 1.2 else "smile",
                                                       talk=laugh * 0.4 if t > 1.2 else 0, blink=blink_at(tg, 33)))
    chai(ctx, p1["hand_R"][0] + 10, p1["hand_R"][1] - 40, t); chai(ctx, p2["hand_L"][0] - 10, p2["hand_L"][1] - 40, t + 1)
    k = back_out(seg(t, 0.3, 0.6))
    if k > 0:
        ctx.save(); ctx.translate(540, 860); ctx.scale(k, k)
        rrect(ctx, -60, -70, 120, 140, 16); setc(ctx, "#5B3A29"); ctx.fill()
        ctx.arc(70, 0, 34, -1.5, 1.5); setc(ctx, "#5B3A29"); ctx.set_line_width(14); ctx.stroke()
        text(ctx, "4th?", 0, 20, 44, "#FFFFFF", family="Montserrat")
        x = seg(t, 0.8, 1.1)
        if x > 0:
            ctx.move_to(-90, -90); ctx.line_to(-90 + 200 * x, -90 + 200 * x); setc(ctx, "#E5484D"); ctx.set_line_width(14); ctx.stroke()
        ctx.restore()
    time_pill(ctx, t, "4:00 PM"); swipe_in(ctx, t, "#F8D8B8")

def b7(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#3A2A6B"), (0.5, "#F26B5B"), (1, "#FFB36B")])); ctx.paint()
    ctx.arc(540, 1050, 160, 0, 6.3); setc(ctx, "#FFD27A", 0.95); ctx.fill()
    off = t * 60
    for layer, (c, hgt, sp) in enumerate([("#5B3A6E", 380, 0.4), ("#3B2550", 300, 0.8)]):
        for i in range(-1, 12):
            x = (i * 130 - off * sp) % 1560 - 240; h = hgt + 120 * math.sin(i * 1.7 + layer)
            ctx.rectangle(x, 1350 - h, 110, h + 600); setc(ctx, c); ctx.fill()
    ctx.rectangle(0, 1560, 1080, 400); setc(ctx, "#2A1C3A"); ctx.fill()
    for i in range(8):
        x = (i * 200 - t * 220) % 1400 - 150
        ctx.rectangle(x, 1640, 100, 12); setc(ctx, "#FFD27A", 0.6); ctx.fill()
    bob = 10 * abs(math.sin(t * 6))
    draw_person(ctx, ROHAN_EVE, 520, 1620 - bob, 0.85, dict(arms=(20 + 15 * math.sin(t * 6), -10, 20 - 15 * math.sin(t * 6), -10),
                                                             lean=2 * math.sin(t * 6), eyes=(1, -0.2), mouth="smile", blink=blink_at(tg, 31)))
    time_pill(ctx, t, "7:00 PM"); swipe_in(ctx, t, "#F26B5B")

def b8(ctx, t, tg):
    dark = ease_io(seg(t, 0.6, 1.2))
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, mix("#FDE7D3", "#121A33", dark)), (1, mix("#F6C9A8", "#0B1022", dark))])); ctx.paint()
    window(ctx, 640, 240, 360, 460, [(0, mix("#FFD89A", "#1B2550", dark)), (1, mix("#FFB37A", "#0E1534", dark))])
    if dark > 0.5:
        ctx.arc(860, 380, 60, 0, 6.3); setc(ctx, "#FFF3C4", dark); ctx.fill()
        ctx.arc(890, 360, 55, 0, 6.3); setc(ctx, mix("#1B2550", "#1B2550", 0)); ctx.fill()
        for i in range(6): sparkle(ctx, 680 + i * 50, 300 + (i % 3) * 120, 8 + 3 * math.sin(t * 3 + i), dark, "#FFFFFF")
    rrect(ctx, 40, 1180, 1000, 140, 40); setc(ctx, mix("#8C5A3C", "#2B1D16", dark)); ctx.fill()
    ellipse(ctx, 210, 1420, 160, 75); setc(ctx, mix("#FFFFFF", "#7F8AB0", dark)); ctx.fill()
    ctx.save(); ctx.translate(250, 1350); ctx.rotate(-0.35)
    sk = mix("#A06A48", "#5A4A6A", dark * 0.5)
    ellipse(ctx, 0, 0, 78, 88); setc(ctx, sk); ctx.fill_preserve(); setc(ctx, "#2A1A12"); ctx.set_line_width(5); ctx.stroke()
    ctx.move_to(-80, -10); ctx.curve_to(-90, -100, 60, -120, 82, -20); ctx.curve_to(40, -70, -30, -60, -80, -10); setc(ctx, "#121212"); ctx.fill()
    for sx in (-1, 1):
        ctx.arc(sx * 30, 5, 16, 0.2, math.pi - 0.2); setc(ctx, "#1A1A1A"); ctx.set_line_width(5); ctx.stroke()
    ctx.arc(0, 40, 18, 0.3, math.pi - 0.3); ctx.stroke()
    ctx.restore()
    ctx.move_to(330, 1350); ctx.curve_to(600, 1330, 900, 1360, 1100, 1370); ctx.line_to(1100, 1920); ctx.line_to(300, 1920); ctx.close_path()
    setc(ctx, mix("#F4F1EA", "#2E3A66", dark)); ctx.fill()
    rrect(ctx, 760, 1600, 260, 200, 14); setc(ctx, mix("#8C5A3C", "#2B1D16", dark)); ctx.fill()
    rrect(ctx, 820, 1570, 130, 40, 8); setc(ctx, "#111"); ctx.fill()
    for sx in (-1, 1): ctx.arc(890 + sx * 26, 1555, 18, 0, 6.3)
    setc(ctx, "#B8860B"); ctx.set_line_width(5); ctx.stroke()
    lamp = 1 - dark
    ctx.arc(980, 1500, 60, math.pi, 0); setc(ctx, mix("#FFE9A8", "#3A3A55", dark)); ctx.fill()
    if lamp > 0: ctx.set_source(rad_grad(980, 1520, 10, 400, [(0, col("#FFE9A8", 0.5 * lamp)), (1, col("#FFE9A8", 0))])); ctx.paint()
    if dark > 0.7:
        for i, s in enumerate("z z z"):
            if s == " ": continue
            a = seg(t, 1.3 + i * 0.25, 1.6 + i * 0.25)
            text(ctx, "z", 360 + i * 35, 1220 - i * 50 - 20 * math.sin(t * 2 + i), 60 + i * 10, "#9EC5FF", family="Montserrat", alpha=a)
    time_pill(ctx, t, "10:30 PM", dark=dark > 0.5); swipe_in(ctx, t, "#121A33")

def b9(ctx, t, tg):
    ctx.set_source(lin_grad(0, 0, 0, 1920, [(0, "#EAF2FF"), (1, "#BFD6F8")])); ctx.paint()
    ctx.set_source(rad_grad(540, 1060, 40, 700, [(0, col("#FFFFFF", 0.9)), (1, col("#FFFFFF", 0))])); ctx.paint()
    a1 = seg(t, 0.1, 0.5); a2 = seg(t, 0.7, 1.1)
    text(ctx, "Calm isn't a mood.", 540, 230, 76, NAVY, family="Montserrat", alpha=a1)
    text(ctx, "It's a routine.", 540, 330, 76, BLUE, family="Montserrat", alpha=a2)
    k = back_out(seg(t, 1.0, 1.5))
    draw_product(ctx, "chill", 540, 1000, 640 * k * (1 + 0.03 * t / 5.6), a=clamp(k * 1.5), glow="#FFFFFF")
    a3 = seg(t, 1.4, 1.8)
    text(ctx, "Candii Chill  •  Relax, Restore, Unwind", 540, 470, 40, NAVY, family="Montserrat", alpha=a3)
    rrect(ctx, 60, 1370, 960, 120, 30); setc(ctx, "#FFFFFF", 0.85 * a3); ctx.fill()
    text(ctx, "Ashwagandha KSM-66  •  L-Theanine  •  Tyrosine", 540, 1418, 34, NAVY, family="Montserrat", alpha=a3)
    text(ctx, "Vitamins B6 & B12  •  No caffeine", 540, 1466, 34, NAVY, family="Montserrat", bold=False, alpha=a3)
    kb = back_out(seg(t, 1.9, 2.3))
    if kb > 0:
        ctx.save(); ctx.translate(540, 1610); ctx.scale(kb * (1 + 0.03 * math.sin(t * 6)), kb)
        rrect(ctx, -420, -70, 840, 140, 70); setc(ctx, BLUE); ctx.fill()
        text(ctx, "Order today at getcandii.in", 0, 18, 50, "#FFFFFF", family="Montserrat"); ctx.restore()
    a4 = seg(t, 2.3, 2.7)
    text(ctx, "Free delivery  •  Cash on delivery", 540, 1745, 38, NAVY, family="Montserrat", bold=False, alpha=a4)
    text(ctx, "*Results may vary. If pregnant or on medication, consult a doctor.", 540, 1840, 28, NAVY, family="Montserrat", bold=False, alpha=a4, maxw=980)
    swipe_in(ctx, t, "#BFD6F8")

FN = dict(b1=b1, b2=b2, b3=b3, b4=b4, b5=b5, b6=b6, b7=b7, b8=b8, b9=b9)

def build_audio():
    tr = Track(END); mus = Track(END)
    def rh(f, d):
        tt = np.arange(int(d * SR)) / SR
        return ((np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt)) * np.exp(-tt * 1.5) * 0.3).astype(np.float32)
    bpm = 80; b = 60 / bpm
    prog = [[60, 64, 67, 71], [57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65]]
    t = 0.0; bar = 0
    snare = lambda: (highpass(noise(0.16, 4), 1500) * np.exp(-np.arange(int(0.16 * SR)) / SR * 25) * 0.4).astype(np.float32)
    while t < END - 0.5:
        ch = prog[bar % 4]; night = B[7][1] <= t < B[8][1]
        for j, n in enumerate(ch): mus.add(rh(note(n), 4 * b), t + j * 0.02, 0.4)
        mus.add(sine(note(ch[0] - 24), 4 * b, 0.35) * adsr(int(4 * b * SR), 0.05, 0.5), t, 0.5)
        if not night:
            for e in range(8):
                tt = t + e * b / 2
                if e in (0, 5): mus.add(kick(), tt, 0.45)
                if e in (2, 6): mus.add(snare(), tt, 0.3)
                mus.add(hat(0.04, e), tt, 0.1)
        if bar % 2 == 1 and not night:
            for i, n in enumerate([ch[3] + 12, ch[2] + 12]): mus.add(flute(note(n), b * 1.8), t + i * b * 2, 0.25)
        t += 4 * b; bar += 1
    tr.buf += mus.buf
    n = int(0.8 * SR); e = int(END * SR); tr.buf[e - n:e] *= np.linspace(1, 0, n); tr.buf[e:] = 0
    for i in range(14): tr.add(sfx_ping(1500 + (i % 3) * 200, 0.25), 0.3 + i * 0.12, 0.22)
    tr.add(sfx_whoosh(0.35, False), 2.5, 0.4)
    for s, _, _ in B[1:]:
        st = dict((x[0], x[1]) for x in B)[s]; tr.add(sfx_whoosh(0.35), st - 0.05, 0.4)
    tr.add(sfx_birds(2.6), B[1][1] + 0.1, 0.7)
    tr.add(sfx_clink(), B[2][1] + 0.9, 0.3); tr.add(sfx_sparkle(), B[2][1] + 0.2, 0.3)
    for i in range(5): tr.add(sfx_pop(), B[2][1] + 1.1 + i * 0.45, 0.35)
    tr.add(sfx_chime(), B[3][1] + 0.2, 0.3); tr.add(sfx_ping(880, 0.4), B[3][1] + 2.0, 0.3)
    for i in range(20): tr.add(sfx_tick(), B[4][1] + 0.3 + i * 0.12, 0.25)
    for i in range(4): tr.add(sfx_pop(), B[4][1] + 0.5 + i * 0.5, 0.35)
    tr.add(lowpass(noise(1.0, 8), 1500) * np.sin(np.pi * np.arange(int(SR)) / SR) * 0.3, B[5][1] + 0.2, 0.6)
    tr.add(sfx_clink(), B[5][1] + 1.6, 0.3)
    tr.add(sfx_hum(2.8), B[6][1], 0.6)
    tt = np.arange(int(2.8 * SR)) / SR
    crick = (np.sin(2 * np.pi * 4200 * tt) * (np.sin(2 * np.pi * 30 * tt) > 0.6) * (np.sin(2 * np.pi * 1.2 * tt) > 0) * 0.05).astype(np.float32)
    tr.add(crick, B[7][1] + 0.6, 1.0); tr.add(sfx_tick(), B[7][1] + 0.6, 0.6)
    tr.add(sfx_sparkle(1.0), B[8][1] + 1.0, 0.45)
    write_wav(f"{D}/audio.wav", master(tr.buf[:int(END * SR)]))

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    for i, (name, t0, _) in enumerate(B):
        t1 = B[i + 1][1] if i + 1 < len(B) else END
        fn = FN[name]
        if mode == "stills":
            still(f"{D}/still_{name}.png", lambda c, tt, fn=fn, t0=t0: fn(c, tt, t0 + tt), (t1 - t0) * 0.8)
    if mode != "stills":
        build_audio(); files = []
        for i, (name, t0, _) in enumerate(B):
            t1 = B[i + 1][1] if i + 1 < len(B) else END; p = f"{D}/{name}.mp4"
            render_scene(p, t1 - t0, lambda c, tl, tg, fn=FN[name]: fn(c, tl, tg), t0); files.append(p); print("rendered", name, flush=True)
        join(files, f"{D}/audio.wav", f"{D}/Candii_Chill_CalmDayHourByHour.mp4"); print("done")
