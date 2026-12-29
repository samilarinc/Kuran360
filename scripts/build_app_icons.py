#!/usr/bin/env python3
"""
Draws the app icons (the default and the alternates picked in Settings > App icon) as SVG and renders them with
Inkscape into assets/app-icons: <name>.png, the full 1024 px icon (iOS, and Android before adaptive icons);
<name>-foreground.png, the mark alone on transparent for the Android adaptive icon (its background color is in
ICONS and app.config.js); <name>-thumb.png for the picker. The default one also goes to the site (public/) and the
desktop app. Run it after changing a drawing (tv/scripts/build_tv_assets.py uses the default one too):

    python3 scripts/build_app_icons.py [name…]
"""
import math
import os
import subprocess
import tempfile

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'app-icons')
# An adaptive icon shows the middle 72 of its 108 dp: the mark is scaled so it looks the size it has on iOS
ADAPTIVE_SCALE = 72 / 108


def rays(color, cx=512, cy=560, w=30):
    out = []
    for ang, r2 in [(-90, 330), (-114, 312), (-66, 312), (-138, 285), (-42, 285)]:
        a = math.radians(ang)
        r1 = 185
        x1, y1 = cx + r1 * math.cos(a), cy + r1 * math.sin(a)
        x2, y2 = cx + r2 * math.cos(a), cy + r2 * math.sin(a)
        out.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{w}" stroke-linecap="round"/>')
    return '\n'.join(out)

def pages(color):
    left = 'M500 548 C432 486 344 452 262 434 L214 552 C330 560 428 608 500 684 Z'
    right = 'M524 548 C592 486 680 452 762 434 L810 552 C694 560 596 608 524 684 Z'
    return f'<path d="{left}" fill="{color}"/><path d="{right}" fill="{color}"/>'

def stand(color):
    base = 'M214 602 C330 606 428 656 488 712 Q512 734 536 712 C596 656 694 606 810 602'
    return (f'<path d="{base}" fill="none" stroke="{color}" stroke-width="30" stroke-linecap="round"/>'
            f'<line x1="352" y1="790" x2="428" y2="736" stroke="{color}" stroke-width="34" stroke-linecap="round"/>'
            f'<line x1="672" y1="790" x2="596" y2="736" stroke="{color}" stroke-width="34" stroke-linecap="round"/>')

def book_mark(page, ray=None, base=None):
    return f'{rays(ray or page)}{pages(page)}{stand(base or page)}'

def full_circle(gold, pale):
    """Three hundred and sixty: an open mushaf whose light goes all the way round."""
    def at(r, a):
        return f'{512 + r * math.sin(a):.1f} {512 - r * math.cos(a):.1f}'

    def ray(i):
        a, long = i * math.pi / 8, i % 2 == 0
        outer, half = (440, 0.075) if long else (404, 0.06)
        middle = 322 + (outer - 322) * 0.38
        return f'<path d="M{at(322, a)}L{at(middle, a + half)}L{at(outer, a)}L{at(middle, a - half)}Z" fill="{gold if long else pale}"/>'
    base = 'M214 602 C330 606 428 656 488 712 Q512 734 536 712 C596 656 694 606 810 602'
    book = f'{pages(gold)}<path d="{base}" fill="none" stroke="{gold}" stroke-width="32" stroke-linecap="round"/>'
    return ''.join(ray(i) for i in range(16)) + f'<g transform="translate(512,512) scale(0.92) translate(-512,-580)">{book}</g>'

def star8(cx, cy, r, color, extra=''):
    """Hatem: two squares, one turned 45 degrees, with sharp corners."""
    sq = []
    for rot in (0, 45):
        p = []
        for k in range(4):
            a = math.radians(rot + 45 + k * 90)
            p.append(f'{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}')
        sq.append(f'<polygon points="{" ".join(p)}" fill="{color}" {extra}/>')
    return ''.join(sq)

def scaled(content, s, cx=512, cy=512):
    return f'<g transform="translate({cx},{cy}) scale({s}) translate({-cx},{-cy})">{content}</g>'

def kandil(gold, flame, glass, glow):
    """Kandil: a mosque lamp hung from a crescent, its flame lit in a warm glow."""
    body = ('M372 392 L652 392 L604 470 C700 500 742 566 742 628 C742 708 640 766 512 786 '
            'C384 766 282 708 282 628 C282 566 324 500 420 470 Z')
    return (
        '<defs><radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">'
        f'<stop offset="0" stop-color="{glow}" stop-opacity="0.55"/><stop offset="0.55" stop-color="{glow}" stop-opacity="0.18"/>'
        f'<stop offset="1" stop-color="{glow}" stop-opacity="0"/></radialGradient>'
        '<mask id="moon"><rect width="1024" height="1024" fill="white"/><circle cx="540" cy="112" r="52" fill="black"/></mask></defs>'
        '<circle cx="512" cy="610" r="360" fill="url(#glow)"/>'
        f'<circle cx="512" cy="132" r="62" fill="{gold}" mask="url(#moon)"/>'
        f'<line x1="512" y1="196" x2="512" y2="300" stroke="{gold}" stroke-width="16" stroke-linecap="round"/>'
        f'<path d="M512 300 L392 392 M512 300 L632 392" stroke="{gold}" stroke-width="14" stroke-linecap="round" fill="none"/>'
        f'<path d="{body}" fill="{glass}" stroke="{gold}" stroke-width="28" stroke-linejoin="round"/>'
        f'<line x1="352" y1="392" x2="672" y2="392" stroke="{gold}" stroke-width="32" stroke-linecap="round"/>'
        f'<path d="M512 520 C560 582 574 634 550 676 C538 696 526 702 512 702 C498 702 486 696 474 676 C450 634 464 582 512 520 Z" fill="{flame}"/>'
        f'<path d="M512 786 L540 830 L512 874 L484 830 Z" fill="{gold}"/>'
    )

