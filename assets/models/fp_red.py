"""First-person arms of the fire mage: ragged crimson sleeves, clawed casting hand, brazier staff."""
import fpkit as fp

c = dict(robe="#c8321e", under="#3a1416", trim="#ffc24a", leather="#3a2a28", skin="#dc9c70", flush="#d89066", nail="#4a302a", glow="#ff8a2a", flame="#ffc24a")


class Pose(fp.Pose):
    neck, nod = 0.140, 20


m, shaft, ln, head = fp.build(c, seed=32, teeth=[1.0, 0.0, 0.7, 0.1] * 5, open_kw=dict(claw=0.30, spread=1.15), pose=Pose)
fp.fp_shaft(m, shaft, ln, 0.34, Pose.r_staff, c, "#8a6a60", seed=1.0)
fp.brazier(m, "staff", "staff_tip", head, c, 0.62)
m.export(label="Fire hands")
