// The fires in the grass and the woods, as they are seen: flames and smoke over the squares that burn (shared/fire.js),
// the black ground they leave (SHADE.ash, which the land and the grass read), charred trees, light and crackling.
import * as THREE from 'three';
import { ASH, GREEN, PLOT, aged, fuel, lasts, midOf, rooted } from '/shared/fire.js';
import { heightAt } from '/shared/terrain.js';
import { KINDS } from '/shared/trees.js';
import { SHADE } from './light.js';
import { FILMS } from './films.js';

const rnd = (a, b) => a + Math.random() * (b - a), ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const FLAMES = 230, SMOKE = 46;   // a second, for all fires together
export class Wildfires {
  constructor(world) { this.world = world; this.near = null; }
  setMap(map) {
    this.map = map; this.w = Math.round(map.size / PLOT); this.plots = new Map(); this.next = this.due = this.dueSmoke = 0; this.near = null; this.texture?.dispose(); const n = this.w;
    this.data = new Uint8Array(n * n * 2); const t = (this.texture = new THREE.DataTexture(this.data, n, n, THREE.RGFormat)); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; SHADE.ash.value = t; SHADE.ashSpan.value.set(map.half, 1 / map.size);
  }
  // fire: square -> the second it caught; now: the match's clock in seconds
  update(fire, now, dt, eye) {
    const { map, plots, data } = this, F = this.world.fight; if (!fire || !F || (!fire.size && !plots.size)) { this.near = null; if (F) F.blasts.wild = null; return; }
    for (const [c, from] of fire) { const p = plots.get(c); if (p) p.from = from; else { const [x, z] = midOf(map, c), trees = rooted(map, c); plots.set(c, { c, from, x, z, y: heightAt(map, x, z), trees, wood: trees.length > 0, black: 0, hot: 0, power: 0, end: lasts(map, c) }); } }
    this.next -= dt; const paint = this.next <= 0, step = 0.12; if (paint) this.next = step; let sum = 0, lx = 0, ly = 0, lz = 0, lw = 0, big = 0, near = null; const list = (this.list ??= []); list.length = 0;
    for (const p of plots.values()) {
      const t = fire.has(p.c) ? aged(p.from, now) : ASH + 9; p.t = t; p.power = ease(0, 2.5, t) * (1 - ease(p.end * 0.55, p.end, t)) * (p.wood ? 1.5 : 1);
      if (paint) {   // (eased, so nothing jumps when old ash is forgotten)
        const black = ease(0.5, 6, t) * (1 - ease(ASH - GREEN, ASH, t)), hot = ease(0.5, 3, t) * (1 - ease(p.end * 0.5, p.end + 14, t)), slow = step / 4; p.black += Math.max(-slow, Math.min(slow, black - p.black)); p.hot += Math.max(-slow, Math.min(slow, hot - p.hot)); data[p.c * 2] = p.black * 255; data[p.c * 2 + 1] = p.hot * 255; this.texture.needsUpdate = true;
        if (p.wood) { const k = Math.min(p.black, ease(4, 20, t) || p.black); for (const i of p.trees) this.world.trees?.char(i, t > ASH ? p.black : k); } if (t > ASH && p.black < 0.004) { data[p.c * 2] = data[p.c * 2 + 1] = 0; for (const i of p.trees) this.world.trees?.char(i, 0); plots.delete(p.c); continue; }
      }
      if (p.power < 0.02) continue; const e = this.world.nearer(eye, p), d2 = (p.x - e.x) ** 2 + (p.y - e.y) ** 2 + (p.z - e.z) ** 2; if (d2 > 810000) continue; p.far = Math.sqrt(d2);
      p.share = p.power / (1 + p.far / 90); sum += p.share; list.push(p); const g = p.power / (40 + d2); lx += p.x * g; ly += p.y * g; lz += p.z * g; lw += g; big += p.power; if (!near || p.far < near.far) near = p;
    }
    this.near = near; F.blasts.wild = lw > 0 ? [{ x: lx / lw, y: ly / lw + 0.7, z: lz / lw, size: Math.min(3.4, 0.7 * Math.sqrt(big)) }] : null; if (!sum) return;
    // a handful of squares share what may be drawn: a small fire gets all it needs, a big one spreads it
    const rate = Math.min(FLAMES, sum * 14) * (FILMS.ready ? 0.42 : 1), pick = () => { let q = Math.random() * sum; for (const p of list) if ((q -= p.share) <= 0) return p; return list[list.length - 1]; }, wind = F.wind(), few = Math.max(1, sum * 14 / FLAMES) ** 0.3;
    for (this.due += rate * dt; this.due > 1; this.due--) this.flame(F, pick(), wind, few);
    for (this.dueSmoke += Math.min(SMOKE, sum * 3.2) * dt; this.dueSmoke > 1; this.dueSmoke--) this.smoke(F, pick(), wind, few);
  }
  flame(F, p, wind, few) {
    const far = 1 + p.far / 110, tree = p.trees.length && Math.random() < 0.62 && p.t > 3 ? p.trees[Math.floor(Math.random() * p.trees.length)] : -1, T = this.map.trees; let x = p.x + rnd(-2.3, 2.3), z = p.z + rnd(-2.3, 2.3), y = 0, k = (0.35 + 0.95 * Math.random() ** 1.6) * (0.5 + 0.5 * p.power), up = 1;
    if (tree >= 0 && !T.down.has(tree)) { const tall = KINDS[T.kind[tree]].tall * T.scale[tree], h = Math.random() ** 1.3 * Math.min(0.9, (p.t - 3) / 9), r = KINDS[T.kind[tree]].crown * T.scale[tree] * 0.62 * (1 - h) * (h < 0.08 ? 0.2 : 1), a = rnd(0, 6.28); x = T.x[tree] + Math.cos(a) * r; z = T.z[tree] + Math.sin(a) * r; y = T.y[tree] + h * tall; k = rnd(0.8, 1.6) * (1.15 - 0.5 * h); up = 1.5; } else y = heightAt(this.map, x, z) + 0.05;
    k *= far * few; const l = 0.12 + 0.05 * Math.hypot(...wind); F.bit({ x, y: y - 0.05, z, vx: 0, vy: 0, vz: 0, life: rnd(0.8, 1.9), size: k, crown: up > 1, fire: 1, tongue: up > 1 ? rnd(1.9, 2.8) : rnd(1, 1.9), lean: [wind[0] * l, wind[1] * l] });
    if (p.far < 70 && Math.random() < 0.12) F.bit({ x, y: y + k, z, vx: rnd(-1, 1), vy: rnd(1.5, 4), vz: rnd(-1, 1), wind, life: rnd(0.9, 2.6), size: 0.004, c: [6, 2.4, 0.5], a: 0, kind: 3, fall: -0.6, drag: 0.8 });   // (sparks going up)
  }
  smoke(F, p, wind, few) { const k = (p.wood ? 1.5 : 1) * few * (1 + p.far / 130), g = p.wood ? rnd(0.05, 0.12) : rnd(0.16, 0.34); F.bit({ x: p.x + rnd(-2, 2), y: p.y + rnd(0.6, 1.4) + (p.wood ? rnd(2, 9) : 0), z: p.z + rnd(-2, 2), vx: rnd(-0.3, 0.3), vy: rnd(1.5, 3), vz: rnd(-0.3, 0.3), wind, life: rnd(4, 8), size: 0.7 * k, grow: rnd(1.8, 3.4) * k, c: [g, g * 0.97, g * 0.93], a: p.wood ? 0.75 : 0.42, thick: p.wood ? 1 : 0, drag: 0.4, lift: 0.55 }); }
}