def mosque(gold, bg, glass):
    """Cami: a great dome with two half domes and two minarets, a crescent on its finial, a lit door."""
    def minaret(x):
        return (f'<rect x="{x - 22}" y="430" width="44" height="380" fill="{gold}"/>'
                f'<path d="M{x - 26} 430 L{x} 340 L{x + 26} 430 Z" fill="{gold}"/>'
                f'<rect x="{x - 36}" y="506" width="72" height="12" rx="6" fill="{gold}"/>'
                f'<rect x="{x - 3}" y="312" width="6" height="34" fill="{gold}"/>')
    windows = ''.join(f'<path d="M{x - 18} 690 L{x - 18} 668 A18 18 0 0 1 {x + 18} 668 L{x + 18} 690 Z" fill="{glass}"/>' for x in (352, 672))
    return (
        '<defs><mask id="moon2"><rect width="1024" height="1024" fill="white"/><circle cx="526" cy="236" r="22" fill="black"/></mask></defs>'
        '<g transform="translate(0,-22)">'
        + minaret(196) + minaret(828) +
        f'<path d="M282 640 A60 60 0 0 1 402 640 Z" fill="{gold}"/><path d="M622 640 A60 60 0 0 1 742 640 Z" fill="{gold}"/>'
        f'<path d="M322 640 C322 470 412 372 512 372 C612 372 702 470 702 640 Z" fill="{gold}"/>'
        f'<rect x="512" y="290" width="6" height="86" transform="translate(-3,0)" fill="{gold}"/>'
        f'<circle cx="512" cy="252" r="30" fill="{gold}" mask="url(#moon2)"/>'
        f'<rect x="262" y="640" width="500" height="170" fill="{gold}"/>'
        f'<path d="M472 810 L472 714 A40 40 0 0 1 552 714 L552 810 Z" fill="{bg}"/>'
        + windows +
        f'<rect x="110" y="808" width="804" height="30" rx="15" fill="{gold}"/>'
        '</g>'
    )


def crescent(gold, star):
    """Hilal: a gilded crescent holding an eight-pointed star."""
    return (
        '<defs><mask id="cut"><rect width="1024" height="1024" fill="white"/><circle cx="600" cy="452" r="262" fill="black"/></mask></defs>'
        f'<circle cx="470" cy="532" r="318" fill="{gold}" mask="url(#cut)"/>'
        + star8(646, 408, 96, star)
    )

ICONS = {
    # name: (background, mark); green is the original mark, the default until the calendar leaf's build
    'default': ('#1E4A38', full_circle('#D2A857', '#F3E2B3')),
    'green':   ('#10422C', book_mark('#7DB36F')),
    'night':   ('#0E1512', book_mark('#D2A857')),
    'paper':   ('#F3F5EF', book_mark('#1E4A38', ray='#B07D26')),
    'gold':    ('#C29A48', book_mark('#14281E')),
    'hatem':   ('#1E4A38', star8(512, 512, 360, '#D2A857') + scaled(pages('#1E4A38') + stand('#1E4A38'), 0.7, 512, 560)),
    'mihrab':  ('#0E1512',
                '<path d="M292 840 L292 500 Q292 340 512 200 Q732 340 732 500 L732 840" fill="none" stroke="#D2A857" stroke-width="32" stroke-linejoin="round" stroke-linecap="round"/>'
                + star8(512, 372, 56, '#D2A857')
                + scaled(pages('#E6EAE5') + stand('#E6EAE5'), 0.6, 512, 650)),
    'kandil':  ('#101A30', kandil('#D2A857', '#FBE7B0', '#1B2A48', '#E8A93E')),
    'cami':    ('#0F3B3A', mosque('#D2A857', '#0F3B3A', '#0F3B3A')),
    'hilal':   ('#10422C', crescent('#D2A857', '#F3E2B3')),
}



def render(svg, path, size):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(svg)
    subprocess.run(['inkscape', f.name, '--export-type=png', f'--export-filename={path}', '-w', str(size), '-h', str(size)],
                   check=True, capture_output=True)
    os.unlink(f.name)


def svg(content, bg=None):
    rect = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{rect}{content}</svg>'


os.makedirs(OUT, exist_ok=True)
import sys
for name, (bg, mark) in ICONS.items():
    if len(sys.argv) > 1 and name not in sys.argv[1:]:
        continue
    render(svg(mark, bg), f'{OUT}/{name}.png', 1024)
    # iOS rejects icons with an alpha channel
    subprocess.run(['convert', f'{OUT}/{name}.png', '-background', bg, '-alpha', 'remove', '-alpha', 'off', f'{OUT}/{name}.png'], check=True)
    render(svg(scaled(mark, ADAPTIVE_SCALE)), f'{OUT}/{name}-foreground.png', 1024)
    render(svg(mark, bg), f'{OUT}/{name}-thumb.png', 144)
    print(name, bg)
    if name == 'default':
        root = os.path.join(OUT, '..', '..')
        copies = {'public/favicon.png': 1024, 'desktop/icon.png': 512, **{f'public/icons/icon-{n}x{n}.png': n for n in (72, 96, 128, 144, 152, 192, 384, 512)}}
        for path, size in copies.items():
            subprocess.run(['convert', f'{OUT}/default.png', '-resize', f'{size}x{size}', os.path.join(root, path)], check=True)
