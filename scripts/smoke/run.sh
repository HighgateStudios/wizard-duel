#!/usr/bin/env bash
# Phase 0 smoke tests. Run with: ./wd smoke
set -euo pipefail
cd /app
mkdir -p .cache public/smoke shots
rm -f .cache/cube.raw.glb public/smoke/cube.glb shots/smoke_*.png
pass() { echo "PASS  $1"; }

blender -b --factory-startup --python-exit-code 1 -P scripts/smoke/cube.py -- .cache/cube.raw.glb > .cache/blender.log 2>&1 || { cat .cache/blender.log; exit 1; }
[ "$(head -c4 .cache/cube.raw.glb)" = glTF ]
pass "Blender $(blender --version | awk 'NR==1{print $2}') headless exported a GLB ($(stat -c%s .cache/cube.raw.glb) bytes)"

gltf-transform optimize .cache/cube.raw.glb public/smoke/cube.glb --compress meshopt > .cache/gltf.log 2>&1 || { cat .cache/gltf.log; exit 1; }
gltf-transform validate public/smoke/cube.glb > .cache/validate.log 2>&1 || { cat .cache/validate.log; exit 1; }
pass "glTF-Transform $(gltf-transform --version) processed it ($(stat -c%s public/smoke/cube.glb) bytes)"

python3 -c 'import numpy, PIL; print(f"PASS  Python with numpy {numpy.__version__}, Pillow {PIL.__version__}")'

node scripts/shot.mjs --url /smoke.html --size 640x400 --snap smoke_cube --key KeyR --snap smoke_cube_key --cam 0,0,6 --snap smoke_cube_cam
node scripts/smoke/verify.mjs
