"""Draws the app icon and writes every file that uses it.

The icon is a white clipboard with a check mark on a blue rounded tile. Its
shapes are defined once below, on a 256-unit grid, and drawn both as SVG (for
the browser) and with Pillow (for the PNG and ICO files). Run it again after
changing the design, and commit the files it writes:

    python scripts/make-icons.py      (needs Pillow: pip install pillow)

Writes:
    web/public/favicon.svg            browser tab, in-app logo
    web/public/favicon.ico            browsers that ask for /favicon.ico
    web/public/apple-touch-icon.png   iPad / iPhone home screen
    server/app.ico                    the .exe, installer and desktop shortcut
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent

BLUE = "#0066B3"
DARK_BLUE = "#003F73"
WHITE = "#FFFFFF"

# (x0, y0, x1, y1, corner radius, color) on the 256 grid.
TILE = (0, 0, 256, 256, 56, BLUE)
BOARD = (64, 50, 192, 222, 18, WHITE)
CLIP = (98, 34, 158, 72, 12, DARK_BLUE)
# The check mark: a polyline with round caps and joins.
CHECK = [(94, 142), (119, 167), (164, 114)]
CHECK_WIDTH = 22
CHECK_COLOR = BLUE


def svg() -> str:
    def rect(x0, y0, x1, y1, r, color):
        return f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="{r}" fill="{color}"/>'

    points = " ".join(f"{x},{y}" for x, y in CHECK)
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">'
        + rect(*TILE)
        + rect(*BOARD)
        + rect(*CLIP)
        + f'<polyline points="{points}" fill="none" stroke="{CHECK_COLOR}" '
        f'stroke-width="{CHECK_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>'
        + "</svg>\n"
    )


def png(size: int, tile: bool = True) -> Image.Image:
    """Draws the icon at 4x the size and scales it down, for smooth edges.
    Without the tile's rounded corners the background fills the square, as
    Apple's home screen icons expect."""
    scale = size * 4 / 256
    img = Image.new("RGBA", (size * 4, size * 4), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    def rect(x0, y0, x1, y1, r, color):
        draw.rounded_rectangle(
            [x0 * scale, y0 * scale, x1 * scale - 1, y1 * scale - 1], radius=r * scale, fill=color
        )

    if tile:
        rect(*TILE)
    else:
        draw.rectangle([0, 0, size * 4, size * 4], fill=BLUE)
    rect(*BOARD)
    rect(*CLIP)

    points = [(x * scale, y * scale) for x, y in CHECK]
    width = CHECK_WIDTH * scale
    draw.line(points, fill=CHECK_COLOR, width=round(width), joint="curve")
    for x, y in (points[0], points[-1]):
        r = width / 2
        draw.ellipse([x - r, y - r, x + r, y + r], fill=CHECK_COLOR)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    public = ROOT / "web" / "public"
    (public / "favicon.svg").write_text(svg(), encoding="utf-8", newline="\n")

    big = png(256)
    big.save(public / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    big.save(
        ROOT / "server" / "app.ico",
        sizes=[(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    png(180, tile=False).save(public / "apple-touch-icon.png")
    print("Icons written.")


if __name__ == "__main__":
    main()
