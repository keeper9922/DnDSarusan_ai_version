"""Упрощённая векторная карта Сарусана из растрового наброска.

Запуск (нужны pillow, numpy, opencv-python-headless):
    python scripts/vectorize-map.py scripts/source-map/sketch.webp public/map/sarusan.svg

Суша выделяется по цвету (R заметно больше B), лёд — по яркости.
Контуры упрощаются и сглаживаются, озёра становятся «дырками» в суше.
"""
import sys

import cv2
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
img = np.asarray(Image.open(SRC).convert('RGB')).astype(np.int16)
H, W = img.shape[:2]
r, g, b = img[..., 0], img[..., 1], img[..., 2]

land = ((r - b) > 4).astype(np.uint8) * 255
ice = (((r + g + b) / 3 > 170) & (b >= r)).astype(np.uint8) * 255
ice[int(H * 0.15):, :] = 0  # лёд только у северного края

# Сглаживание масок: убираем шум и зубчатые края нарисованного берега
k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
land = cv2.morphologyEx(land, cv2.MORPH_CLOSE, k)
land = cv2.morphologyEx(land, cv2.MORPH_OPEN, k)
land = cv2.GaussianBlur(land, (0, 0), 3)
land = (land > 127).astype(np.uint8) * 255
ice = cv2.morphologyEx(ice, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
ice = cv2.GaussianBlur(ice, (0, 0), 4)
ice = (ice > 127).astype(np.uint8) * 255


def chaikin(pts, rounds=2):
    for _ in range(rounds):
        nxt = np.roll(pts, -1, axis=0)
        q = 0.75 * pts + 0.25 * nxt
        rr = 0.25 * pts + 0.75 * nxt
        pts = np.empty((len(pts) * 2, 2))
        pts[0::2], pts[1::2] = q, rr
    return pts


def path_d(cnt, eps):
    approx = cv2.approxPolyDP(cnt, eps, True).reshape(-1, 2).astype(float)
    if len(approx) < 3:
        return ''
    pts = chaikin(approx)
    return 'M' + ' '.join(f'{x:.1f},{y:.1f}' for x, y in pts) + 'Z'


RGB8 = img.astype(np.uint8)


def mean_color(cnt, shape):
    m = np.zeros(shape, np.uint8)
    cv2.drawContours(m, [cnt], -1, 255, -1)
    return cv2.mean(RGB8, mask=m)[:3]


def is_lake(cnt):
    """Настоящее озеро — светлая голубая вода, а не тёмный значок замка или башни."""
    m = np.zeros(land.shape, np.uint8)
    cv2.drawContours(m, [cnt], -1, 255, -1)
    px = RGB8[m > 0].astype(int)
    rr, gg, bb = px.mean(0)
    texture = px.mean(1).std()  # у нарисованных замков пёстрая текстура, у воды — ровный цвет
    return (rr + gg + bb) / 3 > 95 and bb - rr > 2 and texture < 24


def regions(mask, min_area, min_hole, check_holes=True):
    contours, hier = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    if hier is None:
        return out
    hier = hier[0]
    for i, cnt in enumerate(contours):
        if hier[i][3] != -1:
            continue  # дырка, обрабатывается с родителем
        area = cv2.contourArea(cnt)
        if area < min_area:
            continue
        mean = mean_color(cnt, mask.shape)
        # Мелкие «острова» не песочного цвета — это корабли и значки на воде
        if check_holes and area < 3000 and mean[0] - mean[2] < 25:
            continue
        d = path_d(cnt, 1.6)
        child = hier[i][2]
        while child != -1:
            hole = contours[child]
            if cv2.contourArea(hole) >= min_hole and (not check_holes or is_lake(hole)):
                d += path_d(hole, 1.6)
            child = hier[child][0]
        x, y, w, h = cv2.boundingRect(cnt)
        out.append({'d': d, 'area': area, 'box': (x, y, w, h), 'mean': mean})
    return out


lands = regions(land, 60, 400)
ices = regions(ice, 2000, 10**9, check_holes=False)


def fill_for(mean):
    rr, gg, bb = mean
    if rr - bb < 25:
        return 'rock'  # серые горные земли (Брок)
    if gg >= rr * 0.99:
        return 'forest'  # зелёные (Локсон)
    return 'sand'


groups = {'sand': [], 'forest': [], 'rock': []}
for reg in lands:
    groups[fill_for(reg['mean'])].append(reg['d'])

# Горы: условные значки в местах гор с наброска (координаты исходного изображения)
mountains = [
    (610, 360, 1.3), (690, 340, 1.5), (740, 380, 1.1), (1210, 510, 1.2), (1245, 520, 1.0),
    (1180, 665, 1.1), (1235, 650, 1.3), (1290, 740, 1.2), (1320, 765, 1.0), (1205, 870, 1.2), (1250, 880, 1.0),
    (400, 690, 0.9), (595, 830, 0.8), (515, 920, 1.1), (470, 940, 0.9), (240, 950, 1.0), (275, 965, 0.8),
    (300, 1120, 1.0), (350, 1120, 0.9), (415, 1110, 0.8),
    (1010, 1240, 1.0), (1070, 1255, 0.9), (1180, 1200, 1.7), (1290, 1235, 1.1), (1340, 1260, 1.2),
    (1370, 1160, 1.5), (1430, 1200, 1.0), (1420, 1260, 0.9), (1110, 1300, 0.8),
]

svg = [
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">',
    '  <!-- Сарусан: упрощённая векторная карта по первому наброску. Координаты совпадают с наброском 2000×1500. -->',
    '  <defs>',
    '    <radialGradient id="sea" cx="50%" cy="45%" r="75%">',
    '      <stop offset="0" stop-color="#2b4a5c"/><stop offset="1" stop-color="#14232e"/>',
    '    </radialGradient>',
    '    <filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="10"/></filter>',
    '    <g id="mtn">',
    '      <path d="M-22 10 L-4 -16 L4 -6 L10 -14 L24 10 Z" fill="#8a7458"/>',
    '      <path d="M-4 -16 L4 -6 L-2 10 L-22 10 Z" fill="#a89070"/>',
    '      <path d="M-4 -16 L-9 -9 L-5 -10 L-3 -7 L1 -10 Z" fill="#efe6d4"/>',
    '    </g>',
    '  </defs>',
    f'  <rect width="{W}" height="{H}" fill="url(#sea)"/>',
]

all_land = ' '.join(d for v in groups.values() for d in v)
# Мелководье: размытый светлый ореол вокруг берегов
svg.append(f'  <path d="{all_land}" fill="none" stroke="#6f9aa5" stroke-width="34" stroke-opacity="0.45" '
           f'stroke-linejoin="round" filter="url(#soft)"/>')
svg.append(f'  <path d="{all_land}" fill="none" stroke="#9cc0c6" stroke-width="10" stroke-opacity="0.35" '
           f'stroke-linejoin="round"/>')

fills = {'sand': '#cdb57e', 'forest': '#8fae5a', 'rock': '#9a968a'}
for name, ds in groups.items():
    if ds:
        svg.append(f'  <path id="land-{name}" d="{" ".join(ds)}" fill="{fills[name]}" fill-rule="evenodd" '
                   f'stroke="#f3e9cf" stroke-width="2.5" stroke-linejoin="round"/>')

for reg in ices:
    svg.append(f'  <path id="ice" d="{reg["d"]}" fill="#e9f3f5" stroke="#ffffff" stroke-width="3"/>')

svg.append('  <g id="mountains">')
for x, y, s in mountains:
    svg.append(f'    <use href="#mtn" transform="translate({x} {y}) scale({s})"/>')
svg.append('  </g>')
svg.append('</svg>')

open(OUT, 'w', encoding='utf-8', newline='\n').write('\n'.join(svg) + '\n')
print('land regions', len(lands), {k: len(v) for k, v in groups.items()}, 'ice', len(ices))
for reg in sorted(lands, key=lambda r: -r['area'])[:8]:
    print(int(reg['area']), reg['box'], [int(c) for c in reg['mean']], fill_for(reg['mean']))
