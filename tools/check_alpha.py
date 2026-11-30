from PIL import Image
import os

paths = {
    "idle_874":    r"C:\Users\86173\.workbuddy\clipboard-images\clipboard-2026-09-01T19-25-29-874Z-2ecf67d7.png",
    "excited_879": r"C:\Users\86173\.workbuddy\clipboard-images\clipboard-2026-09-01T19-25-29-879Z-0972ff2d.png",
    "shy_883":     r"C:\Users\86173\.workbuddy\clipboard-images\clipboard-2026-09-01T19-25-29-883Z-b5d5cb0d.png",
    "wink_886":    r"C:\Users\86173\.workbuddy\clipboard-images\clipboard-2026-09-01T19-25-29-886Z-848ca551.png",
    "sleep_890":   r"C:\Users\86173\.workbuddy\clipboard-images\clipboard-2026-09-01T19-25-29-890Z-bc073635.png",
    "ref_415":     r"C:\Users\86173\.workbuddy\clipboard-images\clipboard-2026-09-01T19-02-13-415Z-3c961bda.png",
}

for name, p in paths.items():
    img = Image.open(p)
    rgba = img.convert("RGBA")
    w, h = rgba.size
    pts = [(0,0), (w-1,0), (0,h-1), (w-1,h-1), (w//2, h//2)]
    px = [rgba.getpixel(pt) for pt in pts]
    alpha_data = rgba.split()[3]
    total = w*h
    transparent = sum(1 for v in alpha_data.getdata() if v < 30)
    semi = sum(1 for v in alpha_data.getdata() if 30 <= v < 230)
    opaque = sum(1 for v in alpha_data.getdata() if v >= 230)
    print(f"{name}: {w}x{h} | mode={img.mode}")
    print(f"  corners+center: {px}")
    print(f"  alpha: full_trans={transparent/total*100:.1f}% semi={semi/total*100:.1f}% opaque={opaque/total*100:.1f}%")
    print()