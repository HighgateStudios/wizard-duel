#!/usr/bin/env python3
"""Contact sheet of all textures (2x2 tiled so seams show). Writes shots/textures.png."""
from pathlib import Path
from PIL import Image
root = Path(__file__).resolve().parents[2]
names = sorted(p.stem for p in (root / "public/textures").glob("*.webp") if not p.stem.endswith("_n") and p.stem != "sprites")
S = 300
sheet = Image.new("RGB", (S * 5, S * -(-len(names) // 5)))
for i, n in enumerate(names):
    im = Image.open(root / f"public/textures/{n}.webp").convert("RGB")
    t = Image.new("RGB", (1024, 1024))
    for x in (0, 512):
        for y in (0, 512):
            t.paste(im, (x, y))
    sheet.paste(t.crop((200, 200, 200 + 760, 200 + 760)).resize((S - 4, S - 4)), ((i % 5) * S, (i // 5) * S))
(root / "shots").mkdir(exist_ok=True)
sheet.save(root / "shots/textures.png")
sp = Image.open(root / "public/textures/sprites.webp")
bg = Image.new("RGBA", sp.size, (40, 60, 90, 255))
bg.alpha_composite(sp)
bg.convert("RGB").resize((768, 768)).save(root / "shots/sprites.png")
print(names)
