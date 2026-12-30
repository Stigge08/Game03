// What calling in fire looks like (shared/strike.js): the flare on its way, burning on its spot in the colour of what was
// asked for, the shells coming down, and the jet. What they do when they land is a blast like any other (blast.js).
import * as THREE from 'three';
import { CALLS, flareAt, lastsOf } from '/shared/strike.js';
import { heightAt, waterAt } from '/shared/terrain.js';
import { SHADE } from './light.js';
import { makeJet } from './plane.js';

const rnd = (a, b) => a + Math.random() * (b - a), JET = { speed: 165, high: 95 }, TRAIL = { lasts: 3 }, lit = () => SHADE.bright.value.y, v = new THREE.Vector3();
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
      const { f, C } = q; q.t += dt; if (q.t > q.till) return false; const fly = q.t < f.lasts, [x, y, z] = fly ? flareAt(f, q.t) : [f.tx, f.ty + 0.12, f.tz], w = waterAt(map, x, z); q.x = x; q.y = fly ? y : Math.max(y + 0.28, (w ?? -1e9) + 0.1); q.z = z; const dim = Math.min(1, (q.till - q.t) / 1.5) * (0.82 + 0.18 * Math.sin(q.t * 31) * Math.sin(q.t * 19)); q.power = dim; B.signals.push({ x, y: q.y + 1.2, z, p: 8 * dim, c: C.colour.map((k) => 0.25 + 0.85 * k) });
      const e = this.world.nearer(eye, q), far = Math.hypot(x - e.x, z - e.z); if (fly || far > 900) return true; q.n += dt * (far < 200 ? 22 : 12); const L = C.colour, tint = [0.16 + 0.6 * L[0], 0.16 + 0.6 * L[1], 0.16 + 0.6 * L[2]], big = 1.3 + Math.min(3.2, far / 75);   // (a column of smoke, wider the further off, so that everyone sees where the shells will land)
      while (q.n > 1) { q.n--; this.fight.bit({ x: x + rnd(-0.03, 0.03), y: q.y + 0.08, z: z + rnd(-0.03, 0.03), vx: rnd(-0.08, 0.08), vy: rnd(2.6, 3.2) * (0.8 + 0.2 * big), vz: rnd(-0.08, 0.08), wind, life: rnd(5, 8.5), size: 0.06 * big, grow: rnd(0.3, 0.55) * big, c: tint, a: 0.75, drag: 0.4, lift: 0.3 }); if (far < 120) this.fight.bit({ x, y: q.y, z, vx: rnd(-1.3, 1.3), vy: rnd(0.8, 3), vz: rnd(-1.3, 1.3), life: rnd(0.2, 0.5), size: 0.005, c: [3 + 5 * L[0], 3 + 5 * L[1], 3 + 5 * L[2]], a: 0, kind: 3, fall: 7, drag: 1 }); }
      return true;
    });
    this.shells = this.shells.filter((q) => { q.t -= dt; return q.t > 0; });
    this.jets = this.jets.filter((j) => { j.t += dt; const s = Math.sin(j.a), c = Math.cos(j.a), d = j.t * JET.speed, pull = Math.max(0, j.t - 1.2), up = 4 * pull * pull + Math.max(0, -j.t - 2) * 7; j.o.visible = d > -1700; j.o.position.set(j.x + s * d, j.y + up, j.z + c * d); j.o.rotation.set(-Math.min(0.5, pull * 0.16), j.a, Math.min(1.1, pull * 0.5) * (pull > 0 ? 1 : 0), 'YXZ'); if (j.o.visible && !j.heard && d > -900) { j.heard = true; j.voice = this.sound?.jet(); } j.voice?.at(j.o.position.x, j.o.position.y, j.o.position.z); if (d < 1900) return true; this.world.scene.remove(j.o); j.voice?.end(); return false; });
  }
  // worked out from its flight, not from puffs: it goes too fast for those to join up
  trail(q, S, eye) {
    const { f, C, t } = q, e = eye || q, from = Math.max(0, t - TRAIL.lasts), to = Math.min(t, f.lasts); if (from >= to) return; const n = Math.max(2, Math.ceil((to - from) * 14)), w = this.fight.wind(), day = lit(), L = C.colour, at = (k) => { const s = from + (to - from) * k / n, old = t - s, [x, y, z] = flareAt(f, s); return [x + w[0] * old * 0.5, y + old * 0.12, z + w[1] * old * 0.5, old]; }; let a = at(0);
    for (let k = 1; k <= n; k++) { const b = at(k), old = (a[3] + b[3]) / 2, wide = (o) => 0.05 + 0.14 * Math.sqrt(o), hide = 0.55 * (1 - old / TRAIL.lasts) ** 1.3 * Math.min(1, Math.max(0, Math.hypot(a[0] - e.x, a[1] - e.y, a[2] - e.z) - 2) / 12); if (hide > 0.004) S.streak(a[0], a[1], a[2], b[0], b[1], b[2], wide(a[3]), wide(b[3]), (0.4 + 0.25 * L[0]) * day, (0.4 + 0.25 * L[1]) * day, (0.4 + 0.25 * L[2]) * day, hide);   // (not across the view of whoever fired it; with 0 it would be drawn as light)
      a = b; }
    if (t < f.lasts) { const [x, y, z] = flareAt(f, Math.max(0, t - 0.035)); S.streak(x, y, z, q.x, q.y, q.z, 0.01, 0.05, 5 * L[0] + 1, 5 * L[1] + 1, 5 * L[2] + 1, 0, 1); }
  }
  draw(S, eye = this.eye) {
    // the flare: a point that burns nearly white, with only a breath of its colour round it. Both keep a few dots' size on
    // the screen, so that it is seen from far off and is never a ball. Behind it hangs the thin trail of its flight
    for (const q of this.flares) {
      if (q.x === undefined) continue; const L = q.C.colour, e = eye, away = e ? Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z) : 45, p = q.power, hot = (k) => 14 * p * (0.12 + 0.88 * L[k]), soft = (k) => (0.6 + Math.min(1.4, away / 110)) * p * L[k];
      const y = q.y + (q.t < q.f.lasts ? 0 : away * 0.007);   // (far off it is drawn larger than it is, and must not sink into the ground)
      S.puff(q.x, y, q.z, 0.11 + away * 0.0085, hot(0), hot(1), hot(2)); S.puff(q.x, y, q.z, 0.26 + away * 0.019, soft(0), soft(1), soft(2), 0, 0, 1); this.trail(q, S, eye);
    }
    for (const { e, C, t } of this.shells) { const bomb = C.long > 0, sp = bomb ? 120 : C.steep < 0.5 ? 330 : 210, s = bomb ? 0.6 : C.steep, c = Math.sqrt(1 - s * s), dx = Math.sin(e.from) * c, dz = Math.cos(e.from) * c, d = t * sp, len = bomb ? 1.4 : 13; if (d > 420) continue; const x = e.x - dx * d, y = e.y + s * d, z = e.z - dz * d; if (bomb) S.streak(x, y, z, x - dx * len, y + s * len, z - dz * len, 0.16, 0.12, 0.04, 0.045, 0.04, 1); else { S.streak(x - dx * len, y + s * len, z - dz * len, x, y, z, 0.03, 0.09, 4, 2, 0.7, 0, 1); S.puff(x, y, z, 0.35, 5, 2.8, 1.1); } }
    for (const j of this.jets) if (j.o.visible) for (const k of [-0.86, 0.86]) { v.set(k, -0.12, -2.4).applyMatrix4(j.o.matrixWorld); S.puff(v.x, v.y, v.z, 0.55, 6, 3.2, 1.5); }
  }
}
