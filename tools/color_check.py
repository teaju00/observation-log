"""관찰일지 색 검사: WCAG 대비 + 색약(Machado 2009, 정도 1.0) 시뮬레이션 뒤 OKLab 거리.
사용: python color_check.py  (아래 TOKENS 를 고쳐 가며 돌림)
"""
import math

def oklch_to_oklab(L, C, h):
    return L, C * math.cos(math.radians(h)), C * math.sin(math.radians(h))

def oklab_to_lin(L, a, b):
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    return (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)

def lin_to_oklab(r, g, b):
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l_, m_, s_ = (math.copysign(abs(x) ** (1 / 3), x) for x in (l, m, s))
    return (0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
            1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
            0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_)

def clamp(x): return min(1.0, max(0.0, x))

def lin(c):
    """'#rrggbb' 또는 (L%, C, h) 튜플 → 선형 sRGB"""
    if isinstance(c, str):
        v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)
    L, C, h = c
    return tuple(clamp(x) for x in oklab_to_lin(*oklch_to_oklab(L / 100, C, h)))

def lum(rgb): return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]

def contrast(a, b):
    la, lb = lum(lin(a)), lum(lin(b))
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)

MACHADO = {
    'protan': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    'deutan': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    'tritan': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
}

def sim(rgb, kind):
    if kind == 'normal': return rgb
    m = MACHADO[kind]
    return tuple(clamp(sum(m[i][j] * rgb[j] for j in range(3))) for i in range(3))

def dist(a, b, kind):
    x, y = lin_to_oklab(*sim(lin(a), kind)), lin_to_oklab(*sim(lin(b), kind))
    return 100 * math.dist(x, y)

THEMES = {
    'light': dict(
        bg=(99.4, .002, 160), surface='#ffffff', fill=(97.2, .004, 160), fill2=(95.4, .005, 160), line=(91, .006, 160),
        ink=(21, .014, 160), ink2=(40, .012, 160), ink3=(53, .01, 160), ink4=(66, .008, 160),
        good=(45, .09, 158), plain=(63, .006, 160), warn=(21, .014, 160)),
    'dark': dict(
        bg=(17, .008, 160), surface=(20.5, .009, 160), fill=(23.5, .01, 160), fill2=(27.5, .01, 160), line=(31, .01, 160),
        ink=(95, .004, 160), ink2=(82, .006, 160), ink3=(68, .008, 160), ink4=(56, .008, 160),
        good=(74, .12, 158), plain=(58, .008, 160), warn=(95, .004, 160)),
}

if __name__ == '__main__':
    bad = 0
    for name, t in THEMES.items():
        print(f'== {name}')
        checks = [
            ('ink / bg', t['ink'], t['bg'], 4.5), ('ink2 / bg', t['ink2'], t['bg'], 4.5),
            ('ink3 / bg', t['ink3'], t['bg'], 4.5), ('ink3 / fill', t['ink3'], t['fill'], 4.5),
            ('ink3 / surface', t['ink3'], t['surface'], 4.5),
            ('ink4 / bg (큰 글자 · 자리표시)', t['ink4'], t['bg'], 3.0),
            ('good 글자 / bg', t['good'], t['bg'], 4.5),
            ('good 표시 / fill', t['good'], t['fill'], 3.0), ('plain 표시 / fill', t['plain'], t['fill'], 3.0),
            ('plain 표시 / fill2(오늘 칸)', t['plain'], t['fill2'], 3.0), ('warn 테두리 / fill', t['warn'], t['fill'], 3.0),
            ('line / surface (칸 경계, 참고)', t['line'], t['surface'], 1.0),
        ]
        if name == 'light':
            checks.append(('흰 글자 / good 단추', '#ffffff', t['good'], 4.5))
        else:
            checks.append(('bg 글자 / good 단추', t['bg'], t['good'], 4.5))
        for label, a, b, need in checks:
            c = contrast(a, b); ok = c >= need; bad += not ok
            print(f"  {'ok ' if ok else 'BAD'} {label:32s} {c:5.2f} (>= {need})")
        for kind in ('normal', 'protan', 'deutan', 'tritan'):
            d = dist(t['good'], t['plain'], kind); ok = d >= 15; bad += not ok
            print(f"  {'ok ' if ok else 'BAD'} 강점-일상 거리 {kind:7s} {d:5.1f} (>= 15)")
    print('문제', bad)
