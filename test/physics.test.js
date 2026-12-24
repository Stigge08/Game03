import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEAD, Physics, loadPhysics, qInv, qMul, qTurn } from '../shared/physics.js';
import { LIE } from '../shared/sim.js';
import { blankMap, generate, heightAt } from '../shared/terrain.js';
await loadPhysics();
const dir = new URL('../assets/characters/rugged_operator/', import.meta.url), data = JSON.parse(readFileSync(new URL('rugged_operator_ragdoll.json', dir)));
const course = () => { const m = blankMap(512); m.meta.course = { x: 40, y: 0, z: -30 }; return m; };
// the soldier standing at rest, from the model itself
function standing(x, y, z) {
  const b = readFileSync(new URL('rugged_operator_lod0.glb', dir)), { nodes } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), parent = new Map(), V = (a) => ({ x: a?.[0] || 0, y: a?.[1] || 0, z: a?.[2] || 0 }), Q = (a) => (a ? { x: a[0], y: a[1], z: a[2], w: a[3] } : { x: 0, y: 0, z: 0, w: 1 });
  nodes.forEach((n) => n.children?.forEach((c) => parent.set(nodes[c], n))); const at = (n) => { if (!n) return { p: { x, y, z }, q: Q() }; const P = at(parent.get(n)), t = qTurn(P.q, V(n.translation)); return { p: { x: P.p.x + t.x, y: P.p.y + t.y, z: P.p.z + t.z }, q: qMul(P.q, Q(n.rotation)) }; };
  const pose = {}, links = {}; for (const { bone } of data.bodies) { const n = nodes.find((q) => q.name === bone); pose[bone] = at(n); links[bone] = { q: at(parent.get(n)).q, rest: Q(n.rotation) }; } return { pose, links };
}
const drop = (P, x, y, z, v = { x: 0, y: 0, z: 0 }) => { const { pose, links } = standing(x, y, z); return P.ragdoll(data, pose, links, v); };

test('the land in the physics world is the land underfoot', () => {
  const map = generate({ size: 512, seedLand: 3 }), P = new Physics(map);
  for (let i = 0; i < 400; i++) { const x = Math.sin(i * 7.1) * 250, z = Math.cos(i * 3.7) * 250; assert.ok(Math.abs(P.ground(x, z) - heightAt(map, x, z)) < 0.01, `at ${x}, ${z}: ${P.ground(x, z)}, not ${heightAt(map, x, z)}`); } P.free();
});
test('a grenade bounces off the course fixtures', () => {
  const P = new Physics(course()), g = P.thrown({ x: 41.5, y: 0.8, z: -26.5 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 12 }, { x: 0, y: 0, z: 0 });   // at the 1 m wall, 5 m along
  for (let i = 0; i < 90; i++) P.step(1 / 60); assert.ok(g.body.translation().z < -25, 'stopped by the wall'); P.free();
});
test('a limp soldier falls flat, stays together, within its joint limits, and comes to rest', () => {
  for (const [name, map, x, z, v] of [['flat', course(), 0, 0, { x: 0, y: 0, z: 0 }], ['running', course(), 0, 0, { x: 0, y: 0, z: 3.5 }], ...[-27.6, -27.3, -27, -26.7, -26.4, -26.1].map((z) => ['stairs', course(), 38.5, z, { x: 0, y: 0, z: 1 }])]) {
    const P = new Physics(map), { parts, joints } = drop(P, x, name === 'stairs' ? 0.7 + (z + 27) * 0.62 : 0.02, z, v); let gap = 0, over = 0, peak = 0;
    for (let i = 0; i < 300; i++) {
      P.step(1 / 60); peak = Math.max(peak, over); over = 0;
      for (const j of joints) {
        const A = parts[j.parent].body, B = parts[j.child].body, a = A.translation(), b = B.translation(), t = qTurn(A.rotation(), j.a1); gap = Math.max(gap, Math.hypot(a.x + t.x - b.x, a.y + t.y - b.y, a.z + t.z - b.z));
        const L = data.joints.find((q) => q.child === j.child).limitsDeg; if (i < 60) continue;
        if (/^(calf|lowerarm)/.test(j.child)) { const q = qMul(qInv(qMul(A.rotation(), j.f1)), B.rotation()); let deg = 2 * Math.atan2(q.x, q.w) * 180 / Math.PI; if (deg > 180) deg -= 360; if (deg < -180) deg += 360; over = Math.max(over, L.x[0] - deg, deg - L.x[1], Math.abs(q.y) * 115, Math.abs(q.z) * 115); }
        else if (j.child === 'neck_01' || j.child === 'spine_01') { const q = qMul(qInv(qMul(A.rotation(), j.f1)), B.rotation()), deg = 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI, most = Math.hypot(...['x', 'y', 'z'].map((k) => Math.max(...L[k].map(Math.abs)))); over = Math.max(over, deg - most); }
      }
    }
    const top = Math.max(...Object.values(parts).map((m) => m.body.translation().y)), low = Math.min(...Object.values(parts).map((m) => m.body.translation().y)), speed = Math.hypot(...Object.values(parts.pelvis.body.linvel()));
    const at = parts.pelvis.body.translation(); console.log(`# ${name}: joint gap ${(gap * 100).toFixed(1)} cm, past limits ${peak.toFixed(1)} deg at most and ${over.toFixed(1)} at rest, highest ${top.toFixed(2)} m, moved ${Math.hypot(at.x - x, at.z - z).toFixed(2)} m, speed ${speed.toFixed(2)}`);
    assert.ok(gap < 0.06, `${name}: joints came ${gap} m apart`); assert.ok(over < 8 && peak < 25, `${name}: ${over} degrees past a limit at rest, ${peak} on the way`); assert.ok(low > -0.05, `${name}: sank`); if (name !== 'stairs') assert.ok(top < 0.55, `${name}: still up at ${top}`); assert.ok(speed < 0.3, `${name}: still moving at ${speed}`);
    for (const m of Object.values(parts)) P.remove(m); assert.equal(P.moving.size, 0); P.free();
  }
});
test('time per step with a dozen bodies falling', () => {
  const P = new Physics(course()); for (let i = 0; i < 12; i++) drop(P, i * 1.5 - 8, 0.02, -60); const t = performance.now(); for (let i = 0; i < 120; i++) P.step(1 / 60); const ms = (performance.now() - t) / 120; console.log(`# ${ms.toFixed(2)} ms a step`); assert.ok(ms < 40, `${ms} ms`); P.free();
});
test('a falling body is led to where the match has it lying, and off its knees', () => {
  for (const vz of [0, 2.6]) { const P = new Physics(course()), doll = drop(P, 0, 0.02, 0, { x: 0, y: 0, z: vz }); for (let i = 0; i < 240; i++) { if (i < LEAD.time * 60) P.lead(doll, { x: 0, z: LIE }, 0, 1 / 60); P.step(1 / 60); } const h = doll.parts.pelvis.body.translation(), n = doll.parts.neck_01.body.translation(); assert.ok(Math.hypot(h.x, h.z - LIE) < 0.4 && n.z - h.z > 0.3, `hips ${h.x}, ${h.z}, neck ${n.z}`); assert.ok(h.y < 0.38, `hips up at ${h.y}`); P.free(); }
});

