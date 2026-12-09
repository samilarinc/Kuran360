"""Draws the TV store art from the phone app's icon: Android TV banner/icon and the tvOS icon layers and top shelf images.

Run from the repo root:  python3 tv/scripts/build_tv_assets.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tv' / 'assets' / 'store'
OUT.mkdir(parents=True, exist_ok=True)

GREEN = (16, 66, 44)
FOREGROUND = Image.open(ROOT / 'assets/app-icons/default-foreground.png').convert('RGBA')
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def logo(height: int) -> Image.Image:
    """The icon's artwork (transparent), scaled to the given height."""
    box = FOREGROUND.getbbox()
    art = FOREGROUND.crop(box)
    return art.resize((round(art.width * height / art.height), height), Image.LANCZOS)


def save(img: Image.Image, name: str):
    img.convert('RGB').save(OUT / name) if not name.startswith('layer-front') else img.save(OUT / name)


def background(size):
    return Image.new('RGBA', size, GREEN + (255,))


def centered(size, height_ratio):
    canvas = Image.new('RGBA', size, (0, 0, 0, 0))
    art = logo(round(size[1] * height_ratio))
    canvas.alpha_composite(art, ((size[0] - art.width) // 2, (size[1] - art.height) // 2))
    return canvas


# Android TV banner (320x180, must carry the app name) and launcher icon
banner = background((640, 360))
art = logo(190)
banner.alpha_composite(art, (40, (360 - art.height) // 2))
draw = ImageDraw.Draw(banner)
draw.text((40 + art.width + 30, 180), 'Kuran360', font=ImageFont.truetype(FONT, 64), fill=(245, 245, 240), anchor='lm')
banner.resize((320, 180), Image.LANCZOS).convert('RGB').save(OUT / 'tv_banner.png')

icon = background((512, 512))
icon.alpha_composite(logo(300), (106, 106))
icon.convert('RGB').save(OUT / 'tv_icon.png')

# tvOS icon layers: opaque background behind, the logo on transparency in front
for name, size in (('1280x768', (1280, 768)), ('400x240', (400, 240)), ('800x480', (800, 480))):
    background(size).convert('RGB').save(OUT / f'layer-back-{name}.png')
    centered(size, 0.72).save(OUT / f'layer-front-{name}.png')

# Top shelf images: the logo on the brand color
for name, size in (('1920x720', (1920, 720)), ('3840x1440', (3840, 1440)), ('2320x720', (2320, 720)), ('4640x1440', (4640, 1440))):
    shelf = background(size)
    shelf.alpha_composite(centered(size, 0.6))
    shelf.convert('RGB').save(OUT / f'top-shelf-{name}.png')
print('done:', len(list(OUT.iterdir())), 'files')
