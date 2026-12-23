// What calling in fire looks like (shared/strike.js): the flare on its way, burning on its spot in the colour of what was
// asked for, the shells coming down, and the jet. What they do when they land is a blast like any other (blast.js).
import * as THREE from 'three';
import { CALLS, flareAt, lastsOf } from '/shared/strike.js';
import { heightAt, waterAt } from '/shared/terrain.js';
import { SHADE } from './light.js';
import { makeJet } from './plane.js';

const rnd = (a, b) => a + Math.random() * (b - a), JET = { speed: 165, high: 95 }, v = new THREE.Vector3();
export class StrikeView {
  constructor(world, fight, sound) { this.world = world; this.fight = fight; this.sound = sound; this.flares = []; this.shells = []; this.jets = []; }
  clear() { for (const j of this.jets) this.world.scene.remove(j.o); this.flares = []; this.shells = []; this.jets = []; }
  // f: as flareOf makes it, or as told; team: whose; base: where that side starts (it decides which way the plane comes)
  flare(f, team, base) {
    const C = CALLS[f.call]; if (!C) return; f.lasts ??= lastsOf(f.x, f.z, f.tx, f.tz); this.flares.push({ f, C, team, t: 0, n: 0, till: f.lasts + C.after + C.shells * C.every + 1.5 }); this.sound?.flare(f.x, f.y, f.z);
    for (let i = 0; i < 7; i++) this.fight.bit({ x: f.x, y: f.y + 0.1, z: f.z, vx: rnd(-0.7, 0.7), vy: rnd(0.8, 3), vz: rnd(-0.7, 0.7), wind: this.fight.wind(), life: rnd(0.6, 1.3), size: 0.06, grow: rnd(0.3, 0.6), c: [0.6, 0.6, 0.6], a: 0.35, drag: 3 });
    if (C.long) { const o = makeJet(), a = base ? Math.atan2(f.tx - base.x, f.tz - base.z) : Math.atan2(f.tx - f.x, f.tz - f.z); this.world.scene.add(o); this.jets.push({ o, a, x: f.tx, z: f.tz, y: Math.max(heightAt(this.world.map, f.tx, f.tz), 0) + JET.high, t: -(f.lasts + C.after) + 0.9 }); }   // (t: 0 when it is right over the spot, a little before the first bomb lands)
  }
  shell(e) { const C = CALLS[e.call]; if (C) { this.shells.push({ e, C, t: e.ticks / 60, all: Math.max(0.2, e.ticks / 60) }); this.sound?.whistle(e.x, e.y, e.z, e.ticks / 60, C.steep, C.blast); } }
  // how near the next shell lands to (x, z), in metres: to warn whoever stands there
  danger(x, z) { let d = 1e9; for (const q of this.shells) d = Math.min(d, Math.hypot(q.e.x - x, q.e.z - z)); for (const q of this.flares) if (q.t > q.f.lasts) d = Math.min(d, Math.max(0, Math.hypot(q.f.tx - x, q.f.tz - z) - q.C.wide - q.C.long)); return d; }
  update(dt, eye) {
    this.eye = eye; const wind = this.fight.wind(), { map } = this.world, B = this.fight.blasts; B.signals = [];
    this.flares = this.flares.filter((q) => {
      const { f, C } = q; q.t += dt; if (q.t > q.till) return false; const fly = q.t < f.lasts, [x, y, z] = fly ? flareAt(f, q.t) : [f.tx, f.ty + 0.12, f.tz], w = waterAt(map, x, z); q.x = x; q.y = fly || w === null ? y : Math.max(y, w + 0.1); q.z = z; const dim = Math.min(1, (q.till - q.t) / 1.5) * (0.82 + 0.18 * Math.sin(q.t * 31) * Math.sin(q.t * 19)); q.power = dim; B.signals.push({ x, y: q.y + 0.5, z, p: 7 * dim, c: C.colour });
      const far = Math.hypot(x - eye.x, z - eye.z); if (far > 900) return true; q.n += dt * (fly ? 26 : far < 200 ? 9 : 5); const L = C.colour, tint = [0.09 + 0.75 * L[0], 0.09 + 0.75 * L[1], 0.09 + 0.75 * L[2]], big = 1 + Math.min(1.2, far / 220);   // (a marker has to be seen from where it was fired)
      while (q.n > 1) { q.n--; const s = fly ? 0.5 : 1; this.fight.bit({ x: x + rnd(-0.15, 0.15), y: q.y + 0.1, z: z + rnd(-0.15, 0.15), vx: rnd(-0.3, 0.3), vy: fly ? rnd(-0.4, 0.4) : rnd(2.2, 4) * big, vz: rnd(-0.3, 0.3), wind, life: fly ? rnd(0.8, 1.6) : rnd(4, 7.5), size: 0.16 * s, grow: rnd(1.3, 2.6) * s * big, c: tint, a: fly ? 0.3 : 0.75, thick: fly ? 0 : 1, drag: 0.5, lift: fly ? 0 : 0.35 }); if (!fly && far < 120) this.fight.bit({ x, y: q.y, z, vx: rnd(-1.6, 1.6), vy: rnd(1, 3.6), vz: rnd(-1.6, 1.6), life: rnd(0.2, 0.6), size: 0.005, c: [2 + 5 * L[0], 2 + 5 * L[1], 2 + 5 * L[2]], a: 0, kind: 3, fall: 7, drag: 1 }); }
      return true;
    });
    this.shells = this.shells.filter((q) => { q.t -= dt; return q.t > 0; });
    this.jets = this.jets.filter((j) => { j.t += dt; const s = Math.sin(j.a), c = Math.cos(j.a), d = j.t * JET.speed, pull = Math.max(0, j.t - 1.2), up = 4 * pull * pull + Math.max(0, -j.t - 2) * 7; j.o.visible = d > -1700; j.o.position.set(j.x + s * d, j.y + up, j.z + c * d); j.o.rotation.set(-Math.min(0.5, pull * 0.16), j.a, Math.min(1.1, pull * 0.5) * (pull > 0 ? 1 : 0), 'YXZ'); if (j.o.visible && !j.heard && d > -900) { j.heard = true; j.voice = this.sound?.jet(); } j.voice?.at(j.o.position.x, j.o.position.y, j.o.position.z); if (d < 1900) return true; this.world.scene.remove(j.o); j.voice?.end(); return false; });
  }
  draw(S) {
    const day = 1 - 0.55 * SHADE.night.value; for (const q of this.flares) { if (q.x === undefined) continue; const L = q.C.colour, e = this.eye, away = e ? Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z) : 45, near = Math.min(1, away / 45), wide = Math.max(1, away / 90), p = q.power * (0.25 + 0.75 * near); S.puff(q.x, q.y, q.z, (0.07 + 0.1 * near) * wide, 9 * (0.35 + L[0]), 9 * (0.35 + L[1]), 9 * (0.35 + L[2])); S.puff(q.x, q.y, q.z, (0.5 + near) * wide, 1.7 * L[0] * p, 1.7 * L[1] * p, 1.7 * L[2] * p, 0, 0, 1); S.puff(q.x, q.y, q.z, (1.5 + 3.5 * near) * wide, 0.22 * L[0] * p * day, 0.22 * L[1] * p * day, 0.22 * L[2] * p * day, 0, 0, 1); }
    for (const { e, C, t } of this.shells) { const bomb = C.long > 0, sp = bomb ? 120 : C.steep < 0.5 ? 330 : 210, s = bomb ? 0.6 : C.steep, c = Math.sqrt(1 - s * s), dx = Math.sin(e.from) * c, dz = Math.cos(e.from) * c, d = t * sp, len = bomb ? 1.4 : 13; if (d > 420) continue; const x = e.x - dx * d, y = e.y + s * d, z = e.z - dz * d; if (bomb) S.streak(x, y, z, x - dx * len, y + s * len, z - dz * len, 0.16, 0.12, 0.04, 0.045, 0.04, 1); else { S.streak(x - dx * len, y + s * len, z - dz * len, x, y, z, 0.03, 0.09, 4, 2, 0.7, 0, 1); S.puff(x, y, z, 0.35, 5, 2.8, 1.1); } }
    for (const j of this.jets) if (j.o.visible) for (const k of [-0.86, 0.86]) { v.set(k, -0.12, -2.4).applyMatrix4(j.o.matrixWorld); S.puff(v.x, v.y, v.z, 0.55, 6, 3.2, 1.5); }
  }
}
