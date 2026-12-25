// The physics world (Rapier): the land and the course as solid ground, and what moves freely on it. The soldiers' own
// movement stays in sim.js. For now only browsers run this, for show: what decides a fight must run on the server,
// which can use this same file (no DOM, no Three.js). Vectors are { x, y, z } and rotations { x, y, z, w }.
import { CELL } from './terrain.js';
import { DRAWN } from './course.js';
import { KINDS, near } from './trees.js';
import { partsBy, toWorld } from './houses.js';

let R = null, loading = null;
export const loadPhysics = () => (loading ??= import('@dimforge/rapier3d-compat').then(async (m) => { await m.init(); R = m; }).catch((e) => { loading = null; throw e; }));
export const physicsReady = () => !!R;

export const STEP = 1 / 60, GRAVITY = 9.81, LEAD = { pull: 4, most: 2.2, grip: 9, feet: 14, legs: 200, damp: 0.2, time: 2 };   // LEAD: m/s for each metre off, at most that, how firmly, how firmly the legs are drawn out and kept straight, and for how long (s)
// what touches what: [is, touches]. Limbs meet the trunk but not their neighbours, which overlap where they join.
const G = { WORLD: 1, LOOSE: 2, TRUNK: 4, THIGH: 8, ARM: 16, SHIN: 32, UPPER: 64 }, ALL = 0xffff;
const groups = (is, touches) => ((is << 16) | touches) >>> 0;
const PART = (name) => /^(lowerarm|hand)/.test(name) ? [G.ARM, G.WORLD | G.LOOSE | G.TRUNK | G.THIGH] : /^(calf|foot)/.test(name) ? [G.SHIN, G.WORLD | G.LOOSE | G.SHIN] : /^thigh/.test(name) ? [G.THIGH, G.WORLD | G.LOOSE | G.ARM] : /^upperarm/.test(name) ? [G.UPPER, G.WORLD | G.LOOSE] : [G.TRUNK, G.WORLD | G.LOOSE | G.ARM];

export const qMul = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
export const qInv = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
export const qTurn = (q, v) => { const r = qMul(qMul(q, { ...v, w: 0 }), qInv(q)); return { x: r.x, y: r.y, z: r.z }; };
const less = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

