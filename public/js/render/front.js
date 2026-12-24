// The war beyond the map, and the storm above it: guns behind the far mountains, smoke, flak, flares and searchlights at
// night, a burning plane coming down; lightning. The aircraft and the tracers are in fleet.js. All of it follows from the
// match's clock (shared/weather.js), so everyone sees the same shell go off at the same moment, and nothing is sent. It is
// a backdrop, never nearer than 1.3 km, and cannot hurt anyone. level, 0..1, is how much of it there is: each player's own
// choice. What can be heard is told once, when it happens (on).
import { Q } from './quality.js';
import * as THREE from 'three';
import { hash, recent } from '/shared/weather.js';
import { Fleet } from './fleet.js';
import { CLOUDS, SHADE, WIND } from './light.js';
import { DOME } from './sky.js';

const LINE = 0.7, SPREAD = 1.5, FIRES = 12;   // where the front lies, seen from the middle of the map (radians), and how far it reaches to each side
const r = (id, k) => hash(id * 17 + k * 7907 + 3), at = (a, d) => [Math.sin(a) * d, Math.cos(a) * d], bump = (v, m, w) => Math.exp(-(((v - m) / w) ** 2)), along = (v) => LINE + (v * 2 - 1) * SPREAD;
export class Front {
  constructor(sparks, ground) {
    this.sparks = sparks; this.ground = ground; this.level = 0.6; this.on = null; this.told = new Map(); this.fleet = new Fleet(ground); this.group = this.fleet.group;
    this.fires = Array.from({ length: FIRES }, (_, i) => { const [x, z] = at(along((i * 5 % FIRES + 0.5) / FIRES) + (r(i, 1) - 0.5) * 0.2, 1500 + r(i, 2) * 1700); return { x, z, y: ground(x, z), big: 1.3 + r(i, 3) * 1.5, i }; });
    this.lights = Array.from({ length: 7 }, (_, i) => { const [x, z] = at(along(i / 6 * 0.9 + 0.05), 1500 + r(i, 8) * 1200); return { x, z, y: ground(x, z) + 5 }; });
  }
  tell(id, t, name, x, y, z, power) { if (this.told.has(id)) return; this.told.set(id, t); if (this.told.size > 400) for (const [k, v] of this.told) if (t - v > 90 || t < v) this.told.delete(k); this.on?.(name, x, y, z, power); }
  update(t, eye, w, thick) {
    const S = this.sparks, W = this.level * Q.weather, ground = this.ground, night = SHADE.night.value, b = SHADE.bright.value, dim = (b.x + b.y + b.z) / 3, G = [], F = SHADE.flash.value.set(0, 0, 0), lean = 0.12 + w.wind * 1.1; this.fleet.update(t, W, thick); if (W > 0.001) this.war(t, w, S, W, ground, night, dim, G, F, lean);
    // ---- lightning ----
    if (w.storm > 0.05) recent(t, 5.5, 0.75 * w.storm, 1.2, 6, (id, t0) => {
      const a = t - t0, near = r(id, 1) ** 2, d = 420 + 2100 * (1 - near), [x, z] = at(r(id, 2) * 6.28, d), I = Math.exp(-a * 11) + 0.75 * bump(a, 0.17, 0.035) + 0.5 * bump(a, 0.33, 0.06), p = I * (0.35 + 1.3 * near), hit = r(id, 3) > 0.22; F.x += 0.45 * p; F.y += 0.52 * p; F.z += 0.7 * p; if (a < 0.4) this.tell(id * 8, t, 'thunder', x, 300, z, 0.4 + near * 0.6);
      S.puff(x, CLOUDS - 40, z, 700, 0.5 * I, 0.56 * I, 0.8 * I, 0, 0, 1); S.puff(x + 160, CLOUDS, z - 120, 380, 0.4 * I, 0.45 * I, 0.62 * I, 0, 0, 1); if (!hit || a > 0.5) return; const y0 = ground(x, z), jag = (k, salt) => (r(id, salt + Math.floor(k * 5)) - 0.5) * 2 * (1 - (k * 5 % 1)) + (r(id, salt + Math.floor(k * 5) + 1) - 0.5) * 2 * (k * 5 % 1);
      const go = (px, py, pz, qx, qy, qz, n, wide, salt, dimmer) => { let X = px, Y = py, Z = pz; const L = py - qy; for (let i = 1; i <= n; i++) { const k = i / n, ends = Math.min(1, k * 6, (1 - k) * 8), e = L * 0.1 * ends, f = L * 0.022 * Math.min(1, (1 - k) * 8), nx = px + (qx - px) * k + jag(k * 0.98, salt) * e + (r(id, salt + 20 + i) - 0.5) * 2 * f, nz = pz + (qz - pz) * k + jag(k * 0.98, salt + 9) * e + (r(id, salt + 60 + i) - 0.5) * 2 * f, ny = py - L * k, v = I * dimmer * (1 - (dimmer < 1 ? k * 0.8 : 0)); S.streak(X, Y, Z, nx, ny, nz, wide, wide, 9 * v, 10 * v, 13 * v); S.streak(X, Y + 2, Z, nx, ny - 2, nz, wide * 14, wide * 14, 0.05 * v, 0.06 * v, 0.1 * v); if (dimmer === 1 && (i === 6 || i === 11 || i === 17)) go(nx, ny, nz, nx + (r(id, i + 90) - 0.5) * 520, ny - 170 - 220 * r(id, i + 95), nz + (r(id, i + 99) - 0.5) * 520, 13, wide * 0.55, salt + 100 * i, 0.35); X = nx; Y = ny; Z = nz; } };
      go(x + (r(id, 4) - 0.5) * 260, CLOUDS + 20, z + (r(id, 5) - 0.5) * 260, x, y0, z, 30, 0.35 + d * 0.0006, 200, 1);
    });
    // the sky lights up over the strongest few
    G.sort((a, c2) => c2[2] - a[2]); DOME.guns.value.forEach((v, i) => { const g = G[i]; if (!g) return v.set(0, 0, 1, 0); const x = g[0] - eye.x, z = g[1] - eye.z, l = Math.hypot(x, z); v.set(x / l, 0, z / l, g[2]); });
  }
  war(t, w, S, W, ground, night, dim, G, F, lean) {
    // ---- shells landing behind the mountains: a flash on the clouds, and smoke that hangs there ----
    recent(t, 1.7, 0.25 + 0.75 * W, 22, 1, (id, t0) => {
      const n = 1 + Math.floor(r(id, 1) ** 2 * 5 * (0.4 + W)), a0 = along(r(id, 2)), d0 = 1500 + r(id, 3) * 2300;
      for (let i = 0; i < n; i++) {
        const age = t - t0 - i * (0.22 + r(id, 4) * 0.35); if (age < 0) continue; const [x, z] = at(a0 + (r(id, 10 + i) - 0.5) * 0.12, d0 + (r(id, 20 + i) - 0.5) * 260), p = 1.2 + r(id, 30 + i) * 1.3, y = ground(x, z); if (age < 0.4) this.tell(id * 8 + i, t, 'shell', x, y, z, p / 2);
        const f = Math.exp(-age * 7) * p; if (f > 0.03) { S.puff(x, y + 16, z, 60 * p + age * 90, 4 * f, 2.1 * f, 0.8 * f); G.push([x, z, f * (0.1 + 0.26 * night)]); }
        const k = age / 20; if (k < 1) { const s = (16 + 52 * Math.sqrt(k)) * p, c = 0.15 * dim; S.puff(x + WIND[0] * age * lean * 5, y + 14 + age * 4 * (1 - k * 0.5), z + WIND[1] * age * lean * 5, s, c, c * 0.96, c * 0.92, 0.7 * (1 - k) ** 1.4 * Math.min(1, age * 3), 1, r(id, 40 + i), age * 0.02); }
      }
    });
    // ---- what burns over there ----
    for (const f of this.fires.slice(0, Math.ceil(FIRES * W))) {
      const N = 11, L = 46; for (let i = 0; i < N; i++) { const n = t / L + i / N, k = n % 1, id = Math.floor(n) * 31 + i + f.i * 1000, up = 330 * f.big * (k ** 0.8), s = (13 + 82 * k ** 0.75) * f.big, c = (0.03 + 0.06 * k) * dim, hot = night * bump(k, 0, 0.09); S.puff(f.x + WIND[0] * up * lean * k * 1.6 + (r(id, 1) - 0.5) * 16 * k, f.y + 4 + up, f.z + WIND[1] * up * lean * k * 1.6 + (r(id, 2) - 0.5) * 16 * k, s, c + 0.25 * hot, c + 0.09 * hot, c, 0.92 * (1 - k) ** 0.9 * Math.min(1, k * 14), 1, r(id, 3), k * 0.8 + r(id, 4) * 6); }
      const v = 0.75 + 0.25 * Math.sin(t * 9 + f.i * 5) * Math.sin(t * 5.3 + f.i), q = (0.35 + 1.5 * night) * v; S.puff(f.x, f.y + 8, f.z, 26 * f.big, q * 1.6, q * 0.62, q * 0.16); if (night > 0.2) S.puff(f.x, f.y + 30, f.z, 110 * f.big, 0.16 * q, 0.06 * q, 0.016 * q, 0, 0, 1);
    }
    // ---- flak among the planes: a flash, then a small black cloud ----
    recent(t, 1.3, 0.2 + 0.8 * W, 9, 2, (id, t0) => {
      const [x, z] = at(r(id, 7) > 0.4 ? along(r(id, 1)) : r(id, 1) * 6.283, 1300 + r(id, 2) * 2200), h = 560 + r(id, 3) * 330, n = 4 + Math.floor(r(id, 4) * 5); for (let i = 0; i < n; i++) { const a = t - t0 - i * 0.24 - r(id, 60 + i) * 0.3; if (a < 0 || a > 7) continue; const X = x + (r(id, 80 + i) - 0.5) * 420, Y = h + (r(id, 70 + i) - 0.5) * 150, Z = z + (r(id, 90 + i) - 0.5) * 420, f = Math.exp(-a * 14), s = 8 + 11 * Math.sqrt(a), m = 0.06 * dim; if (i === 0 && a < 0.4) this.tell(id * 8 + 1, t, 'flak', X, Y, Z, 0.4); if (f > 0.02) S.puff(X, Y, Z, 34, 5 * f, 3 * f, 1.4 * f); S.puff(X + WIND[0] * a * w.wind * 9, Y, Z + WIND[1] * a * w.wind * 9, s, m, m, m, 0.75 * (1 - a / 7), 1, r(id, 95 + i)); }
    });
    // ---- now and then one is hit, and comes down behind the mountains ----
    recent(t, 19, 0.25 + 0.7 * W, 26, 7, (id, t0) => {
      const a = t - t0, down = 14, A = r(id, 1) * 6.283, [x0, z0] = at(r(id, 2) * 6.283, 1500 + r(id, 3) * 1300), y0 = 640 + r(id, 4) * 200, where = (q) => [x0 + Math.sin(A) * 120 * q, y0 - 1.1 * q * q - 26 * q, z0 + Math.cos(A) * 120 * q]; for (let i = 0; i < 24; i++) { const q = Math.min(a, down) - i * 0.42 * (1 + i * 0.03), age = a - q; if (q < 0) break; const [x, y, z] = where(q), k = age / 13; if (k >= 1) continue; const m = (0.03 + 0.05 * k) * dim; S.puff(x + WIND[0] * age * lean * 4, y + age * 1.5, z + WIND[1] * age * lean * 4, 6 + 24 * Math.sqrt(k), m, m, m, 0.85 * (1 - k), 1, r(id, 20 + i), i); }
      if (a < down) { const [x, y, z] = where(a), v = 0.8 + 0.2 * Math.sin(t * 31); S.puff(x, y, z, 15, 5 * v, 2.4 * v, 0.7 * v); } else { const [x, , z] = where(down), f = Math.exp(-(a - down) * 3); if (f > 0.02) { S.puff(x, ground(x, z) + 20, z, 130, 4 * f, 2 * f, 0.7 * f); G.push([x, z, f * (0.12 + 0.3 * night)]); } }
    });
    // ---- night: small arms along the ridges, flares, searchlights ----
    if (night > 0.05) {
      for (let i = 0; i < 12 * W; i++) { const n = Math.floor(t * 9) + i * 977, on = hash(Math.floor(t / 3.1) * 13 + i * 71) > 0.5 && hash(n) > 0.45; if (on) { const [x, z] = at(along(r(i, 5)), 1450 + r(i, 6) * 900); S.puff(x, ground(x, z) + 8, z, 13, 2.6 * night, 1.7 * night, 0.7 * night); } }
      recent(t, 13, 0.2 + 0.75 * W, 32, 3, (id, t0) => {
        const a = t - t0, [x0, z0] = at(along(r(id, 1)), 1300 + r(id, 2) * 1100), up = 330 * Math.min(1, a / 2.2) ** 0.6, y = ground(x0, z0) + up - Math.max(0, a - 2.2) * 6, k = Math.min(1, a / 2.5) * Math.min(1, (32 - a) / 4), v = (0.82 + 0.18 * Math.sin(t * 23 + id)) * k * night, x = x0 + WIND[0] * a * lean * 3 + Math.sin(a * 0.9) * 4, z = z0 + WIND[1] * a * lean * 3;
        S.puff(x, y, z, 9, 9 * v, 7.6 * v, 5 * v); S.puff(x, y, z, 170, 0.45 * v, 0.34 * v, 0.2 * v); for (let i = 1; i < 6; i++) S.puff(x - WIND[0] * i * 4, y + i * 16, z - WIND[1] * i * 4, 7 + i * 3, 0.05 * v, 0.045 * v, 0.035 * v, 0.12 * k * (1 - i / 6), 1, i * 0.17); F.x += 0.02 * v; F.y += 0.016 * v; F.z += 0.01 * v;
      });
      this.lights.slice(0, Math.ceil(7 * W)).forEach(({ x, y, z }, i) => { const A = LINE + Math.PI * 0.5 + Math.sin(t * (0.11 + 0.05 * r(i, 9)) + i * 2.1) * 1.5, el = 1.02 + Math.sin(t * (0.09 + 0.04 * r(i, 10)) + i) * 0.33, L = (CLOUDS - y) / Math.sin(el), ex = x + Math.sin(A) * Math.cos(el) * L, ez = z + Math.cos(A) * Math.cos(el) * L, c = 0.13 * night * (0.7 + 0.3 * Math.min(3, w.haze)), over = w.cloud > 0.3 ? Math.min(1, w.cloud) * night : 0; S.streak(x, y, z, ex, CLOUDS, ez, 3, 46, c * 0.85, c * 0.95, c * 1.1, 0, 2); S.puff(x, y, z, 24, 1.5 * night, 1.6 * night, 1.8 * night); if (over) S.puff(ex, CLOUDS, ez, 90, 0.3 * over, 0.33 * over, 0.38 * over); });
    }
  }
}
