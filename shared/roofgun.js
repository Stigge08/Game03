// The machine gun on the patrol car's roof, worked by whoever stands in its ring: where it turns, how far, and where its bullets
// begin. It is the same gun as the one in a tank's hatch, in the same slot (HATCH, tank.js; GUNS[15], weapons.js). The server
// decides the shots, and the gunner's own browser works them out ahead with the same sums (sim.js, bullets.js).
import { clamp } from '../fieldkit/core/math.js';
import { cogOf } from './car.js';

const RAD = Math.PI / 180;
// assets/vehicles/patrol_generic, its manifest and nodes (test/roofgun.test.js compares), from the car's root: the ring's middle,
// what the gun tips on, its end; and the line of the sights, so far over the gun's own
// The attack boat has the very same ring and gun on its cabin (boat.js), further back and higher up, and the amphibious transport (amphib.js) in the same place
export const SEAT = 4, ROOF = { ring: [0, -0.42], pivot: [0, 2.155, 0.17], muzzle: [0, 2.2, 1.405], up: 25 * RAD, down: 10 * RAD, over: 0.165, eye: -0.5 }, DECK = { ...ROOF, ring: [0, -1.55], pivot: [0, 3.065, -0.96], muzzle: [0, 3.11, 0.275] };
export const roofOf = (c) => (c.kind ? DECK : ROOF), ringSeat = (c) => (!c.kind ? SEAT : c.kind === 4 ? 2 : c.kind === 6 ? 1 : -1), hasRing = (c) => ringSeat(c) > 0, atRing = (c, seat) => seat > 0 && seat === ringSeat(c);
const spun = (x, y, z, w, a, b, d) => { const p = 2 * (y * d - z * b), q = 2 * (z * a - x * d), r = 2 * (x * b - y * a); return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, d + w * r + x * q - y * p]; };
const out = (c, v) => spun(c.qx, c.qy, c.qz, c.qw, ...v), into = (c, v) => spun(-c.qx, -c.qy, -c.qz, c.qw, ...v);
const way = (yaw, p) => { const k = Math.cos(p); return [Math.sin(yaw) * k, Math.sin(p), Math.cos(yaw) * k]; }, look = ([x, y, z]) => [Math.atan2(x, z), Math.asin(clamp(y, -1, 1))];
// a place that turns with the ring, a round from straight ahead
export const round = ([x, y, z], a, z0 = ROOF.ring[1]) => { const s = Math.sin(a), k = Math.cos(a), d = z - z0; return [x * k + d * s, y, d * k - x * s + z0]; };
// where he looks, [yaw, pitch] in the world, as the ring and the gun stand on the car: [round, up]
export const onRoof = (c, yaw, pitch) => { const [a, p] = look(into(c, way(yaw, pitch))); return [a, clamp(p, -ROOF.down, ROOF.up)]; };
// and that in the world again: where he looks, as far as the gun goes
export const roofAim = (c, yaw, pitch) => look(out(c, way(...onRoof(c, yaw, pitch))));
// a place on the line of the sights, `d` metres ahead of what the gun tips on, in the world
export function sightLine(c, yaw, pitch, d) {
  const [a, p] = onRoof(c, yaw, pitch), Z = roofOf(c), [x, y, z] = Z.pivot, s = Math.sin(p), k = Math.cos(p), [u, v, w] = out(c, round([x, y + k * ROOF.over + s * d - cogOf(c), z - s * ROOF.over + k * d], a, Z.ring[1])); return [c.x + u, c.y + v, c.z + w];
}
// where a shot begins and where it goes: [x, y, z, yaw, pitch]. It starts on the line he looks along, beside the end of the barrel
export const muzzle = (c, s) => [...sightLine(c, s.aimYaw, s.aimPitch, ROOF.muzzle[2] - ROOF.pivot[2]), ...roofAim(c, s.aimYaw, s.aimPitch)];
