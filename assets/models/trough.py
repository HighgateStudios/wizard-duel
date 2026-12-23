"""Timber water trough on two log feet, iron straps, full of water. About 1.8 x 0.75 x 0.72 m. The rim is a step at 0.72 m."""
from mathutils import Vector

from wdkit import Structure, blob_bm, box_points, hull_bm, lathe_bm, xform
from yardkit import extra, grass_tuft

s = Structure(seed=19)
r = s.r
OAK = "#ffe8d0"
for sg in (-1, 1):  # feet: half logs with a notch worn into them
    s.hull([Vector((x, y, z)) for y in (-0.40, 0.40) for x, z in ((-0.15, 0), (0.15, 0), (0.13, 0.14), (0.07, 0.19), (-0.07, 0.19), (-0.13, 0.14))], "timber", at=(sg * 0.52, 0, 0), grain="y", bev=0.02,
           cells=3, anchor=True, tint="#e0c4b0")
Z0, Z1, WATER = 0.17, 0.72, 0.60
bed = s.box((1.52, 0.46, WATER - Z0 - 0.02), (0, 0, (WATER + Z0) / 2 - 0.01), "timber", bev=0.0, cells=4, tint="#b89c88", hp=1.4)
extra(bed, hull_bm(box_points((1.54, 0.56, 0.03))), "paint", "#4f8078", at=(0, 0, WATER), uv_scale=0.7)
for x, y, q in ((-0.34, 0.03, 0.15), (-0.34, 0.03, 0.085), (0.42, -0.07, 0.10)):  # ripples
    extra(bed, lathe_bm([(q, 0), (q + 0.016, 0.003), (q + 0.030, 0)], 10, cap=False, squash=(1.25, 0.8)), "paint", "#a8d0c0", at=(x, y, WATER + 0.017))
for x, y, q in ((0.12, 0.13, 0.055), (0.22, 0.10, 0.04), (-0.62, -0.12, 0.05)):  # floating leaves
    extra(bed, hull_bm([Vector(p) * q for p in ((-1.2, 0, 0), (0, 0.6, 0), (1.3, 0, 0.1), (0, -0.6, 0), (0, 0, 0.25))]), "paint", "#d8b040", at=(x, y, WATER + 0.018), rot=(0, 0, x * 400))
for sg in (-1, 1):  # flared sides of one thick plank each
    side = s.hull(box_points((1.78, 0.115, Z1 - Z0 + 0.02), rnd=r, wobble=0.014), "timber", at=(0, sg * 0.305, (Z0 + Z1) / 2), rot=(-sg * 7, r.uniform(-0.6, 0.6), 0), bev=0.028, cells=5, tint=OAK)
    for x in (-0.56, 0.56):
        extra(side, hull_bm(box_points((0.10, 0.145, Z1 - Z0 + 0.045))), "iron", at=(x, sg * 0.305, (Z0 + Z1) / 2), rot=(-sg * 7, 0, 0), bev=0.012)
        for z in (-0.16, 0.16):
            extra(side, blob_bm(0.028, 1), "iron", m=xform((x, sg * 0.305, (Z0 + Z1) / 2), (-sg * 7, 0, 0)) @ xform((0, sg * 0.075, z)), shade=1.2)
    end = s.hull(box_points((0.12, 0.60, Z1 - Z0 - 0.03), taper=(1, 1.1), rnd=r, wobble=0.012), "timber", at=(sg * 0.80, 0, (Z0 + Z1) / 2 - 0.02), rot=(0, sg * 4, 0), grain="y", bev=0.025, cells=3, tint="#f4d8bc")
# grass around the feet, where it drips
for i, x, y, q in ((0, -0.66, -0.36, 0.22), (0, -0.40, -0.44, 0.17), (1, 0.42, -0.42, 0.2), (1, 0.68, 0.36, 0.22)):
    grass_tuft(s.els[i], r, (x, y, 0), q, 8)
s.export(label="Water trough")
