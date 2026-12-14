"""Draws the app icons (a black name plate with a ring hole and a yellow star) as PNGs. Run once."""
import pathlib
import struct
import zlib

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent


def png(path, rgb):
    h, w, _ = rgb.shape
    raw = b"".join(b"\x00" + rgb[y].astype(np.uint8).tobytes() for y in range(h))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def icon(n):
    ss = 4  # supersample for smooth edges
    N = n * ss
    y, x = np.mgrid[0:N, 0:N] / N  # 0..1
    img = np.zeros((N, N, 3)) + np.array([0x16, 0x18, 0x1B])
    # plate: rounded rectangle in the safe zone of a maskable icon
    cx, cy, hw, hh, r = 0.5, 0.5, 0.36, 0.17, 0.05
    dx, dy = np.maximum(np.abs(x - cx) - (hw - r), 0), np.maximum(np.abs(y - cy) - (hh - r), 0)
    plate = dx ** 2 + dy ** 2 <= r ** 2
    img[plate] = [0x05, 0x05, 0x05]
    edge = plate & ~((np.maximum(np.abs(x - cx) - (hw - r - 0.012), 0) ** 2
                      + np.maximum(np.abs(y - cy) - (hh - r - 0.012), 0) ** 2) <= (r) ** 2)
    img[edge] = [0x5A, 0x60, 0x68]
    # ring hole
    img[(x - 0.2) ** 2 + (y - 0.5) ** 2 <= 0.032 ** 2] = [0x16, 0x18, 0x1B]
    # text bars: name (grey), nationality (red)
    img[(x > 0.27) & (x < 0.62) & (y > 0.38) & (y < 0.45)] = [0x8E, 0x90, 0x89]
    img[(x > 0.27) & (x < 0.52) & (y > 0.49) & (y < 0.53)] = [0x8E, 0x90, 0x89]
    img[(x > 0.27) & (x < 0.42) & (y > 0.57) & (y < 0.62)] = [0xC1, 0x2E, 0x1F]
    # star
    ang = np.arctan2(y - 0.43, x - 0.74)
    rad = np.hypot(x - 0.74, y - 0.43)
    k = (ang + np.pi / 2) % (2 * np.pi / 5) - np.pi / 5
    star_r = 0.075 * np.cos(np.pi / 5) / np.cos(np.abs(k) - 0) ** 0 * (0.45 + 0.55 * (np.abs(k) / (np.pi / 5)) ** 0)
    outer, inner = 0.075, 0.032
    t = np.abs(k) / (np.pi / 5)
    limit = inner + (outer - inner) * (1 - t)
    img[rad <= limit] = [0xF4, 0xEE, 0x2A]
    return img.reshape(n, ss, n, ss, 3).mean(axis=(1, 3))


for n in (192, 512):
    png(HERE / f"icon-{n}.png", icon(n))
print("icons written")
