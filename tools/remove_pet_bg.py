"""
把用户提供的 5 张原图（+1 参考图）转成透明背景，输出到 assets/pet/。
- 从四角做 flood-fill，仅命中"背景色"，保留角色内部白色高光。
- 绝不修改角色本体颜色、不调整大小、不做 AI 二次生成。
"""
from PIL import Image, ImageDraw
import os

CLIP = r"C:\Users\86173\.workbuddy\clipboard-images"
DEST = r"D:\TeachTools\teachtools\assets\pet"

mapping = [
    ("clipboard-2026-09-01T19-25-29-874Z-2ecf67d7.png", "pet-idle.png",    "idle"),
    ("clipboard-2026-09-01T19-25-29-879Z-0972ff2d.png", "pet-excited.png", "excited"),
    ("clipboard-2026-09-01T19-25-29-883Z-b5d5cb0d.png", "pet-shy.png",     "shy"),
    ("clipboard-2026-09-01T19-25-29-886Z-848ca551.png", "pet-wink.png",    "wink"),
    ("clipboard-2026-09-01T19-25-29-890Z-bc073635.png", "pet-sleep.png",   "sleep"),
]

def remove_bg_floodfill(rgba_img, tolerance=40):
    """从四角 flood-fill（RGB 颜色相似度），把背景设为透明。"""
    img = rgba_img.copy()
    w, h = img.size
    seeds = [(0, 0), (w-1, 0), (0, h-1), (w-1, h-1)]
    # ImageDraw.floodfill 是 Pillow 推荐的 API
    # 注意：seed 必须 float 元组（不是 int）
    for x, y in seeds:
        try:
            ImageDraw.floodfill(img, (float(x), float(y)), value=(0, 0, 0, 0), thresh=tolerance)
        except Exception as e:
            print(f"  floodfill seed ({x},{y}) skipped: {e}")
    return img

os.makedirs(DEST, exist_ok=True)

for src_name, out_name, pose in mapping:
    src = os.path.join(CLIP, src_name)
    dst = os.path.join(DEST, out_name)
    print(f"[{pose}] {src_name} -> {out_name}")
    im = Image.open(src).convert("RGBA")
    w0, h0 = im.size
    out = remove_bg_floodfill(im, tolerance=40)
    alpha_data = out.split()[3]
    total = w0 * h0
    transparent = sum(1 for v in alpha_data.getdata() if v < 30)
    opaque = sum(1 for v in alpha_data.getdata() if v >= 230)
    print(f"  size={w0}x{h0}  transparent={transparent/total*100:.1f}% opaque={opaque/total*100:.1f}%")
    out.save(dst, "PNG", optimize=True)
    print(f"  saved -> {dst}")
    print()

ref_src = os.path.join(CLIP, "clipboard-2026-09-01T19-02-13-415Z-3c961bda.png")
ref_dst = os.path.join(DEST, "_pet-ref.png")
print(f"[ref] -> _pet-ref.png (参考存档)")
im = Image.open(ref_src).convert("RGBA")
out = remove_bg_floodfill(im, tolerance=40)
w0, h0 = out.size
alpha_data = out.split()[3]
total = w0 * h0
transparent = sum(1 for v in alpha_data.getdata() if v < 30)
print(f"  size={w0}x{h0}  transparent={transparent/total*100:.1f}%")
out.save(ref_dst, "PNG", optimize=True)
print(f"  saved -> {ref_dst}")