test('far bodies fall in a lighter world: flat, led to the same place, held together well enough, and cheaper', () => {
  const near = new Physics(course()), P = near.far, cost = {}; assert.ok(P.light && !P.far);
  for (const vz of [0, 2.6]) {
    const doll = drop(P, 0, 0.02, 0, { x: 0, y: 0, z: vz }); let gap = 0; for (let i = 0; i < 240; i++) { if (i < LEAD.time * 60) P.lead(doll, { x: 0, z: LIE }, 0, 1 / 60); near.step(1 / 60); for (const j of doll.joints) { const A = doll.parts[j.parent].body, a = A.translation(), b = doll.parts[j.child].body.translation(), t = qTurn(A.rotation(), j.a1); gap = Math.max(gap, Math.hypot(a.x + t.x - b.x, a.y + t.y - b.y, a.z + t.z - b.z)); } }
    const h = doll.parts.pelvis.body.translation(), all = Object.values(doll.parts).map((m) => m.body.translation().y); assert.ok(Math.hypot(h.x, h.z - LIE) < 0.4, `hips ${h.x}, ${h.z}`); assert.ok(Math.max(...all) < 0.55 && Math.min(...all) > -0.05, `between ${Math.min(...all)} and ${Math.max(...all)}`); assert.ok(gap < 0.12, `joints came ${gap} m apart`); for (const m of Object.values(doll.parts)) P.remove(m);
  }
  assert.equal(P.moving.size, 0); for (const [k, W, fine] of [['near', near, true], ['far', P, false]]) { const all = []; for (let i = 0; i < 6; i++) { const { pose, links } = standing(i * 2 - 6, 0.02, -60); all.push(W.ragdoll(data, pose, links, { x: 0, y: 0, z: 0 }, null, fine)); } const t = performance.now(); for (let i = 0; i < 90; i++) W.step(1 / 60); cost[k] = performance.now() - t; for (const r of all) for (const m of Object.values(r.parts)) W.remove(m); }
  console.log(`# far ${(cost.far / 540).toFixed(2)} ms a body, near ${(cost.near / 540).toFixed(2)}`); assert.ok(cost.far < cost.near * 0.7); near.free();
});

test('a wheel and a door torn off fly, land on the ground and come to rest', async () => {
  const read = (n) => JSON.parse(readFileSync(new URL(`../assets/vehicles/${n}/manifest.json`, import.meta.url))), m = read('patrol_generic_wreck'), car = read('patrol_generic');
  assert.equal(m.wreck.of, car.id); assert.equal(m.vehicle.wheelbase, car.vehicle.wheelbase); for (const n of ['engine', 'cab', 'tyre_front_left', 'tyre_rear_right']) assert.ok(m.wreck.effects.some((e) => e.name === n), n);
  await loadPhysics(); const map = blankMap(256); map.meta.course = null; const P = new Physics(map), I = { x: 0, y: 0, z: 0, w: 1 }, g = P.ground(0, 0);
  for (const d of m.wreck.loose.filter((q) => /door_fl|wheel_rl/.test(q.bone))) {
    const b = P.loose({ x: 0, y: g + 1, z: 0 }, I, { x: 5, y: 6, z: 0 }, { x: 2, y: 1, z: 3 }, { centre: d.box.centre, size: d.box.size, yaw: d.box.yawDeg * Math.PI / 180, mass: d.massKg, round: d.bone.startsWith('wheel') }); assert.ok(Math.abs(b.body.mass() - d.massKg) < 0.1); let top = 0;
    for (let i = 0; i < 60 * 14; i++) { if (i > 60 * 9) { b.body.setAngularDamping(5); b.body.setLinearDamping(2.5); } P.step(1 / 60); top = Math.max(top, P.read(b).p.y - g); } const { p } = P.read(b), v = b.body.linvel();
    assert.ok(top > 2, `${d.bone} went up ${top} m`); assert.ok(p.y > g - 0.7 && p.y < g + 1.3, `${d.bone} lies at ${p.y - g} m`); assert.ok(Math.hypot(v.x, v.y, v.z) < 0.1, `${d.bone} still moves`); assert.ok(p.x > 2, 'it went the way it was thrown'); P.remove(b);
  }
  P.free();
});
