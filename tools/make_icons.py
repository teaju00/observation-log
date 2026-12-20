# 관찰일지 아이콘: 출석부 세 줄(이름 막대 + 칸 셋). 칠판색 바탕, 흰 표시
import math, sys
from PIL import Image, ImageDraw

def oklch_to_hex(L, C, h):
    a, b = C*math.cos(math.radians(h)), C*math.sin(math.radians(h))
    l_ = L + 0.3963377774*a + 0.2158037573*b
    m_ = L - 0.1055613458*a - 0.0638541728*b
    s_ = L - 0.0894841775*a - 1.2914855480*b
    l, m, s = l_**3, m_**3, s_**3
    r = 4.0767416621*l - 3.3077115913*m + 0.2309699292*s
    g = -1.2684380046*l + 2.6097574011*m - 0.3413193965*s
    bb = -0.0041960863*l - 0.7034186147*m + 1.7076147010*s
    def enc(x):
        x = max(0, min(1, x))
        return round(255*(12.92*x if x <= 0.0031308 else 1.055*x**(1/2.4) - 0.055))
    return '#%02x%02x%02x' % (enc(r), enc(g), enc(bb))

BG = oklch_to_hex(.45, .09, 158)
# 줄마다 칸 셋: 1 = 흰 채움(강점·일상), 0 = 옅은 빈칸, 2 = 속 빈 테두리(지도)
ROWS = [(1, 0, 1), (0, 2, 1), (1, 1, 0)]

def shapes(scale=1.0, size=512):
    """(종류, x, y, w, h, r) 목록. 512 기준 좌표를 scale 로 가운데 기준 축소"""
    out = []
    bar, gap1, cell, gapc, rowgap = 112, 26, 58, 16, 26
    w = bar + gap1 + 3*cell + 2*gapc
    h = 3*cell + 2*rowgap
    x0, y0 = (512 - w)/2, (512 - h)/2
    for i, row in enumerate(ROWS):
        y = y0 + i*(cell + rowgap)
        out.append(('bar', x0, y + cell/2 - 9, bar if i != 2 else bar*0.72, 18, 9))
        for j, st in enumerate(row):
            x = x0 + bar + gap1 + j*(cell + gapc)
            out.append((('faint', 'fill', 'ring')[st], x, y, cell, cell, 14))
    c = 256
    k = size/512
    return [(t, (c + (x - c)*scale)*k, (c + (y - c)*scale)*k, ww*scale*k, hh*scale*k, r*scale*k) for t, x, y, ww, hh, r in out]

def svg():
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="{BG}"/>']
    for t, x, y, w, h, r in shapes():
        f = lambda v: ('%.1f' % v).rstrip('0').rstrip('.')
        if t == 'bar': parts.append(f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(r)}" fill="#fff" fill-opacity=".6"/>')
        elif t == 'faint': parts.append(f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(r)}" fill="#fff" fill-opacity=".16"/>')
        elif t == 'fill': parts.append(f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(r)}" fill="#fff"/>')
        else: parts.append(f'<rect x="{f(x+5)}" y="{f(y+5)}" width="{f(w-10)}" height="{f(h-10)}" rx="{f(r-4)}" fill="none" stroke="#fff" stroke-width="10"/>')
    parts.append('</svg>')
    return ''.join(parts)

def png(size, rounded, scale):
    S = 4  # 4배로 그려 줄여서 가장자리를 매끈하게
    big = size*S
    im = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if rounded: d.rounded_rectangle((0, 0, big-1, big-1), radius=round(112/512*big), fill=BG)
    else: d.rectangle((0, 0, big, big), fill=BG)
    over = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    o = ImageDraw.Draw(over)
    for t, x, y, w, h, r in shapes(scale, big):
        box = (x, y, x + w, y + h)
        if t == 'bar': o.rounded_rectangle(box, radius=r, fill=(255, 255, 255, 153))
        elif t == 'faint': o.rounded_rectangle(box, radius=r, fill=(255, 255, 255, 41))
        elif t == 'fill': o.rounded_rectangle(box, radius=r, fill=(255, 255, 255, 255))
        else:
            sw = 10/512*big*scale
            o.rounded_rectangle(box, radius=r, outline=(255, 255, 255, 255), width=round(sw))  # PIL 테두리는 안쪽으로 그려진다
    im = Image.alpha_composite(im, over)
    return im.resize((size, size), Image.LANCZOS)

out = sys.argv[1]
open(f'{out}/icon.svg', 'w', encoding='utf-8').write(svg())
png(192, True, 1).save(f'{out}/icon-192.png', optimize=True)
png(512, True, 1).save(f'{out}/icon-512.png', optimize=True)
png(512, False, .82).save(f'{out}/icon-maskable-512.png', optimize=True)
png(180, False, .92).save(f'{out}/apple-touch-icon.png', optimize=True)
print(BG)
