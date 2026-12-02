#!/usr/bin/env python3
"""
Draws the app icons (the default and the alternates picked in Settings > App icon) as SVG and renders them with
Inkscape into assets/app-icons: <name>.png, the full 1024 px icon (iOS, and Android before adaptive icons);
<name>-foreground.png, the mark alone on transparent for the Android adaptive icon (its background color is in
ICONS and app.config.js); <name>-thumb.png for the picker. Run it after changing a drawing:

    python3 scripts/build_app_icons.py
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

ICONS = {
    # name: (background, mark); the default is the original mark, drawn clean, in its colors
    'default': ('#10422C', book_mark('#7DB36F')),
    'night':   ('#0E1512', book_mark('#D2A857')),
    'paper':   ('#F3F5EF', book_mark('#1E4A38', ray='#B07D26')),
    'gold':    ('#C29A48', book_mark('#14281E')),
    'hatem':   ('#1E4A38', star8(512, 512, 360, '#D2A857') + scaled(pages('#1E4A38') + stand('#1E4A38'), 0.7, 512, 560)),
    'mihrab':  ('#0E1512',
                '<path d="M292 840 L292 500 Q292 340 512 200 Q732 340 732 500 L732 840" fill="none" stroke="#D2A857" stroke-width="32" stroke-linejoin="round" stroke-linecap="round"/>'
                + star8(512, 372, 56, '#D2A857')
                + scaled(pages('#E6EAE5') + stand('#E6EAE5'), 0.6, 512, 650)),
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
for name, (bg, mark) in ICONS.items():
    render(svg(mark, bg), f'{OUT}/{name}.png', 1024)
    # iOS rejects icons with an alpha channel
    subprocess.run(['convert', f'{OUT}/{name}.png', '-background', bg, '-alpha', 'remove', '-alpha', 'off', f'{OUT}/{name}.png'], check=True)
    render(svg(scaled(mark, ADAPTIVE_SCALE)), f'{OUT}/{name}-foreground.png', 1024)
    render(svg(mark, bg), f'{OUT}/{name}-thumb.png', 144)
    print(name, bg)
