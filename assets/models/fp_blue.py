"""First-person arms of the water mage: blue sleeves, calm open hand, wave-crook staff."""
import fpkit as fp
import wizardkit as wk

c = dict(robe="#2f63d6", under="#1c2c66", trim="#f0e2a8", leather="#7a4a2c", skin=wk.SKIN, flush="#e8aa82", nail="#f6d2b4", glow="#48d6ff")
m, shaft, ln, head = fp.build(c, seed=31)
fp.fp_shaft(m, shaft, ln, 0.34, fp.Pose.r_staff, c, "#b9d2dc")
fp.wave_crook(m, "staff", "staff_tip", head, c, 0.62)
m.export(label="Water hands")
