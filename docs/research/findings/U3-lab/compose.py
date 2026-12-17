# Puts the four designs side by side (current, A, B, C) for the report. Needs Pillow.
# Usage: python3 compose.py results
import sys
from PIL import Image
d = sys.argv[1]
for name, files in {
    'compare-light.png': [f'tree-{x}-light.png' for x in ('current', 'a', 'b', 'c')],
    'compare-dark.png': [f'tree-{x}-dark.png' for x in ('current', 'a', 'b', 'c')],
    'compare-deep.png': [f'deep-{x}.png' for x in ('current', 'a', 'b', 'c')],
}.items():
    ims = [Image.open(f'{d}/{f}') for f in files]
    gap = 10
    out = Image.new('RGB', (sum(i.width for i in ims) + gap * 3, max(i.height for i in ims)), (128, 128, 128))
    x = 0
    for i in ims:
        out.paste(i, (x, 0)); x += i.width + gap
    out.save(f'{d}/{name}')
