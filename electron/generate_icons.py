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
    """Render the favicon.svg design at `size` x `size`, return PNG bytes."""
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surface)
    scale = size / 32.0
    ctx.scale(scale, scale)

    # Blue rounded-rect background
    ctx.set_source_rgb(*hex_rgb("#2563EB"))
    rounded_rect(ctx, 0, 0, 32, 32, 7)
    ctx.fill()

    # White envelope body (opacity 0.95)
    ctx.set_source_rgba(1, 1, 1, 0.95)
    rounded_rect(ctx, 4, 11, 20, 14, 2)
    ctx.fill()

    # Blue envelope V-fold lines
    ctx.set_source_rgb(*hex_rgb("#2563EB"))
    ctx.set_line_width(1.8)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ctx.move_to(4, 13)
    ctx.line_to(14, 19.5)
    ctx.line_to(24, 13)
    ctx.stroke()

    # White corner bracket (link arrow indicator)
    ctx.set_source_rgb(1, 1, 1)
    ctx.set_line_width(2)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ctx.move_to(22, 5)
    ctx.line_to(28, 5)
    ctx.line_to(28, 11)
    ctx.stroke()

    # White diagonal arrow shaft
    ctx.move_to(28, 5)
    ctx.line_to(21, 12)
    ctx.stroke()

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
