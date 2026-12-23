"""Smoke test: build a colored cube in headless Blender and export a GLB."""
import sys
import bpy

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=2)
cube = bpy.context.object
cube.name = "SmokeCube"
for i, rgb in enumerate([(0.9, 0.25, 0.1), (0.1, 0.45, 0.9), (0.95, 0.75, 0.2)]):
    mat = bpy.data.materials.new(f"face_{i}")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1)
    cube.data.materials.append(mat)
for poly in cube.data.polygons:
    poly.material_index = max(range(3), key=lambda a: abs(poly.normal[a]))
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB")
print("exported", out)
