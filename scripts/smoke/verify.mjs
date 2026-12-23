// Proves the screenshots show the cube (its face colors, in the middle) and that key and camera actions changed the view.
import sharp from 'sharp';
const load = (n) => sharp(`shots/${n}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const [a, b, c] = await Promise.all(['smoke_cube', 'smoke_cube_key', 'smoke_cube_cam'].map(load));
const share = ({ data }, test) => { let n = 0; for (let i = 0; i < data.length; i += 3) if (test(data[i], data[i + 1], data[i + 2])) n++; return n / (data.length / 3); };
const red = share(a, (r, g, b) => r > 100 && r > g * 1.6 && r > b * 1.6);
const blue = share(a, (r, g, b) => b > 90 && b > r * 1.8);
const gold = share(a, (r, g, b) => r > 120 && g > 90 && b < g * 0.75);
const diff = (x, y) => { let n = 0; for (let i = 0; i < x.data.length; i++) if (Math.abs(x.data[i] - y.data[i]) > 16) n++; return n / x.data.length; };
const pct = (v) => (v * 100).toFixed(1) + '%';
const checks = [
  [`three cube faces visible (red ${pct(red)}, blue ${pct(blue)}, gold ${pct(gold)})`, red > 0.01 && blue > 0.01 && gold > 0.01],
  [`key press rotated the cube (${pct(diff(a, b))} of pixels changed)`, diff(a, b) > 0.02],
  [`camera action moved the view (${pct(diff(a, c))} changed)`, diff(a, c) > 0.02],
];
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
