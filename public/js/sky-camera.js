// The view in the transport plane, falling and under the parachute, for either player of a split screen: `sail` is what one
// view remembers between two pictures.
import * as THREE from 'three';
import { clamp, lerp, wrapAngle } from '/fieldkit/core/math.js';
import { CABIN } from '/shared/plane.js';
import { heightAt, waterAt } from '/shared/terrain.js';

const focus = new THREE.Vector3(), eye = new THREE.Vector3();
export const newSail = () => ({ d: 0, in: 0, yaw: 0, h: 1.5, fov: 62 });
// s: who; off: how far he is drawn from there; plane: the PlaneView he is in; down: how fast he falls (m/s); shake: 0 to 1.6
export function skyCamera(camera, input, sail, { s, off, plane, down, map, dt, time, shake = 0 }) {
  const P = plane.P;
  if (sail.in !== s.air) { if (!sail.in) { sail.d = s.air === 1 ? 1.9 : 3.5; sail.h = 1.55; } if (s.air === 1) { input.yaw = wrapAngle(P.yaw + Math.PI); input.pitch = -0.06; sail.yaw = P.yaw; } sail.in = s.air; }
  if (s.air === 1) { input.yaw += wrapAngle(P.yaw - sail.yaw); sail.yaw = P.yaw; } const k = 1 - Math.exp(-dt * (s.air === 1 ? 8 : 2.2)), fast = clamp(down / 72 || 0, 0, 1); sail.d = lerp(sail.d, s.air === 1 ? 1.9 : s.air === 2 ? 4.2 : 9, k); sail.h = lerp(sail.h, s.air === 1 ? 1.6 : s.air === 2 ? 1.15 : 3, k); sail.fov = lerp(sail.fov, s.air === 1 ? 70 : s.air === 2 ? 66 + 16 * fast : 66, k);
  const y = input.yaw, p = input.pitch, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p); const under = s.air === 3 ? clamp((-p - 0.3) / 0.6, 0, 1) : 0, high = lerp(sail.h, 0.7, under); let d = lerp(sail.d, 5, under); if (s.air === 1) {   // (under: looking down from beneath the canopy, not through it)
    focus.set(s.ox, (s.oz < CABIN.hinge ? (s.oz - CABIN.hinge) * CABIN.drop : 0) + sail.h, s.oz); plane.group.localToWorld(focus); const side = plane.room(focus, eye.set(-Math.cos(y), 0, Math.sin(y)), 0.5) - 0.12; focus.addScaledVector(eye, Math.max(0, side)); d = plane.room(focus, eye.set(-fx, -fy, -fz), d); }
  else { focus.set(s.x + off[0], s.y + off[1] + high, s.z + off[2]); for (let t = 0.6; t <= d; t += 0.3) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(map, x, z); if (focus.y - fy * t < Math.max(heightAt(map, x, z) + 0.3, w === null ? -1e9 : w + 0.25)) { d = Math.max(0.6, t - 0.3); break; } } }
  const buffet = s.air === 2 ? 0.05 * fast : 0; eye.set(focus.x - fx * d + Math.sin(time * 41) * buffet * 0.4, focus.y - fy * d + Math.sin(time * 53) * buffet * 0.5, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); camera.rotateZ((s.air === 1 ? 0.6 * P.bank * Math.cos(y - P.yaw) : 0) + Math.sin(time * 47) * shake * 0.022 + Math.sin(time * 37) * buffet * 0.05);
  if (Math.abs(sail.fov - camera.fov) > 0.05) { camera.fov = sail.fov; camera.updateProjectionMatrix(); }
}
