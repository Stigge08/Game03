// The physics world (Rapier): the land and the course as solid ground, and what moves freely on it. The soldiers' own
// movement stays in sim.js. For now only browsers run this, for show: what decides a fight must run on the server,
// which can use this same file (no DOM, no Three.js). Vectors are { x, y, z } and rotations { x, y, z, w }.
import { CELL } from './terrain.js';
import { DRAWN } from './course.js';

let R = null, loading = null;
export const loadPhysics = () => (loading ??= import('@dimforge/rapier3d-compat').then(async (m) => { await m.init(); R = m; }).catch((e) => { loading = null; throw e; }));
export const physicsReady = () => !!R;

export const STEP = 1 / 60, GRAVITY = 9.81;
// what touches what: [is, touches]. Limbs meet the trunk but not their neighbours, which overlap where they join.
const G = { WORLD: 1, LOOSE: 2, TRUNK: 4, THIGH: 8, ARM: 16, SHIN: 32, UPPER: 64 }, ALL = 0xffff;
const groups = (is, touches) => ((is << 16) | touches) >>> 0;
const PART = (name) => /^(lowerarm|hand)/.test(name) ? [G.ARM, G.WORLD | G.LOOSE | G.TRUNK | G.THIGH] : /^(calf|foot)/.test(name) ? [G.SHIN, G.WORLD | G.LOOSE | G.SHIN] : /^thigh/.test(name) ? [G.THIGH, G.WORLD | G.LOOSE | G.ARM] : /^upperarm/.test(name) ? [G.UPPER, G.WORLD | G.LOOSE] : [G.TRUNK, G.WORLD | G.LOOSE | G.ARM];

export const qMul = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
export const qInv = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
export const qTurn = (q, v) => { const r = qMul(qMul(q, { ...v, w: 0 }), qInv(q)); return { x: r.x, y: r.y, z: r.z }; };
const less = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

export class Physics {
  constructor(map) {   // after loadPhysics()
    this.map = map; this.world = new R.World({ x: 0, y: -GRAVITY, z: 0 }); this.world.timestep = STEP; this.acc = 0; this.moving = new Set(); this.falling = 0;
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
  // Runs as many fixed steps as dt holds; read() then gives places between the last two, so any frame rate looks smooth.
  step(dt) {
    this.acc = Math.min(this.acc + dt, STEP * 4);
    for (; this.acc >= STEP - 1e-9; this.acc -= STEP) { for (const m of this.moving) { m.p = m.body.translation(); m.q = m.body.rotation(); } if (this.moving.size) this.world.step(); }
  }
  read(m) {
    const k = Math.max(0, Math.min(1, this.acc / STEP)), p = m.body.translation(), q = m.body.rotation(), a = m.p, b = m.q, s = b.x * q.x + b.y * q.y + b.z * q.z + b.w * q.w < 0 ? -k : k, j = 1 - k;
    const o = { x: b.x * j + q.x * s, y: b.y * j + q.y * s, z: b.z * j + q.z * s, w: b.w * j + q.w * s }, l = Math.hypot(o.x, o.y, o.z, o.w) || 1; o.x /= l; o.y /= l; o.z /= l; o.w /= l;
    return { p: { x: a.x * j + p.x * k, y: a.y * j + p.y * k, z: a.z * j + p.z * k }, q: o };
  }
  add(desc, collider) { const body = this.world.createRigidBody(desc), m = { body, p: body.translation(), q: body.rotation() }; this.world.createCollider(collider, body); this.moving.add(m); return m; }
  remove(m) { if (this.moving.delete(m)) this.world.removeRigidBody(m.body); }

  // the height of the ground under a point, or null
  ground(x, z, from = 1000) { const hit = this.world.castRay(new R.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 2000, true, undefined, groups(ALL, G.WORLD)); return hit ? from - hit.timeOfImpact : null; }

  // a small thrown thing (a capsule along its own Y)
  thrown(p, q, v, spin, { half = 0.025, radius = 0.032, mass = 0.4 } = {}) {
    return this.add(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v.x, v.y, v.z).setAngvel(spin).setAngularDamping(1.5).setLinearDamping(0.05).setCcdEnabled(true),
      R.ColliderDesc.capsule(half, radius).setMass(mass).setFriction(0.8).setRestitution(0.3).setCollisionGroups(groups(G.LOOSE, ALL)));
  }

  // A body gone limp. data: the workbench's ragdoll file. pose: { bone: { p, q } } in the world, for each body's bone.
  // links: { child bone: { q: its parent bone's rotation in the world now, rest: its own local rotation at rest } } (the
  // joint limits count from rest). v: the velocity it falls with; push: an extra kick on the trunk, m/s.
  ragdoll(data, pose, links, v, push = null) {
    const parts = {};
    for (const b of data.bodies) {
      const { p, q } = pose[b.bone], c = b.center, e = b.halfExtents, [is, touches] = PART(b.name), u = push && is === G.TRUNK ? push : { x: 0, y: 0, z: 0 };
      parts[b.name] = this.add(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v.x + u.x, v.y + u.y, v.z + u.z).setLinearDamping(0.1).setAngularDamping(0.8).setAdditionalSolverIterations(4).setSoftCcdPrediction(0.15),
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
      return { child: j.child, parent: j.parent, a1, f1 };
    });
    return { parts, joints };
  }
  free() { this.moving.clear(); this.world?.free(); this.world = null; }
}
