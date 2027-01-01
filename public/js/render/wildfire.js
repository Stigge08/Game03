// The fires in the grass and the woods, as they are seen: flames and smoke over the squares that burn (shared/fire.js),
// the black ground they leave (SHADE.ash, which the land and the grass read), charred trees, light and crackling.
import * as THREE from 'three';
import { wraps } from './edge.js';
import { ASH, GREEN, PLOT, aged, bare, lasts, midOf, rooted } from '/shared/fire.js';
import { heightAt } from '/shared/terrain.js';
import { KINDS } from '/shared/trees.js';
import { SHADE } from './light.js';
import { FILMS } from './films.js';
import { Q } from './quality.js';

const rnd = (a, b) => a + Math.random() * (b - a), ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const FLAMES = 230, SMOKE = 46;   // a second, for all fires together, where there are no films; with them a ninth of the smoke, and
const SPARKS = 26, GROUND = 5, UP = 3, MOST = 330, FULL = 0.6, SMOKY = 0.25, WIDE = 28, WIND = [0.83, 0.55];   // GROUND, UP: flames on the ground of a square, and up a tree
const WAY = new THREE.Vector3();
export class Wildfires {
  constructor(world) { this.world = world; this.near = null; }
  setMap(map) {
    this.map = map; this.w = Math.round(map.size / PLOT); this.plots = new Map(); this.next = this.due = this.dueSmoke = 0; this.near = null; this.columns = new Map(); this.thin = 1; this.texture?.dispose(); const n = this.w;
    this.data = new Uint8Array(n * n * 2); const t = (this.texture = new THREE.DataTexture(this.data, n, n, THREE.RGFormat)); t.minFilter = t.magFilter = THREE.LinearFilter; wraps(t, map); t.unpackAlignment = 1; t.needsUpdate = true; SHADE.ash.value = t; SHADE.ashSpan.value.set(map.half, 1 / map.size);
  }
  // fire: square -> the second it caught; now: the match's clock in seconds
  // camera: so that only flames it may see are counted
  update(fire, now, dt, eye, camera = null) {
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
    this.near = near; F.blasts.wild = lw > 0 ? [{ x: lx / lw, y: ly / lw + Math.min(3, 0.7 + big * 0.06), z: lz / lw, size: Math.min(4, 0.8 * Math.sqrt(big)) }] : null; if (!sum) return;
    const wind = F.wind(), few = Math.max(1, sum * 14 / FLAMES) ** 0.3; if (FILMS.ready) { const way = camera && !this.world.second ? camera.getWorldDirection(WAY) : null; this.burn(F, list, dt, eye, way); this.rise(F, list, wind, dt, eye, way); }
    // what is thrown up at random, shared by all squares: a small fire gets all it needs, a big one spreads it
    const pick = () => { let q = Math.random() * sum; for (const p of list) if ((q -= p.share) <= 0) return p; return list[list.length - 1]; };
    if (!FILMS.ready) for (this.due += Math.min(FLAMES, sum * 14) * dt; this.due > 1; this.due--) this.flame(F, pick(), wind, few);
    else for (this.due += Math.min(SPARKS, sum * 4) * dt; this.due > 1; this.due--) this.spark(F, pick(), wind);
    for (this.dueSmoke += Math.min(FILMS.ready ? SMOKE / 9 : SMOKE, sum * 3.2) * dt; this.dueSmoke > 1; this.dueSmoke--) this.smoke(F, pick(), wind, few);
  }
  // Where flames stand in a square, worked out once: places spread over it that catch one after the other, downwind last, so
  // that a line of fire walks through it and on into the next; up the trees, from the foot to the top. s: when, d: how long
  places(p) {
    const { map } = this, T = map.trees, out = []; let n = p.c * 7 + 3; const luck = () => { n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff; return (n >> 8) / 0x7fffff; }, r = (a, b) => a + luck() * (b - a);
    for (let i = 0; i < GROUND; i++) {
      const x = p.x + (i % 3 - 1) * 1.35 + r(-0.6, 0.6), z = p.z + (i < 3 ? -1 : 1) * 1 + r(-0.7, 0.7), on = ((x - p.x) * WIND[0] + (z - p.z) * WIND[1]) / 2.4; if (bare(map, x, z)) continue;
      const s = Math.max(0, 2.6 + on * 2.4 + r(-0.5, 0.5)), line = i % 2 === 0;   // (every other one a piece of the line of fire, the rest single flames before and behind it)
      const k = (line ? r(4, 5.8) : r(1.4, 2.4)) * (p.wood ? 1.2 : 1);
      out.push({ film: line ? 'fire_front' : 'fire', high: line ? 0.5 : 1, x, y: heightAt(map, x, z) - 0.06, z, s, d: p.wood ? r(15, 30) : r(5.5, 8), k, tall: r(0.8, 1.35), id: r(0, 9), tree: -1, r: 0 });
    }
    for (const k of p.trees.slice(0, 2)) {
      const tall = KINDS[T.kind[k]].tall * T.scale[k], wide = KINDS[T.kind[k]].crown * T.scale[k], from = r(1.5, 4);
      for (let i = 0; i < UP; i++) { const h = i * 0.27 + r(0.02, 0.1); out.push({ film: 'fire_tree', high: 2, x: T.x[k], y: T.y[k] + h * tall, z: T.z[k], s: from + i * 2.8, d: r(11, 21), k: Math.max(1.8, tall * 0.28, wide * 1.3) * (1.1 - 0.5 * h), tall: r(0.9, 1.15), id: r(0, 9), tree: k, r: wide * 0.5 * (1 - h), a: r(-0.9, 0.9) }); }
    }
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(luck() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out;   // (any first few of them are spread over the whole square)
  }
  // The flames, as cards that stand (fight.js, stand). Far off one larger flame does for many; what all of them cover of
  // the picture is held to FULL screens, by drawing fewer and not by stopping: that is what the graphics chip pays for.
  burn(F, list, dt, eye, way) {
    const down = this.map.trees?.down, S = F.stand; let cover = 0, n = 0; const thin = (this.thin ??= 1); list.sort((a, b) => a.far - b.far);
    for (const p of list) {
      const seen = !way || (p.x - eye.x) * way.x + (p.y + 3 - eye.y) * way.y + (p.z - eye.z) * way.z > 0.4 * p.far - 4, e = this.world.nearer(eye, p);
      const P = (p.places ??= this.places(p)), some = Math.max(1, P.length * Math.min(1, 42 / p.far)), k = Math.sqrt(P.length / some) ** 0.8;
      for (let i = 0; i < P.length && i < some; i++) {
        const o = P[i], t = p.t - o.s; if (o.tree >= 0 && down.has(o.tree)) continue;
        let on = ease(0, 1.3, t) * (1 - ease(o.d * 0.55, o.d, t)); if (!i) on = Math.max(on, Math.min(1, p.power) * Math.min(1, p.far / 60)); on *= Math.min(1, some - i); if (on < 0.02) continue;
        let { x, z } = o; if (o.r) { const a = Math.atan2(e.x - x, e.z - z) + o.a; x += Math.sin(a) * o.r; z += Math.cos(a) * o.r; }   // (on the side of the crown that is seen)
        const size = o.k * Math.min(k, o.tree >= 0 ? 1.25 : 2.2) * (0.4 + 0.6 * on), d2 = (x - e.x) ** 2 + (o.y - e.y) ** 2 + (z - e.z) ** 2;
        if (!this.world.second && on * ease(0.6, 0.6 + size * 0.8, Math.sqrt(d2)) < 0.25) continue;   // (right before the eye it is faded away in films.js, and would still be worked out for the whole screen)
        const wide = Math.min(1, size * size * o.tall * o.high * 0.7 / (2.6 * Math.max(d2, 1))); if (seen) cover += wide;
        // the small ones far off cost next to nothing: they stay
        on *= Math.min(1, Math.max(0, some * (1 - (1 - thin) * Math.min(1, wide * 25)) - i)); if (on < 0.02 || n++ >= MOST) continue;
        S.push([o.film, x, o.y, z, size, this.clock(o.id), Math.min(1, on * 1.7), null, 1, o.tall * (o.id > 4.5 ? -1 : 1)]);
      }
    }
    this.thin += (Math.min(1, FULL * Q.effects / Math.max(cover, 0.01)) - this.thin) * Math.min(1, dt * 2);
  }
  clock(id) { return SHADE.clock.value * (0.95 + id * 0.03) + id; }
  // The smoke over each 28 m that burn: a column that leans with the wind and is lit from below, and where it ends large
  // clouds that drift off, so that a wood on fire is seen from across the map
  // Smoke over smoke costs more than all the flames: what the columns cover is held to SMOKY screens, the nearest going first.
  rise(F, list, wind, dt, eye, way) {
    const C = this.columns; for (const c of C.values()) c.w = c.wood = c.X = c.Y = c.Z = 0;
    for (const p of list) {
      const key = Math.floor(p.x / WIDE) * 1000 + Math.floor(p.z / WIDE); let c = C.get(key); if (!c) C.set(key, (c = { x: p.x, y: p.y, z: p.z, p: 0, dark: p.wood ? 1 : 0, w: 0, wood: 0, X: 0, Y: 0, Z: 0, id: Math.random() * 9, due: 0, on: 0 }));
      c.w += p.power; c.X += p.x * p.power; c.Y += p.y * p.power; c.Z += p.z * p.power; if (p.wood) c.wood += p.power;
    }
    const k = Math.min(1, dt * 0.7), by = []; for (const [key, c] of C) {
      c.p += (c.w - c.p) * k; if (c.p < 0.05 && !c.w) { C.delete(key); continue; } if (c.w) { c.x += (c.X / c.w - c.x) * k; c.y += (c.Y / c.w - c.y) * k; c.z += (c.Z / c.w - c.z) * k; c.dark += (c.wood / c.w - c.dark) * k; }
      const e = this.world.nearer(eye, c); c.size = 8 + 5 * Math.sqrt(Math.min(c.p, 30)); c.far = Math.hypot(c.x - e.x, c.z - e.z); by.push(c);
    }
    let left = SMOKY * Q.effects; by.sort((a, b) => b.far - a.far); for (const c of by) {
      const { size } = c, g = 0.24 - 0.15 * c.dark, seen = !way || (c.x - eye.x) * way.x + (c.z - eye.z) * way.z > -size * 0.3, cover = Math.min(1.5, size * size * 0.55 / (2.6 * Math.max(c.far * c.far, 1)));
      const room = seen ? Math.min(1, Math.max(0, left / cover)) : 1; if (seen) left -= cover; c.on += (room - c.on) * Math.min(1, dt * 2); const on = Math.min(1, c.p / 4) * (0.5 + 0.3 * c.dark) * c.on;
      if (on > 0.02 && (seen || this.world.second) && c.far > size * 0.15) F.stand.push(['smoke_wild', c.x, c.y + 0.4, c.z, size, this.clock(c.id) * 0.8, on, [g, g * 0.96, g * 0.9], -Math.min(7, 1 + c.p * 0.5), c.id > 4.5 ? -1.15 : 1.15]);
      if (c.far < 70) continue;   // (from below the clouds are hardly seen)
      for (c.due += Math.min(0.6, c.p * 0.05) * dt; c.due > 1; c.due--) {
        const h = size * 0.75, q = g * rnd(0.8, 1.15), at = (i) => wind[i] * h * 0.3 + rnd(-3, 3);
        F.bit({ x: c.x + at(0), y: c.y + h, z: c.z + at(1), vx: wind[0], vy: rnd(1.8, 2.8), vz: wind[1], wind: [wind[0] * 2.2, wind[1] * 2.2], life: rnd(11, 17), size: size * 0.2, grow: size * rnd(0.5, 0.85), c: [q, q * 0.97, q * 0.93], a: 0.4 + 0.3 * c.dark, drag: 0.15, lift: 0.1 });
      }
    }
  }
  spark(F, p, wind) {
    if (p.far > 90) return; const x = p.x + rnd(-2, 2), z = p.z + rnd(-2, 2), h = p.wood ? rnd(0.5, 8) : rnd(0.3, 1.6);
    F.bit({ x, y: p.y + h, z, vx: rnd(-1, 1), vy: rnd(1.5, 4.5), vz: rnd(-1, 1), wind: [wind[0] * 2, wind[1] * 2], life: rnd(1.2, 4), size: rnd(0.004, 0.009), c: [6, 2, 0.35], a: 0, kind: 3, fall: -0.5, drag: 0.7 });
  }
  flame(F, p, wind, few) {
    const far = 1 + p.far / 110, tree = p.trees.length && Math.random() < 0.62 && p.t > 3 ? p.trees[Math.floor(Math.random() * p.trees.length)] : -1, T = this.map.trees; let x = p.x + rnd(-2.3, 2.3), z = p.z + rnd(-2.3, 2.3), y = 0, k = (0.35 + 0.95 * Math.random() ** 1.6) * (0.5 + 0.5 * p.power), up = 1;
    if (tree >= 0 && !T.down.has(tree)) { const tall = KINDS[T.kind[tree]].tall * T.scale[tree], h = Math.random() ** 1.3 * Math.min(0.9, (p.t - 3) / 9), r = KINDS[T.kind[tree]].crown * T.scale[tree] * 0.62 * (1 - h) * (h < 0.08 ? 0.2 : 1), a = rnd(0, 6.28); x = T.x[tree] + Math.cos(a) * r; z = T.z[tree] + Math.sin(a) * r; y = T.y[tree] + h * tall; k = rnd(0.8, 1.6) * (1.15 - 0.5 * h); up = 1.5; } else y = heightAt(this.map, x, z) + 0.05;
    k *= far * few; const l = 0.12 + 0.05 * Math.hypot(...wind); F.bit({ x, y: y - 0.05, z, vx: 0, vy: 0, vz: 0, life: rnd(0.8, 1.9), size: k, crown: up > 1, fire: 1, tongue: up > 1 ? rnd(1.9, 2.8) : rnd(1, 1.9), lean: [wind[0] * l, wind[1] * l] });
    if (p.far < 70 && Math.random() < 0.12) F.bit({ x, y: y + k, z, vx: rnd(-1, 1), vy: rnd(1.5, 4), vz: rnd(-1, 1), wind, life: rnd(0.9, 2.6), size: 0.004, c: [6, 2.4, 0.5], a: 0, kind: 3, fall: -0.6, drag: 0.8 });   // (sparks going up)
  }
  smoke(F, p, wind, few) { const k = (p.wood ? 1.5 : 1) * few * (1 + p.far / 130), g = p.wood ? rnd(0.05, 0.12) : rnd(0.16, 0.34); F.bit({ x: p.x + rnd(-2, 2), y: p.y + rnd(0.6, 1.4) + (p.wood ? rnd(2, 9) : 0), z: p.z + rnd(-2, 2), vx: rnd(-0.3, 0.3), vy: rnd(1.5, 3), vz: rnd(-0.3, 0.3), wind, life: rnd(4, 8), size: 0.7 * k, grow: rnd(1.8, 3.4) * k, c: [g, g * 0.97, g * 0.93], a: p.wood ? 0.75 : 0.42, thick: p.wood ? 1 : 0, drag: 0.4, lift: 0.55 }); }
}
