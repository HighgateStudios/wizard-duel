# Wizard Duel: project conventions

## Environment
- Run every project command inside the container through `./wd` (see README). Never install project
  tools on the host.
- Versions are pinned: base image digest and Blender checksum in `Dockerfile`, exact versions in
  `package.json` and `docker/requirements.txt`. Playwright and glTF-Transform versions appear in both
  `Dockerfile` and `package.json`: change them together, then `./wd build`.
- The dev server is always port 5173 on 0.0.0.0. People open it over plain HTTP from the LAN, so do
  not use browser APIs that need a secure context (WebGPU, AudioWorklet, `crypto.randomUUID`,
  clipboard, SharedArrayBuffer).
- `./wd share` puts the built game on the public internet. Run it only when the user asks. The `web` container must
  keep seeing only `dist` and `dist-server` (one bundled file), and must stay off the dev server's network.

## Rules that do not bend
- No downloaded or paid assets, accounts, or API keys. Models come from Blender Python scripts,
  textures and sounds from code.
- Any asset must be rebuildable with one command: `./wd assets <name>`.
- No manual steps for the user.
- Commit locally. Push only when the user asks.

## Seeing your work
- Look at what you make: `./wd shot ...`, then read the PNG. Do not call visual work done unseen.
- Pages used with the screenshot tool expose `window.__wd` (`ready`, `gpu`, `setCam`, `step`, `frame`).

## Layout
- `assets/`  Blender and texture scripts, and the build script
- `public/`  generated GLBs and textures (committed, so a fresh clone runs)
- `src/`     game code
- `scripts/` screenshot tool, tests, host setup
- `src/net/`  message format and the browser's side of a match. `server/` the match server (Node)
- `src/sim/` never imports rendering code or browser features: the match server runs it too

## Two players
- The server decides everything. Browsers send inputs, never positions or hits. Treat every message as hostile.
- Anything that moves a wizard (`pmove`, and the part of `Game.wizard` before it) must depend only on the wizard's
  state, the input, and the solid world. If it reads anything else, prediction breaks and `./wd net` says so.
- New visible state on a wizard, element, or spell has to be added to `src/net/codec.ts`. Then raise `PROTOCOL`.
- After changing `src/sim`, `src/net`, or `server`, run `./wd net` and `./wd duo` as well as `./wd test`.

# Art rules

The look: a mid-2000s arena shooter painted by hand. Chunky, slightly crooked shapes, saturated color,
believable sun, shadow, and haze. Reference assets: `house_a`, `barrel`, `wizard_blue`. Match them.

## Shape
- Exaggerate thickness by about 1.5: posts 0.30 m, beams 0.2 m or more, roof slabs 0.36 m, door frames deep.
  Nothing structural is thinner than 6 cm. A silhouette must read at 40 m.
- Nothing is perfectly straight. Use `wobble`, small rotations, tapers, and `Structure.deform`
  (`housekit.wonk`) for a hand-built lean. Never so much that it looks broken.
- Bevel every hard edge (`bev`, 0.02 to 0.06). Bevel faces are baked brighter, which is what makes edges
  look painted.
- Three sizes of detail: one big shape, a few medium ones, small accents only at eye level and at doors.

## Color
- Materials (textures) carry most of the color. `tint` multiplies them, so keep tints light, and vary
  brightness between neighbours by up to 7% (`vary`).
- Neutral materials for strong tints: `boards` (painted wood), `cloth`, `paint` (no texture detail).
- Palette, sRGB: teal shutters `#4fa39a`, ochre `#d9a441`, brick red `#b8503c`, moss `#7a9a4a`,
  plum `#7a5a8c`, cream `#f2e4c4`, warm lamplight `#ffb648`.
- Water magic owns saturated blue and cyan (`#2f63d6`, `#48d6ff`). Fire magic owns saturated red-orange
  (`#c8321e`, `#ff7a1e`). Do not use those four on buildings or props.
- `glow` is only for lamps and magic. It shines at full brightness and blooms.

## Textures
- All from `assets/textures/gen.py`, 512 x 512 with a normal map, one repeat = 2 x 2 m. Names are the
  material names in `wdkit.MATERIALS`. Never bake textures per asset, and never add an image file.