export class Physics {
  // after loadPhysics(). light: a second world with the same ground, for bodies falling far away or out of sight: one step
  // where the other takes two, and fewer rounds. A body costs a quarter there. Its joints come a few cm apart at worst,
  // which is not seen: what is drawn takes the hips' place from it, and only the directions of the rest.
  constructor(map, light = false) {
    this.light = light; this.far = light ? null : new Physics(map, true); this.map = map; this.world = new R.World({ x: 0, y: -GRAVITY, z: 0 }); this.world.timestep = light ? STEP : STEP / 2; this.world.numSolverIterations = light ? 4 : 6; this.acc = 0; this.moving = new Set(); this.falling = 0;
    // the land: the same grid and the same triangles as heightAt(), which Rapier wants column by column
    const n = map.n, h = new Float32Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) h[i * n + j] = map.h[j * n + i];
    const solid = (d) => this.world.createCollider(d.setFriction(0.9).setRestitution(0.1).setCollisionGroups(groups(G.WORLD, ALL)));
    solid(R.ColliderDesc.heightfield(n - 1, n - 1, h, { x: (n - 1) * CELL, y: 1, z: (n - 1) * CELL }));
    const c = map.meta.course;
    if (c) for (const f of DRAWN) {   // the fixtures as drawn: real steps, not the line the soldiers walk
      const x0 = c.x + f.x - f.w / 2, x1 = x0 + f.w, z0 = c.z + f.z, z1 = z0 + f.d, y0 = c.y + f.y0;
      if (f.h0 === f.h1) solid(R.ColliderDesc.cuboid(f.w / 2, (f.h0 - f.y0) / 2, f.d / 2).setTranslation((x0 + x1) / 2, c.y + (f.h0 + f.y0) / 2, (z0 + z1) / 2));
      else solid(R.ColliderDesc.convexHull(new Float32Array([x0, y0, z0, x1, y0, z0, x0, y0, z1, x1, y0, z1, x0, c.y + f.h0, z0, x1, c.y + f.h0, z0, x0, c.y + f.h1, z1, x1, c.y + f.h1, z1])));
    }
    this.world.step();   // (the first step is slow, about 0.1 s: take it now, not in the first fall)
  }
  // Runs as many fixed steps as dt holds, each in two halves (or a limb caught on the stairs is bent too far); read() then gives places between the last two, so any frame rate looks smooth.
  step(dt) {
    this.far?.step(dt); if (this.map.houses) this.broken();
    this.acc = Math.min(this.acc + dt, STEP * 2 + 1e-6);   // (after a late frame they fall a little slower: catching up would make the next one late too)
    for (; this.acc >= STEP - 1e-9; this.acc -= STEP) { for (const m of this.moving) { m.p = m.body.translation(); m.q = m.body.rotation(); } if (this.moving.size) { this.world.step(); if (!this.light) this.world.step(); } }
  }
  read(m) {
    const k = Math.max(0, Math.min(1, this.acc / STEP)), p = m.body.translation(), q = m.body.rotation(), a = m.p, b = m.q, s = b.x * q.x + b.y * q.y + b.z * q.z + b.w * q.w < 0 ? -k : k, j = 1 - k;
    const o = { x: b.x * j + q.x * s, y: b.y * j + q.y * s, z: b.z * j + q.z * s, w: b.w * j + q.w * s }, l = Math.hypot(o.x, o.y, o.z, o.w) || 1; o.x /= l; o.y /= l; o.z /= l; o.w /= l;
    return { p: { x: a.x * j + p.x * k, y: a.y * j + p.y * k, z: a.z * j + p.z * k }, q: o };
  }
  // the trunks near a place become solid the first time something falls there: thousands from the start would be slow
  trunks(x, z, r = 9) { const T = this.map.trees; this.stood ??= new Map(); for (const [k, c] of this.stood) if (T.down.has(k)) { this.world.removeCollider(c, false); this.stood.delete(k); } for (const k of near(this.map, x, z, r)) { if (this.stood.has(k)) continue; const h = KINDS[T.kind[k]].tall * T.scale[k] / 4; this.stood.set(k, this.world.createCollider(R.ColliderDesc.cylinder(h, T.r[k]).setTranslation(T.x[k], T.y[k] + h, T.z[k]).setFriction(0.9).setCollisionGroups(groups(G.WORLD, ALL)))); } }
  // the walls, floors and stairs near a place, likewise; all of them go when other houses stand there
  walls(x, z, r = 9) {
    const V = this.map.houses; if (V !== this.houses) { for (const c of this.built?.values() || []) this.world.removeCollider(c, false); this.built = new Map(); this.houses = V; this.broke = V?.again; } if (!V) return; this.broken();
    for (const [h, p] of partsBy(this.map, x, z, r, true)) { if (this.built.has(p)) continue; const P = []; for (const a of [0, 1]) for (const b of [0, 1]) { const k = p.axis === 'x' ? a : p.axis ? b : 0, [X, Z] = toWorld(h, a ? p.x1 : p.x0, b ? p.z1 : p.z0); P.push(X, h.y + (k ? p.b1 : p.b0), Z, X, h.y + (k ? p.t1 : p.t0), Z); }
      const d = R.ColliderDesc.convexHull(new Float32Array(P)); if (d) this.built.set(p, this.world.createCollider(d.setFriction(0.9).setRestitution(0.1).setCollisionGroups(groups(G.WORLD, ALL)))); }
  }
  // what was blown out of a house is solid no more, and what lay on it falls
  broken() { const n = this.map.houses?.again; if (n === this.broke || this.map.houses !== this.houses) return; this.broke = n; for (const [p, c] of this.built) if (p.off) { this.world.removeCollider(c, true); this.built.delete(p); } for (const m of this.moving) m.body.wakeUp(); }
  add(desc, collider) { const body = this.world.createRigidBody(desc), m = { body, p: body.translation(), q: body.rotation() }; this.world.createCollider(collider, body); this.moving.add(m); return m; }
  remove(m) { if (this.moving.delete(m)) this.world.removeRigidBody(m.body); }

  // the height of the ground under a point, or null
  ground(x, z, from = 1000) { const hit = this.world.castRay(new R.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 2000, true, undefined, groups(ALL, G.WORLD)); return hit ? from - hit.timeOfImpact : null; }

  // a small thrown thing (a capsule along its own Y)
  thrown(p, q, v, spin, { half = 0.025, radius = 0.032, mass = 0.4 } = {}) {
    return this.add(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v.x, v.y, v.z).setAngvel(spin).setAngularDamping(1.5).setLinearDamping(0.05).setCcdEnabled(true),
      R.ColliderDesc.capsule(half, radius).setMass(mass).setFriction(0.8).setRestitution(0.3).setCollisionGroups(groups(G.LOOSE, ALL)));
  }

  // A piece torn off something: a box, or a wheel (round, its axle along x). centre: from where p is, along its own axes; yaw: how the box is turned about its y; hull: points round it instead, for what is neither
  loose(p, q, v, spin, { centre = [0, 0, 0], size = [0, 0, 0], yaw = 0, mass, round = false, hull = null }) {
    const [x, y, z] = size, turn = round ? { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 } : { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    return Object.assign(this.add(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v.x, v.y, v.z).setAngvel(spin).setAngularDamping(round ? 0.5 : 0.8).setLinearDamping(round ? 0.25 : 0.08).setCcdEnabled(true),
      (hull ? R.ColliderDesc.convexHull(hull) : round ? R.ColliderDesc.cylinder(x / 2, z / 2) : R.ColliderDesc.cuboid(x / 2, y / 2, z / 2)).setTranslation(...centre).setRotation(turn).setMass(mass).setFriction(0.8).setRestitution(0.25).setCollisionGroups(groups(G.LOOSE, G.WORLD))), { round });
  }

  // A body gone limp. data: the workbench's ragdoll file. pose: { bone: { p, q } } in the world, for each body's bone.
  // links: { child bone: { q: its parent bone's rotation in the world now, rest: its own local rotation at rest } } (the
  // joint limits count from rest). v: the velocity it falls with; push: an extra kick on the trunk, m/s.
  // fine: solved with more care, for one seen close by (it costs almost twice as much)
  ragdoll(data, pose, links, v, push = null, fine = true) {
    const parts = {}, at = Object.values(pose)[0].p; this.trunks(at.x, at.z); this.walls(at.x, at.z);
    for (const b of data.bodies) {
      const { p, q } = pose[b.bone], c = b.center, e = b.halfExtents, [is, touches] = PART(b.name), u = push && is === G.TRUNK ? push : { x: 0, y: 0, z: 0 };
      parts[b.name] = this.add(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v.x + u.x, v.y + u.y, v.z + u.z).setLinearDamping(0.1).setAngularDamping(0.8).setAdditionalSolverIterations(fine ? 6 : 0).setSoftCcdPrediction(0.15),
        (b.shape === 'box' ? R.ColliderDesc.cuboid(...e) : R.ColliderDesc.capsule(b.halfHeight, b.radius)).setTranslation(...c).setMass(b.mass).setFriction(0.8).setRestitution(0).setCollisionGroups(groups(is, touches)));
    }
    const joints = data.joints.map((j) => {
      const P = pose[j.parent], C = pose[j.child], back = qInv(P.q), a1 = qTurn(back, less(C.p, P.p)), f1 = qMul(back, qMul(links[j.child].q, links[j.child].rest)), O = { x: 0, y: 0, z: 0 }, I = { ...O, w: 1 }, hinge = j.type === 'hinge';
      const J = this.world.createImpulseJoint(hinge ? R.JointData.revolute(a1, O, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(a1, O), parts[j.parent].body, parts[j.child].body, true);
      J.setLocalFrame1(a1, f1); J.setLocalFrame2(O, I); J.setContactsEnabled(false);
      // stiff joints: a body, not a rag. (Rapier's classes have no limits for ball joints, but the set under them does;
      // test/physics.test.js notices if an update changes that.)
      const L = j.limitsDeg, rad = Math.PI / 180, grip = data.bodies.find((b) => b.name === j.child).mass * 0.1;
      if (hinge) { J.setLimits(L.x[0] * rad, L.x[1] * rad); J.configureMotorVelocity(0, grip); }
      else for (const [k, axis] of [['x', R.JointAxis.AngX], ['y', R.JointAxis.AngY], ['z', R.JointAxis.AngZ]]) { J.rawSet.jointSetLimits(J.handle, axis, L[k][0] * rad, L[k][1] * rad); J.rawSet.jointConfigureMotorVelocity(J.handle, axis, 0, grip); }
      // the legs keep a little tension, towards almost straight: without it a runner folds up on his knees
      if (/^(thigh|calf)/.test(j.child)) { const bend = (hinge ? 0.35 : 0.2) * (/_l$/.test(j.child) ? 1 : 0.4) * (Math.abs(L.x[1]) > Math.abs(L.x[0]) ? 1 : -1); if (hinge) J.configureMotorPosition(bend, LEAD.legs, LEAD.legs * LEAD.damp); else for (const [axis, to] of [[R.JointAxis.AngX, bend], [R.JointAxis.AngY, 0], [R.JointAxis.AngZ, 0]]) J.rawSet.jointConfigureMotorPosition(J.handle, axis, to, LEAD.legs, LEAD.legs * LEAD.damp); }
      return { child: j.child, parent: j.parent, a1, f1 };
    });
    return { parts, joints };
  }
  // Leads a falling body to where the match has it lying: the hips at `to`, the neck half a metre beyond towards `way`.
  // Called each frame while it falls; gentle enough to look like the push of the shot.
  lead({ parts }, to, way, dt) {
    const f = Math.sin(way), g = Math.cos(way), all = 1 - Math.exp(-dt * LEAD.grip), feet = parts.neck_01.body.translation().y - parts.pelvis.body.translation().y < 0.3 ? 1 - Math.exp(-dt * LEAD.feet) : 0;
    for (const [name, on, k] of [['pelvis', 0, all], ['spine_01', 0.12, all], ['spine_03', 0.32, all], ['neck_01', 0.52, all], ['calf_l', -0.43, feet], ['calf_r', -0.43, feet], ['foot_l', -0.85, feet], ['foot_r', -0.85, feet]]) {   // (the legs are drawn out behind once he is over, or he ends in a heap on his knees)
      if (!k) continue; const b = parts[name].body, p = b.translation(), v = b.linvel(); let x = (to.x + f * on - p.x) * LEAD.pull, z = (to.z + g * on - p.z) * LEAD.pull; const l = Math.hypot(x, z); if (l > LEAD.most) { x *= LEAD.most / l; z *= LEAD.most / l; }
      b.setLinvel({ x: v.x + (x - v.x) * k, y: v.y, z: v.z + (z - v.z) * k }, false);
    }
  }
  free() { this.far?.free(); this.moving.clear(); this.world?.free(); this.world = null; }
}
