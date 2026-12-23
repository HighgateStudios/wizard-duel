#!/usr/bin/env node
// One-command asset build: textures (Python) and models (headless Blender, then glTF-Transform).
//   npm run assets               everything
//   npm run assets -- barrel     only the named models or textures
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const want = process.argv.slice(2);
const cache = resolve(root, '.cache/models'), out = resolve(root, 'public/assets');
await Promise.all([cache, out].map((d) => mkdir(d, { recursive: true })));

const run = (cmd, args, env = {}) => new Promise((ok, fail) => {
  const p = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env } });
  let log = '';
  p.stdout.on('data', (d) => (log += d));
  p.stderr.on('data', (d) => (log += d));
  p.on('close', (code) => (code === 0 ? ok(log) : fail(new Error(`${cmd} ${args.join(' ')} exited ${code}\n${log.slice(-3000)}`))));
});

const models = (await readdir(resolve(root, 'assets/models'))).filter((f) => f.endsWith('.py')).map((f) => basename(f, '.py')).sort();
const texNames = [...(await readFile(resolve(root, 'assets/textures/gen.py'), 'utf8')).match(/^SURFACES = \[(.*?)\]/ms)[1].split(/[\s,]+/), 'noise', 'sprites'];
const unknown = want.filter((n) => !models.includes(n) && !texNames.includes(n));
if (unknown.length) { console.error(`unknown asset: ${unknown.join(', ')}\nmodels: ${models.join(', ')}\ntextures: ${texNames.join(', ')}`); process.exit(2); }

const t0 = performance.now();
const texJobs = want.length ? want.filter((n) => texNames.includes(n)) : texNames;
if (texJobs.length) process.stdout.write(await run('python3', ['assets/textures/gen.py', ...texJobs]));

async function buildModel(name) {
  const raw = `${cache}/${name}.glb`, opt = `${out}/${name}.glb`, tmp = `${cache}/${name}.opt.glb`;
  const log = await run('blender', ['-b', '--factory-startup', '--python-use-system-env', '--python-exit-code', '1', '-P', `assets/models/${name}.py`, '--', raw],
    { PYTHONPATH: resolve(root, 'assets/lib'), BLENDER_USER_RESOURCES: '/tmp/blender', PYTHONHASHSEED: '0' });
  const m = log.match(/WDKIT .* objects=(\d+) tris=(\d+)/);
  if (!m) throw new Error(`${name}: the script finished without exporting\n${log.slice(-2000)}`);
  // Keep nodes separate and named: the game reads them. Keep UVs and colors: materials are bound at runtime.
  await run('gltf-transform', ['optimize', raw, tmp, '--compress', 'meshopt', '--flatten', 'false', '--join', 'false', '--instance', 'false',
    '--palette', 'false', '--simplify', 'false', '--prune-attributes', 'false', '--texture-compress', 'false']);
  await rename(tmp, opt); // swap in one move, so an open page never reads half a file
  const kb = async (f) => ((await stat(f)).size / 1024).toFixed(0);
  console.log(`model   ${name.padEnd(18)} ${m[1].padStart(5)} objects ${m[2].padStart(7)} tris  ${await kb(raw)} KB -> ${await kb(opt)} KB`);
}

const queue = want.length ? models.filter((n) => want.includes(n)) : [...models];
const errors = [];
await Promise.all(Array.from({ length: Math.min(queue.length, Math.max(2, availableParallelism() >> 1)) }, async () => {
  for (let n; (n = queue.shift());) await buildModel(n).catch((e) => errors.push(e));
}));
const built = (await readdir(out)).filter((f) => f.endsWith('.glb')).map((f) => basename(f, '.glb')).filter((n) => models.includes(n)).sort();
await writeFile(`${out}/manifest.json`, JSON.stringify(built) + '\n');
for (const e of errors) console.error(`\n${e.message}`);
console.log(`done in ${((performance.now() - t0) / 1000).toFixed(1)} s${errors.length ? `, ${errors.length} FAILED` : ''}`);
process.exit(errors.length ? 1 : 0);
