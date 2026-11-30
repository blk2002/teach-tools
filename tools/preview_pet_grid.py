"""把 5 张已去白底的 pet 图合成到一张预览图上，方便核对。"""
from PIL import Image
import os

DEST = r"D:\TeachTools\teachtools\assets\pet"
OUT  = r"D:\TeachTools\teachtools\_pet_preview_grid.png"

names = ["pet-idle.png", "pet-excited.png", "pet-shy.png", "pet-wink.png", "pet-sleep.png"]
labels = ["idle", "excited", "shy", "wink", "sleep"]

# Each cell: 280 wide, scaled to fit 260 tall
CELL_W, CELL_H = 280, 260
GAP = 16
cols = 5
W = cols * CELL_W + (cols+1) * GAP
H = CELL_H + GAP*2 + 30

# Background = the dashboard pet-area color (so we see the pet "in context")
bg = Image.new("RGBA", (W, H), (245, 247, 250, 255))

from PIL import ImageDraw, ImageFont
draw = ImageDraw.Draw(bg)

try:
    font = ImageFont.truetype("arial.ttf", 14)
except Exception:
    font = ImageFont.load_default()

for i, (name, label) in enumerate(zip(names, labels)):
    p = os.path.join(DEST, name)
    pet = Image.open(p).convert("RGBA")
    # Scale so it fits CELL_H
    sw, sh = pet.size
    scale = min(CELL_W/sw, CELL_H/sh)
    new_w = max(1, int(sw*scale))
    new_h = max(1, int(sh*scale))
    pet2 = pet.resize((new_w, new_h), Image.LANCZOS)
    # Cell origin
    cell_x = GAP + i * (CELL_W + GAP)
    cell_y = GAP
    # Center pet within cell
    px = cell_x + (CELL_W - new_w)//2
    py = cell_y + (CELL_H - new_h)//2
    bg.paste(pet2, (px, py), pet2)
    # Label
    bbox = draw.textbbox((0,0), label, font=font)
    tw = bbox[2]-bbox[0]
    draw.text((cell_x + (CELL_W-tw)//2, cell_y + CELL_H + 4), label, fill=(60,60,60,255), font=font)

bg.convert("RGB").save(OUT, "PNG", optimize=True)
print(f"saved preview -> {OUT}")
print(f"size: {bg.size}")