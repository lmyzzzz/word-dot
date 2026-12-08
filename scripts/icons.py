"""Rasterize the extension's simple sprout mark for Chromium's manifest."""
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parents[1] / "public" / "icon"
out.mkdir(parents=True, exist_ok=True)
image = Image.new("RGBA", (384, 384))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((15, 15, 369, 369), radius=83, fill="#087c72")
draw.line([(192, 286), (192, 160)], fill="white", width=21)
draw.line([(143, 286), (240, 286)], fill="white", width=19)
draw.ellipse((141, 277, 159, 295), fill="white")
draw.ellipse((230, 277, 248, 295), fill="white")
draw.polygon([(193,211),(158,204),(125,187),(105,166),(92,133),(127,136),(154,149),(177,169)], fill="white")
draw.polygon([(192,184),(204,149),(223,127),(249,112),(285,103),(277,139),(258,164),(232,180)], fill="white")
for size in (16,32,48,96,128):
    image.resize((size,size), Image.Resampling.LANCZOS).save(out / f"{size}.png")

