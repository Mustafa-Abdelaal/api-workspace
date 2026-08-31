#!/usr/bin/env python3
"""Generate icon.png, icon.ico, and icon.icns for Electron from the SVG design."""
import cairo
import math
import struct
import io
import os
from PIL import Image

RESOURCES = os.path.join(os.path.dirname(__file__), "resources")
os.makedirs(RESOURCES, exist_ok=True)

def hex_rgb(h):
    h = h.lstrip("#")
    return int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255

def rounded_rect(ctx, x, y, w, h, rx):
    ctx.new_path()
    ctx.arc(x + rx,     y + rx,     rx, math.pi,       3 * math.pi / 2)
    ctx.arc(x + w - rx, y + rx,     rx, 3 * math.pi / 2, 0)
    ctx.arc(x + w - rx, y + h - rx, rx, 0,              math.pi / 2)
    ctx.arc(x + rx,     y + h - rx, rx, math.pi / 2,   math.pi)
    ctx.close_path()

def render_svg_icon(size: int) -> bytes:
    """Render the Bolt Dart mark (ADR-023 SS2.2 / frontend/public/favicon.svg) on a Duelist
    navy plate at `size` x `size`, return PNG bytes."""
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surface)
    scale = size / 64.0
    ctx.scale(scale, scale)

    # Duelist navy plate (--d-bg1, ADR-023 SS2.5) — an OS app icon needs a fixed
    # background, unlike the favicon's transparent + prefers-color-scheme trick.
    ctx.set_source_rgb(*hex_rgb("#0A1130"))
    rounded_rect(ctx, 0, 0, 64, 64, 14)
    ctx.fill()

    # Bolt Dart glyph (--d-cyan), inset from the polygon's native 64x64 viewBox
    # for breathing room against the rounded plate.
    points = [(40, 2), (14, 30), (27, 30), (18, 62), (50, 26), (33, 26)]
    inset = 0.82
    cx = cy = 32
    ctx.set_source_rgb(*hex_rgb("#63E6FF"))
    ctx.new_path()
    for i, (x, y) in enumerate(points):
        sx = cx + (x - cx) * inset
        sy = cy + (y - cy) * inset
        if i == 0:
            ctx.move_to(sx, sy)
        else:
            ctx.line_to(sx, sy)
    ctx.close_path()
    ctx.fill()

    buf = io.BytesIO()
    surface.write_to_png(buf)
    return buf.getvalue()

def make_png():
    data = render_svg_icon(512)
    path = os.path.join(RESOURCES, "icon.png")
    with open(path, "wb") as f:
        f.write(data)
    print(f"  Written: {path}")
    return data

def make_ico(png_512: bytes):
    base = Image.open(io.BytesIO(png_512)).convert("RGBA")
    sizes = [256, 128, 64, 48, 32, 16]
    icons = [base.resize((s, s), Image.LANCZOS) for s in sizes]
    path = os.path.join(RESOURCES, "icon.ico")
    # Pillow ICO: pass largest first, append the rest
    icons[0].save(path, format="ICO", append_images=icons[1:])
    print(f"  Written: {path}")

def make_icns(png_512: bytes):
    """Build a minimal ICNS file from PNG data at several sizes."""
    # OSType key → pixel size
    entries = [
        (b"icp4", 16),
        (b"icp5", 32),
        (b"icp6", 64),
        (b"ic07", 128),
        (b"ic08", 256),
        (b"ic09", 512),
    ]
    base = Image.open(io.BytesIO(png_512)).convert("RGBA")
    chunks = []
    for key, px in entries:
        img = base.resize((px, px), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        raw = buf.getvalue()
        # Each ICNS entry: 4-byte key + 4-byte length (length includes key+len)
        entry_len = 8 + len(raw)
        chunks.append(key + struct.pack(">I", entry_len) + raw)

    body = b"".join(chunks)
    total_len = 8 + len(body)  # 4-byte magic + 4-byte total length + body
    icns = b"icns" + struct.pack(">I", total_len) + body

    path = os.path.join(RESOURCES, "icon.icns")
    with open(path, "wb") as f:
        f.write(icns)
    print(f"  Written: {path}")

if __name__ == "__main__":
    print("Generating Electron icons...")
    png = make_png()
    make_ico(png)
    make_icns(png)
    print("Done.")
