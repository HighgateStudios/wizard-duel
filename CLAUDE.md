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

## Rules that do not bend
- No downloaded or paid assets, accounts, or API keys. Models come from Blender Python scripts,
  textures and sounds from code.
- Any asset must be rebuildable with one command: `./wd assets <name>`.
- No manual steps for the user.
- Commit locally. Do not push.

## Seeing your work
- Look at what you make: `./wd shot ...`, then read the PNG. Do not call visual work done unseen.
- Pages used with the screenshot tool expose `window.__wd` (`ready`, `gpu`, `setCam`, `step`, `frame`).

## Layout
- `assets/`  Blender and texture scripts, and the build script
- `public/`  generated GLBs and textures (committed, so a fresh clone runs)
- `src/`     game code
- `scripts/` screenshot tool, tests, host setup
