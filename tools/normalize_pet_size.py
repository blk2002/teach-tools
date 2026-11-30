# -*- coding: utf-8 -*-
"""
把 5 张玩偶动作图归一化到统一显示大小：
1. 裁掉透明边缘（alpha bbox）
2. 等比缩放，让角色的最长边 = 600px（保证 5 个姿势看到的角色大小一致）
3. 居中放到 660x660 的透明画布上
不改变造型/颜色/任何像素内容，只做裁边+缩放。
"""
from PIL import Image
import os

SRC = r"D:\TeachTools\teachtools\assets\pet"
poses = ["idle", "excited", "shy", "wink", "sleep"]

CANVAS = 660   # 画布边长
CHAR = 600     # 角色最长边

for pose in poses:
    path = os.path.join(SRC, f"pet-{pose}.png")
    img = Image.open(path).convert("RGBA")
    w, h = img.size

    # 1) 裁掉透明边缘
    bbox = img.split()[3].getbbox()
    if bbox:
        img = img.crop(bbox)
        w, h = img.size

    # 2) 等比缩放到最长边 CHAR
    scale = CHAR / max(w, h)
    nw, nh = round(w * scale), round(h * scale)
    img = img.resize((nw, nh), Image.LANCZOS)

    # 3) 居中放到透明画布
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(img, ((CANVAS - nw) // 2, (CANVAS - nh) // 2), img)

    canvas.save(path)
    print(f"pet-{pose}.png: 原始 {w}x{h} -> 角色 {nw}x{nh} @ {CANVAS}x{CANVAS} 画布")

print("\n全部归一化完成")
