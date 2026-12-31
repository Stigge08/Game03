// Works out what is solid of the hangar ship from the workbench's walking surface, as the same upright parts houses are made of
// (houses.js: x0 … z1, bottom b0 to b1, top t0 to t1 along `axis`), and writes shared/ship-parts.js. Run it again when the ship's
// shape has changed: node tools/make-ship.js
import { readFileSync, writeFileSync } from 'node:fs';
import { GAPS } from '../shared/grapple.js';
const DIR = new URL('../assets/ships/hangar_ship_generic/', import.meta.url), man = JSON.parse(readFileSync(new URL('manifest.json', DIR)));
const raw = readFileSync(new URL(man.files.walk, DIR)), n = raw.readUInt32LE(12), J = JSON.parse(raw.subarray(20, 20 + n)), BIN = raw.subarray(28 + n);
const read = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], c = { SCALAR: 1, VEC3: 3 }[a.type], [size, get] = { 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] }[a.componentType], at = (v.byteOffset || 0) + (a.byteOffset || 0), step = v.byteStride || size * c; return Array.from({ length: a.count }, (_, k) => Array.from({ length: c }, (_, q) => BIN[get](at + k * step + q * size))); };
const p = J.meshes[0].primitives[0], P = read(p.attributes.POSITION), I = read(p.indices).flat(), T = []; for (let i = 0; i < I.length; i += 3) T.push([P[I[i]], P[I[i + 1]], P[I[i + 2]]]);
const cm = (v) => Math.round(v * 100) / 100;
// what is solid above and below a place: [[bottom, top], …]
function column(x, z) {
  const ys = []; for (const [a, b, c] of T) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, w = 1 - u - v; if (u < 0 || v < 0 || w < 0) continue; ys.push([u * a[1] + v * b[1] + w * c[1], d > 0 ? 1 : -1]); }
  ys.sort((a, b) => a[0] - b[0]); const one = ys.filter((q, i) => !i || q[0] - ys[i - 1][0] > 1e-4 || q[1] !== ys[i - 1][1]); let deep = 0, from = 0; const out = [];   // (counted in and out: things that stand in a floor, or have no underside, leave no hole)
  for (const [y, way] of one) { if (way > 0) { if (!deep++) from = y; } else if (deep && !--deep && y - from > 0.02) { if (out.length && from - out.at(-1)[1] < 0.02) out.at(-1)[1] = y; else out.push([from, y]); } } return deep ? null : out;
}
// (the slanting outside of the hull is taken in steps: only what lies inside it, or on deck, is as exact as it was made)
const fine = P.filter((q) => (Math.abs(q[0]) < 14.3 && q[2] > -86 && q[2] < 57 && q[1] > 0.9) || q[1] > 12.05);
const lines = (k, more) => { const all = [...fine.map((q) => cm(q[k])), ...more].sort((a, b) => a - b), out = []; for (const v of all) if (!out.length || v - out.at(-1) > 0.045) out.push(v); return out; };
const each = (a, b, s) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => a + i * s);
const X = lines(0, [-24.4, -22, -20, -19, -17, -16, -15, 15, 16, 17, 19, 20, 22, 24.4, ...GAPS.filter((g) => !g[2]).flatMap((g) => [g[0] - g[4] - 0.35, g[0] + g[4] + 0.35])]), Z = lines(2, [-90, -87, -84, -80, -76, -72, -68, -62, 56, 58, 62, 64, 70, 76, 83, 90, ...GAPS.filter((g) => !g[3]).flatMap((g) => [g[1] - g[4] - 0.35, g[1] + g[4] + 0.35])]), near = (a, b) => Math.abs(a - b) < 0.03; let odd = 0;
// (the railing is open where the grappling hook holds, as in the picture: render/ship.js)
const gap = (x, z) => GAPS.some(([gx, gz, ox, oz, wide]) => Math.abs((x - gx) * oz - (z - gz) * ox) < wide + 0.35 && Math.abs((x - gx) * ox + (z - gz) * oz) < 0.6);
const cells = []; for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < X.length; i++) {
  const [x0, x1, z0, z1] = [X[i], X[i + 1], Z[j], Z[j + 1]], ex = (x1 - x0) * 0.1, ez = (z1 - z0) * 0.1, C = [[x0 + ex, z0 + ez], [x1 - ex, z0 + ez], [x0 + ex, z1 - ez], [x1 - ex, z1 - ez]].map(([x, z]) => column(x + 0.0007, z + 0.0011)), M = column((x0 + x1) / 2 + 0.0013, (z0 + z1) / 2 + 0.0017); if (!M?.length) { if (!M) odd++; continue; }
  if (gap((x0 + x1) / 2, (z0 + z1) / 2)) for (const c of [M, ...C]) for (const q of c || []) if (q[1] > 12.05 && q[1] < 13.3 && q[0] < 12) q[1] = 12;
  M.forEach(([b, t], k) => { const same = C.every((c) => c?.length === M.length), at = (c, e) => (same ? C[c][k][e] : M[k][e]), end = (a, c) => [a - (c - a) / 8, c + (c - a) / 8], part = { x0, x1, z0, z1 };
    const along = (e) => { const [a, bb, c, d] = [0, 1, 2, 3].map((q) => at(q, e)); return near(a, bb) && near(a, c) && near(a, d) ? null : near(a, bb) && near(c, d) && Math.abs(c - a) < (z1 - z0) ? ['z', ...end(a, c)] : near(a, c) && near(bb, d) && Math.abs(bb - a) < x1 - x0 ? ['x', ...end(a, bb)] : null; };
    const B = along(0), U = along(1), axis = U?.[0] || B?.[0]; Object.assign(part, { b0: b, b1: b, t0: t, t1: t }); if (U && U[0] === axis) { part.t0 = U[1]; part.t1 = U[2]; } if (B && B[0] === axis) { part.b0 = B[1]; part.b1 = B[2]; } if (axis) part.axis = axis;
    if (!k && b < 11.9) { part.b0 = part.b1 = b < 0.5 ? -4 : Math.floor(b / 2) * 2; if (part.t0 === part.t1) delete part.axis; } cells.push(part); });
}
// joined into as few as is easy: along z, then along x
const slope = (p, a, b, l) => (p[b] - p[a]) / l, fits = (p, q, ax) => { const o = ax === 'z' ? 'x' : 'z'; if (!near(p[`${ax}1`], q[`${ax}0`]) || !near(p[`${o}0`], q[`${o}0`]) || !near(p[`${o}1`], q[`${o}1`]) || p.axis !== q.axis) return false; if (p.axis !== ax) return near(p.b0, q.b0) && near(p.b1, q.b1) && near(p.t0, q.t0) && near(p.t1, q.t1); const l = p[`${ax}1`] - p[`${ax}0`], m = q[`${ax}1`] - q[`${ax}0`]; return near(p.b1, q.b0) && near(p.t1, q.t0) && Math.abs(slope(p, 't0', 't1', l) - slope(q, 't0', 't1', m)) < 0.02 && Math.abs(slope(p, 'b0', 'b1', l) - slope(q, 'b0', 'b1', m)) < 0.02; };
function join(list, ax) { const o = ax === 'z' ? 'x' : 'z', out = []; for (const p of [...list].sort((a, b) => a[`${o}0`] - b[`${o}0`] || a[`${ax}0`] - b[`${ax}0`])) { const q = out.findLast((q) => q[`${ax}1`] > p[`${ax}0`] - 0.05 && fits(q, p, ax)); if (q) { q[`${ax}1`] = p[`${ax}1`]; if (q.axis === ax) { q.b1 = p.b1; q.t1 = p.t1; } } else out.push({ ...p }); } return out; }
let parts = join(join(cells, 'z'), 'x'); parts = join(parts, 'z');
// The windows of the tower, which the walking surface has as wall: [x0, x1, z0, z1, from, to], measured on the model. What is in one
// becomes glass: nobody walks through it, but bullets, eyes and whatever is thrown do (meet in bullets.js)
const WINDOWS = [[-11, -10.8, -9.3, 13.7, 22.62, 25.05], [-22, -21.8, -9.3, 13.7, 23.4, 25.05], [-21.7, -11.1, 13.8, 14, 23.4, 25.05], [-21.7, -11.1, -9.6, -9.4, 23.4, 25.05], [-12.3, -12, 0.5, 13, 16.5, 18.2], [-20.4, -12.6, 13.7, 14, 16.5, 18.2]];
for (const [x0, x1, z0, z1, y0, y1] of WINDOWS) {
  let cut = 0; const long = x1 - x0 > z1 - z0 ? 'x' : 'z', [u0, u1] = long === 'x' ? [x0, x1] : [z0, z1], [v0, v1] = long === 'x' ? [z0, z1] : [x0, x1], w = long === 'x' ? 'z' : 'x';
  parts = parts.flatMap((p) => {
    if (p.glass || p.axis || p[`${w}0`] < v0 - 0.06 || p[`${w}1`] > v1 + 0.06 || p[`${long}1`] <= u0 + 0.01 || p[`${long}0`] >= u1 - 0.01 || p.t0 <= y0 || p.b0 >= y1) return [p]; cut++; const a = Math.max(p[`${long}0`], u0), b = Math.min(p[`${long}1`], u1), out = [];
    const piece = (from, to, low, high, more) => { if (to - from > 0.01 && high - low > 0.01) out.push({ ...p, [`${long}0`]: from, [`${long}1`]: to, b0: low, b1: low, t0: high, t1: high, ...more }); };
    piece(p[`${long}0`], a, p.b0, p.t0); piece(b, p[`${long}1`], p.b0, p.t0); piece(a, b, p.b0, Math.min(y0, p.t0)); piece(a, b, Math.max(y1, p.b0), p.t0); piece(a, b, Math.max(p.b0, y0), Math.min(p.t0, y1), { glass: true }); return out;
  }); if (!cut) throw new Error(`no wall at the window ${[x0, x1, z0, z1]}`);
}
const list = parts.map((p) => [p.x0, p.x1, p.z0, p.z1, p.b0, p.b1, p.t0, p.t1].map(cm).concat(p.axis === 'x' ? 1 : p.axis ? 2 : 0, p.glass ? 1 : []));
// (the lift stands still for now, up at the deck: its floor closes the hole there)
list.push([-13.7, 0.2, 36, 54, 11.6, 11.6, 12, 12, 0]);
const places = Object.fromEntries(Object.entries(man.places).map(([k, { position: [x, y, z], quaternion: q }]) => [k, [x, y, z, Math.round(Math.atan2(2 * q[1] * q[3], 1 - 2 * q[1] * q[1]) / (Math.PI / 8)) & 15]]));
writeFileSync(new URL('../shared/ship-parts.js', import.meta.url), `// Made by tools/make-ship.js from the workbench's ship ${man.version}: don't edit it here.\n// What is solid: [x0, x1, z0, z1, bottom at one end and at the other, top at one end and at the other, the way it slopes (0 level, 1 along x, 2 along z), 1 for glass], in metres from the middle of the ship at the water, bow to +z\nexport const PARTS = [\n${list.map((q) => `  ${JSON.stringify(q)},`).join('\n')}\n];\n// Places: [x, y, z, which way, in sixteenths of a turn]\nexport const PLACES = ${JSON.stringify(places, null, 0).replaceAll('],"', '],\n  "')};\n`);
// how well it fits: floors in and on the ship, against the surface itself
let bad = 0, all = 0; for (let k = 0; k < 6000; k++) { const x = ((k * 0.7548776662) % 1 - 0.5) * 38, z = ((k * 0.5698402910) % 1 - 0.5) * 176, c = column(x, z); if (!c) continue; for (const [, t] of c) { if (t < 0.9) continue; all++; if (!list.some((q) => x >= q[0] && x <= q[1] && z >= q[2] && z <= q[3] && Math.abs((q[8] ? q[6] + (q[7] - q[6]) * (q[8] === 1 ? (x - q[0]) / (q[1] - q[0]) : (z - q[2]) / (q[3] - q[2])) : q[6]) - t) < 0.06)) bad++; } }
console.log(`${bad} of ${all} floors differ`); console.log(`${T.length} triangles, ${cells.length} cells (${odd} not closed) -> ${list.length} parts`);