- Grained materials (`timber`, `planks`, `boards`) run along the element's `grain` axis.
- Vertex color = tint x baked ambient occlusion x ground grime. The kit does it.

## Scale and space
- 1 unit = 1 m, Z up in Blender, origin on the ground at the middle of the footprint, front faces -Y.
  In the game the front becomes +Z.
- Wizard 1.75 m to the eyes' top, 2.4 m with the hat. Doorways at least 1.2 x 2.1 m clear, or not passable at all.
- Movement: steps up to 0.46 m are walked up, a jump clears 1.1 m, a running jump crosses about 5 m.
  Slopes up to 45 degrees can be walked, so keep roofs at 40 to 43 degrees. Ledges meant to be reached by
  jumping: 1.0 m above the last one, at least 0.8 m deep.
- Wall walks and other upper floors: 3.6 m.

## Destructible structures (`wdkit.Structure`)
- One element = one convex solid that breaks as a unit. Collision is its convex hull, so build arches and
  L shapes from several elements. `detail()` pieces do not collide and vanish with their element: keep them
  small, or thinner than 15 cm.
- Every element must touch (within 5 cm) something lower that leads to an `anchor=True` element. Anchors
  rest on the ground. Overlap neighbours by 1 to 3 cm.
- Pieces the player should be able to knock out separately are separate elements, 0.5 to 2.5 m long.
- Fire uses the material: `thatch`, `cloth`, `leaf` catch fast, `planks`, `boards`, `timber` slower,
  `stone`, `iron` never. Give every building something that burns.
- Interiors are visible once a wall is gone: floor, simple furniture against the walls (`assets/lib/homekit.py`), a
  clear middle, and nothing floating. Lamps use `homekit.lamp_glass`, which paints a flame on each pane.

## Models with parts (`wdkit.Model`)
- Rigid parts that rotate around their pivots. No skinning. Overlap parts at the joints so gaps never open.
- Wizards use `wizardkit` and its part tree exactly. First-person models (`fp_*`) have parts
  root > arm_R > hand_R > staff > staff_tip and root > arm_L > hand_L, with the eye at the origin looking
  along +Y, X right, Z up.

## Budgets (`./wd checkasset <name>` enforces them)
| Asset | Triangles | Elements | Fragments | GLB |
|---|---|---|---|---|
| `house_*` | 11,000 | 160 | 650 | 2.2 MB |
| `gate`, `tower` | 7,000 | 90 | 380 | 1.4 MB |
| `wall*`, `stairs` | 3,000 | 36 | 150 | 600 KB |
| `stall_*`, `cart`, `tree_*`, `well`, `crates` | 2,600 | 34 | 130 | 500 KB |
| other props | 1,300 | 14 | 60 | 250 KB |
| `wizard_*` / `fp_*` | 6,500 / 5,500 | | | 260 / 220 KB |
| `backdrop` / `ground` | 18,000 / 24,000 | | | 500 / 300 KB |

Scene: under 550k triangles and 250 draw calls including shadows, 150 debris pieces, 3,000 particles, and a CPU
cost under 8 ms per frame with five houses burning. `./wd run node scripts/perf.mjs` measures all of it.

## Names
- Lowercase with underscores: `assets/models/<name>.py` builds `public/assets/<name>.glb`. Variants end in
  `_a`, `_b`. No other place needs to know about an asset except `src/world/layout.ts`.

## Checking an asset
1. `./wd assets <name>` builds it.
2. `./wd checkasset <name>` checks budgets, support, collapse, and fire.
3. `./wd shot --url '/viewer.html?asset=<name>&yaw=0.6&pitch=0.25&dist=0.9' --snap <name>` and look at it. See the top of
   `src/viewer.ts` for more (`cells`, `explode`, `hulls`, `state`, `human`, several assets side by side).
4. In the real game, alone on open ground: `/?shot=1&only=<name>&wizard=red&bot=0&hud=0`, then `--eval` with
   `__wd.put`, `__wd.look`, `__wd.input`, and `--step`.
