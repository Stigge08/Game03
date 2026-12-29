// Looking through the sight of a gun: how close, how the view slows, how it sways, and what is drawn in the glass. Each gun's
// numbers are its `scope` in shared/classes.js. Only the player's own view and input are touched: bullets go where he
// looks, so the server needs to know nothing of it. No DOM here: tests run it.
import { classOf } from '../../shared/classes.js';
import { GRAVITY } from '../../shared/bullets.js';

export const FREE = 62;   // degrees seen up and down when not aiming
const PLAIN = { zoom: [46], lift: 13, dist: 1.55 }, TAN = Math.tan(FREE * Math.PI / 360), SLOW = 0.78, PAD = 0.82;   // (what has no sight of its own; SLOW: the view turns so much slower than the picture is closer)
export const scopeOf = (s) => (s.weapon === 1 && classOf(s).gun.scope) || PLAIN;
// the part of the ordinary look speed that is taken away when aiming, for each device (adsLook in fieldkit's devices.js):
// a flick of the mouse moves the picture about as far on the screen at every zoom
export function slowing(fov, look = 1) { const left = Math.min(1, Math.tan(fov * Math.PI / 360) / TAN * SLOW * look); return { mouse: 1 - left, pad: 1 - left * PAD, touch: 1 - left }; }
// how far below the line a bullet of that gun is after d metres, as an angle (radians): it flies as in shared/bullets.js
export function dropAt(gun, d) { const dt = 1 / 60; let v = gun.speed, w = 0, x = 0, y = 0; for (let i = 0; i < 300; i++) { const k = Math.exp(-gun.drag * Math.hypot(v, w) * dt), x0 = x, y0 = y; v *= k; w = w * k - GRAVITY * (gun.falls ?? 1) * dt; x += v * dt; y += w * dt; if (x >= d) return Math.atan2(-(y0 + (y - y0) * (d - x0) / (x - x0)), d); } return NaN; }
// where on the glass to hold for so many metres: [metres, units below the middle], the ones that would lie on each other
// left out. A unit is a hundredth of the drawing, which is `high` of the screen's height
export function marks(gun, fov, high = 0.88, all = [200, 300, 400, 500]) { let last = 0; const out = []; for (const d of all) { const y = Math.tan(dropAt(gun, d)) / Math.tan(fov * Math.PI / 360) * 50 / high; if (y - last < 0.55) continue; out.push([d, y]); last = y; } return out; }
// The hands are never quite still. Angles in radians. scope.sway: degrees off, standing; scope.breath: seconds he can hold it
export class Sway {
  constructor() { this.t = 0; this.much = 0; this.left = 1; this.spent = false; this.yaw = this.pitch = 0; }
  // on: looks through it; hold: holds his breath; rest: how much is left of it as he stands, crouches or lies. Returns how far the view moved since last time
  step(dt, scope, { on, hold, rest = 1 }) {
    const breath = scope.breath || 0, held = on && hold && breath > 0 && !this.spent && this.left > 0; this.held = held; if (held) { this.left = Math.max(0, this.left - dt / breath); if (!this.left) this.spent = true; } else { this.left = Math.min(1, this.left + dt / 5); if (this.spent && this.left > 0.45) this.spent = false; }
    const want = on ? (scope.sway || 0) * rest * (held ? 0.06 : this.spent ? 1.9 : 1) * Math.PI / 180 : 0; this.much += (want - this.much) * (1 - Math.exp(-dt * (held ? 9 : 3))); this.t += dt * (this.spent ? 1.7 : 1); const { t } = this;
    const yaw = this.much * (0.62 * Math.sin(t * 0.83) + 0.38 * Math.sin(t * 1.97 + 1)), pitch = this.much * (0.7 * Math.sin(t * 1.31 + 0.4) + 0.3 * Math.sin(t * 2.63)), moved = [yaw - this.yaw, pitch - this.pitch]; this.yaw = yaw; this.pitch = pitch; return moved;
  }
}
// ---- the drawings: a square of 100 with its middle at 0, 0 ----
const line = (d, cls = '') => `<path class="${cls}" d="${d}"/>`;
export const RETICLES = {
  marks: (gun, fov) => line('M-49 0H-1M1 0H49M0 -1V-20M0 1V49' + [4, 8, 12, 16].map((x) => `M${-x} -.6V.6M${x} -.6V.6`).join('')) + line('M-49 0H-20M20 0H49M0 20V49', 'thick') + marks(gun, fov).map(([d, y]) => line(`M-1.500 ${y.toFixed(2)}H1.500`) + (fov < 10 && (d === 300 || d === 500) ? `<text x="2.3" y="${(y + 0.45).toFixed(2)}">${d / 100}</text>` : '')).join('') + '<circle r=".3"/>',
  chevron: () => '<path class="lit" d="M-3.400 4.600L0 0L3.400 4.600"/>' + line('M-14 0H-7M7 0H14M0 9V16'),
  dot: () => '<circle class="ring" r="10"/><circle r="1.300"/>',
  bars: () => '<circle class="ring" r="13"/><circle r="1"/>' + line('M-22 0H-13M13 0H22M0 13V22M-3 5H3M-2 9H2'),
};
export const reticle = (scope, gun, fov) => (RETICLES[scope.reticle] || RETICLES.dot)(gun, fov);

// Each local view tracks its own kick and how much the player has corrected.
export const recoilState = () => ({ up: 0, side: 0, owed: 0, at: 0, was: 0 });
export function kickView(thrown, input, s, g) { const k = Math.PI / 180 * (s.prone ? 0.6 : 1), a = input.finger.aim || input.mouse.r || input.pad.aim ? 1 : 1.25; thrown.up += g.kick[0] * k * a * (0.85 + Math.random() * 0.3); thrown.side += (Math.random() * 2 - 1) * g.kick[1] * k * a; thrown.at = performance.now(); }
export function settleView(thrown, input, dt) {
  const mineDown = Math.max(0, thrown.was - input.pitch); thrown.owed = Math.max(0, thrown.owed - mineDown); const f = 1 - Math.exp(-dt * 38), u = thrown.up * f, s = thrown.side * f; thrown.up -= u; thrown.side -= s; input.pitch = Math.min(1.35, input.pitch + u); input.yaw += s; thrown.owed += u;
  if (performance.now() - thrown.at > 110 && thrown.owed > 0) { const back = thrown.owed * (1 - Math.exp(-dt * 7)); thrown.owed -= back; if (thrown.owed < 1e-4) thrown.owed = 0; input.pitch -= back; } thrown.was = input.pitch;
}
