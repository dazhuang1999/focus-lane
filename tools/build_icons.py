"""Export the simple geometric logo as antialiased Chrome PNG icons.
Run with Python + Pillow: python3 tools/build_icons.py
Coordinates and colors mirror extension/icons/logo.svg.
"""
from pathlib import Path
from PIL import Image, ImageDraw

folder = Path(__file__).resolve().parents[1] / 'extension' / 'icons'
folder.mkdir(parents=True, exist_ok=True)
scale = 12
canvas = Image.new('RGBA', (96 * scale, 96 * scale), (0, 0, 0, 0))
draw = ImageDraw.Draw(canvas)
draw.rounded_rectangle(tuple(value * scale for value in (4, 4, 92, 92)), radius=22 * scale, fill='#294f3d')
for points, color in [
    ([(24, 28), (45, 33), (45, 77), (24, 72)], '#fffaf0'),
    ([(51, 33), (78, 28), (78, 72), (51, 77)], '#dce9b8'),
    ([(59, 42), (73, 52), (59, 62)], '#294f3d'),
]:
    draw.polygon([(x * scale, y * scale) for x, y in points], fill=color)
for size in (16, 32, 48, 128, 256):
    canvas.resize((size, size), Image.Resampling.LANCZOS).save(folder / f'icon-{size}.png')
