// Both local players use the same chase, gun sight and turret calculations.
// Only the vehicle models and world geometry are shared between the two views.
import * as THREE from 'three';
import { clamp, lerp, wrapAngle } from '/fieldkit/core/math.js';
import { BTN } from '/shared/sim.js';
import { heightAt, waterAt } from '/shared/terrain.js';
import { treeAt } from '/shared/trees.js';
import { houseHit } from '/shared/houses.js';
import { heading } from '/shared/car.js';
import { EYE as OVER, HOLD, KIND as LIFTS, doorAim, standing, floorAt as deckAt, stepped, pivot } from '/shared/transport.js';
import { hatchAim, CANNON, HATCH, KIND as TANKS, breech, mans, onTurret } from '/shared/tank.js';
import { BOAT as WATER, KIND as BOAT, TWIN, onTurret as onBoat, shellOf, trunnion } from '/shared/boat.js';
import { KIND as WADER } from '/shared/amphib.js';
import { roofAim, sightLine } from '/shared/roofgun.js';
import { NOSE, SIGHT, gunAim, placeOn } from '/shared/heli.js';
import { toHit } from './tankhud.js';

const ROOF_EYE = -0.16;   // m behind what the gun tips on: near enough that the shield doesn't fill the picture
export function vehicleCamera(client, input, camera) {
  const chase = { y: null, yaw: 0, idle: 0, in: 0 };
  const eye = new THREE.Vector3(), focus = new THREE.Vector3(), v3 = new THREE.Vector3();
  const state = { hidden: false, visible: true, aim: 0, shake: 0 };
  let rides, time, map, shake, aim;
  // At the gun on a car's roof: over its sights, closer while aiming. It rises there from wherever the view was
  const roof = { on: false, k: 1, zoom: 0, from: new THREE.Vector3() };
  function lookRoof(s, car, dt) {
    if (!roof.on) { roof.on = true; roof.zoom = 0; roof.k = chase.in === s.ride && chase.d !== undefined ? 0 : 1; roof.from.copy(camera.position).sub(car.group.position); if (chase.in !== s.ride) { input.yaw = heading(car.c); input.pitch = -0.03; } } chase.in = s.ride; chase.idle = 0; chase.yaw = input.yaw;
    const c = car.c, [Y, P] = ([input.yaw, input.pitch] = roofAim(c, input.yaw, input.pitch)), k = Math.cos(P), dx = Math.sin(Y) * k, dy = Math.sin(P), dz = Math.cos(Y) * k, jolt = shake * 0.011; shake *= Math.exp(-dt * 7); roof.zoom = lerp(roof.zoom, input.held.aim ? 1 : 0, 1 - Math.exp(-dt * 13)); aim = roof.zoom; roof.k = Math.min(1, roof.k + dt / 0.35);
    eye.set(...sightLine(c, Y, P, ROOF_EYE)); if (roof.k < 1) { const e = roof.k * roof.k * (3 - 2 * roof.k); focus.copy(roof.from).add(car.group.position); eye.lerpVectors(focus, eye, e); } state.visible = roof.k < 0.6; chase.d = 1.2; chase.y = null;
    camera.position.copy(eye); camera.lookAt(eye.x + dx + Math.sin(time * 61) * jolt, eye.y + dy + Math.sin(time * 73) * jolt, eye.z + dz); const f = lerp(64, 38, roof.zoom); if (Math.abs(f - camera.fov) > 0.05) { camera.fov = roof.k < 1 ? lerp(camera.fov, f, 1 - Math.exp(-dt * 12)) : f; camera.updateProjectionMatrix(); }
  }
  function lookCar(s, car, dt) {
    if (s.weapon === HATCH && !s.act) return lookRoof(s, car, dt); roof.on = false;
    const g = car.group.position, h = heading(car.c), v = car.speed; if (chase.in !== s.ride) { chase.in = s.ride; chase.y = null; chase.idle = s.act ? 0 : 9; if (!s.act) { input.yaw = h; input.pitch = -0.05; } } if (Math.abs(wrapAngle(input.yaw - chase.yaw)) > 1e-4) chase.idle = 0; else chase.idle += dt;
    if (chase.idle > 1.1 && v > 2.5) { const k = 1 - Math.exp(-dt * 2.6); input.yaw += wrapAngle(h - input.yaw) * k; input.pitch += (-0.05 - input.pitch) * k * 0.6; } chase.yaw = input.yaw;
    chase.y = chase.y === null || Math.abs(chase.y - g.y) > 3 ? g.y : lerp(chase.y, g.y, 1 - Math.exp(-dt * 11)); const y = input.yaw, p = clamp(input.pitch - 0.13, -1.2, 0.6), fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), dist = 6.6 + Math.min(1.6, Math.abs(v) * 0.05); focus.set(g.x, chase.y + 2.05, g.z); let d = dist;
    for (let t = 2.2; t <= dist; t += 0.2) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(map, x, z), floor = Math.max(heightAt(map, x, z) + 0.3, w === null ? -1e9 : w + 0.25); if (focus.y - fy * t < floor || treeAt(map, x, z, 0.2)) { d = Math.max(2.2, t - 0.2); break; } }
    const wall = houseHit(map, focus.x, focus.y, focus.z, -fx * (d + 0.3), -fy * (d + 0.3), -fz * (d + 0.3)); if (wall) d = Math.max(1.2, Math.min(d, wall.t * (d + 0.3) - 0.3));
    chase.d = chase.d === undefined || d < chase.d ? d : lerp(chase.d, d, 1 - Math.exp(-dt * 4)); eye.set(focus.x - fx * chase.d, focus.y - fy * chase.d, focus.z - fz * chase.d); if (shake > 0.01) eye.y += Math.sin(time * 51) * shake * 0.05; shake *= Math.exp(-dt * 7); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz);
    const f = 62 + Math.min(12, Math.abs(v) * 0.42); if (Math.abs(f - camera.fov) > 0.05) { camera.fov = lerp(camera.fov, f, 1 - Math.exp(-dt * 5)); camera.updateProjectionMatrix(); }
  }
  // In a helicopter. The pilot sees it from behind and above, and its nose follows the view; hands off, the view comes level.
  // The gunner looks through the sight under the nose, as far round as the gun turns, and closer while aiming
  const pilot = { idle: 0, yaw: 0, pitch: 0, h: null, zoom: 0 };
  function lookHeli(s, car, dt) {
    const g = car.group.position, c = car.c, gunner = s.weapon === NOSE, h = heading(c); if (chase.in !== s.ride || pilot.seat !== s.seat) { if (chase.in !== s.ride) { input.yaw = h; input.pitch = gunner ? -0.12 : 0; } chase.in = s.ride; pilot.seat = s.seat; chase.d = undefined; pilot.h = null; pilot.zoom = 0; }
    shake *= Math.exp(-dt * 7); const aims = gunner && input.held.aim; pilot.zoom = lerp(pilot.zoom, aims ? 1 : 0, 1 - Math.exp(-dt * 14)); aim = pilot.zoom; state.hidden = gunner; let fov = 62;
    if (gunner) {
      const a = gunAim(c, input.yaw, input.pitch); input.yaw = a.yaw; input.pitch = a.pitch; const [x, y, z] = placeOn(c, SIGHT), k = Math.cos(a.pitch), jolt = shake * 0.012; eye.set(x, y, z); camera.position.copy(eye); camera.lookAt(x + Math.sin(a.yaw) * k + Math.sin(time * 61) * jolt, y + Math.sin(a.pitch) + Math.sin(time * 73) * jolt, z + Math.cos(a.yaw) * k); fov = lerp(56, 17, pilot.zoom); state.visible = false;
    } else {
      if (Math.abs(wrapAngle(input.yaw - pilot.yaw)) + Math.abs(input.pitch - pilot.pitch) > 1e-4 || s.buttons & BTN.FIRE) pilot.idle = 0; else pilot.idle += dt; if (pilot.idle > 1.4) input.pitch = lerp(input.pitch, 0, 1 - Math.exp(-dt * 1.1)); input.pitch = clamp(input.pitch, -0.8, 0.5); pilot.yaw = input.yaw; pilot.pitch = input.pitch;
      pilot.h = pilot.h === null || Math.abs(pilot.h - g.y) > 6 ? g.y : lerp(pilot.h, g.y, 1 - Math.exp(-dt * 12)); const v = car.speed, y = input.yaw, p = input.pitch - 0.1, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), big = c.kind === LIFTS, dist = (big ? 26 : 15) + Math.min(3, v * 0.07); focus.set(g.x, pilot.h + (big ? 6.4 : 4.6), g.z); let d = dist;
      for (let t = 6; t <= dist; t += 0.5) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(map, x, z), floor = Math.max(heightAt(map, x, z) + 0.5, w === null ? -1e9 : w + 0.4); if (focus.y - fy * t < floor || treeAt(map, x, z, 0.2)) { d = Math.max(6, t - 0.5); break; } } const wall = houseHit(map, focus.x, focus.y, focus.z, -fx * (d + 0.4), -fy * (d + 0.4), -fz * (d + 0.4)); if (wall) d = Math.max(4, Math.min(d, wall.t * (d + 0.4) - 0.4));
      chase.d = chase.d === undefined || d < chase.d ? d : lerp(chase.d, d, 1 - Math.exp(-dt * 3)); eye.set(focus.x - fx * chase.d, focus.y - fy * chase.d, focus.z - fz * chase.d); if (shake > 0.01) eye.y += Math.sin(time * 51) * shake * 0.08; camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); fov = 62 + Math.min(9, v * 0.22); state.visible = true;
    }
    if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = gunner ? fov : lerp(camera.fov, fov, 1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
  }
  // In the transport helicopter: the pilot as in the other one; at a gun along its barrel, out of the door; in the hold from
  // behind one's shoulder, with the walls keeping the view in. The view turns with the helicopter
  const lift = { in: 0, seat: -1, yaw: 0, zoom: 0, d: 1.7, was: null };
  function lookLift(s, car, dt) {
    const c = car.c, h = heading(c), fresh = lift.in !== s.ride || lift.seat !== s.seat; if (!s.seat) { if (lift.in === s.ride && lift.seat > 0) { input.yaw = h; input.pitch = 0; } lift.in = s.ride; lift.seat = 0; return lookHeli(s, car, dt); } const from = lift.in === s.ride ? lift.seat : -1; lift.in = s.ride; lift.seat = s.seat; chase.in = s.ride; pilot.seat = s.seat; pilot.h = null; chase.d = undefined;
    if (fresh) { lift.yaw = h; lift.zoom = 0; lift.d = 1.7; if (!s.hold) { input.yaw = h + (s.seat === 1 ? 1 : -1) * Math.PI / 2; input.pitch = -0.2; } else if (from === 1 || from === 2 || from === 0) { input.yaw = h + (from ? (from === 1 ? -1 : 1) * Math.PI / 2 : Math.PI); input.pitch = -0.05; } else if (s.oz > HOLD.hinge && Math.abs(s.ox) < 0.9) { input.yaw = h + Math.PI; input.pitch = -0.08; } }
    input.yaw += wrapAngle(h - lift.yaw); lift.yaw = h; shake *= Math.exp(-dt * 7); let fov = 68; const lean = (yaw) => { const [, a] = toRoot(c, 1, 0), [, b] = toRoot(c, 0, 1), y = yaw - h; return (a * Math.cos(y) - b * Math.sin(y)); };
    if (s.hang > 0) {   // (on a rope: as on his feet, from where the rope has him in the picture. Whoever asked takes that view: state.foot)
      const [x, y, z] = standing(c, s); state.foot = { ...s, x, y, z }; aim = 0; lift.d = 1.7; return;
    } else if (!s.hold) {
      const [Y, P] = doorAim(c, s.seat, input.yaw, input.pitch); input.yaw = Y; input.pitch = P; lift.zoom = lerp(lift.zoom, input.held.aim ? 1 : 0, 1 - Math.exp(-dt * 13)); aim = lift.zoom; const k = Math.cos(P), dx = Math.sin(Y) * k, dy = Math.sin(P), dz = Math.cos(Y) * k, [x, y, z] = pivot(c, s.seat), jolt = shake * 0.011; eye.set(x - dx * 0.5, y + OVER - dy * 0.5, z - dz * 0.5); camera.position.copy(eye); camera.lookAt(eye.x + dx + Math.sin(time * 61) * jolt, eye.y + dy + Math.sin(time * 73) * jolt, eye.z + dz); fov = lerp(66, 38, lift.zoom); state.visible = false;
    } else {
      aim = 0; lift.d = lerp(lift.d, s.oz < HOLD.hinge ? 2.3 : 1.7, 1 - Math.exp(-dt * 4)); const y = input.yaw, p = input.pitch, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p); car.group.updateMatrixWorld(); focus.set(s.ox, deckAt(c, s.oz) * stepped(c, s.ox) + 1.62, s.oz); car.group.localToWorld(focus); const side = car.room(focus, eye.set(-Math.cos(y), 0, Math.sin(y)), 0.5) - 0.12; focus.addScaledVector(eye, Math.max(0, side)); const d = car.room(focus, eye.set(-fx, -fy, -fz), lift.d);
      eye.set(focus.x - fx * d, focus.y - fy * d, focus.z - fz * d); camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); camera.rotateZ(lean(y) * 0.6 + Math.sin(time * 47) * shake * 0.022); state.visible = d > 0.55;
    }
    if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = s.hold ? lerp(camera.fov, fov, 1 - Math.exp(-dt * 6)) : fov; camera.updateProjectionMatrix(); }
  }
  // how a metre to its left, or ahead, lies in the world
  const toRoot = (c, a, d) => { const o = placeOn(c, [0, 0, 0]), p = placeOn(c, [a, 0, d]); return [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; };
  // In a tank. Whoever has the main gun sees it from behind and above and looks where he likes: the turret follows, and the mark
  // shows where the shell goes now. Aiming, he looks through the gunner's sight, which can't run ahead of the gun. The commander
  // stands behind his machine gun
  const gunner = { zoom: 0, seat: -1, p: new THREE.Vector3(), range: 300, h: null, idle: 0, yaw: 0, pitch: 0 }, SIGHTS = { cannon: [0.17, 2.78, 1.25], hatch: [-0.5, 3.17, -0.32], twin: [-0.52, 2.44, 3.2] };
  // what the middle of the screen is on: land, houses and vehicles, at most 700 m off; not his own tank
  function lookedAt(from, dx, dy, dz, own) {
    const far = 700, up = (t) => from.y + dy * t - heightAt(map, from.x + dx * t, from.z + dz * t); let t = far; for (let a = 6, b; a < far; a = b) { b = a * 1.06 + 0.8; if (up(b) > 0) continue; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (up(m) < 0) b = m; else a = m; } t = b; break; }
    const wall = houseHit(map, from.x + dx * 6, from.y + dy * 6, from.z + dz * 6, dx * (t - 6), dy * (t - 6), dz * (t - 6)); if (wall) t = 6 + wall.t * (t - 6);
    rides.forEach((v, i) => { if (i === own || !v.c) return; const p = v.group.position, x = p.x - from.x, y = p.y + 1.4 - from.y, z = p.z - from.z, l = x * dx + y * dy + z * dz; if (l > 6 && l < t && (x - dx * l) ** 2 + (y - dy * l) ** 2 + (z - dz * l) ** 2 < 5) t = l; }); return t;
  }
  function lookBoat(s, car, dt) { if (s.weapon === HATCH) return lookRoof(s, car, dt); roof.on = false; return lookTank(s, car, dt); }
  function lookTank(s, car, dt) {
    const boat = car.kind === BOAT, wader = car.kind === WADER, g = car.group.position, c = car.c, top = s.weapon === HATCH, has = !top && !wader && mans(c, s), o = s.seat ? [0, 0, 0] : client.offset; if (chase.in !== s.ride || gunner.seat !== s.seat) { if (chase.in !== s.ride) { input.yaw = heading(c) + (has ? c.gy : 0); input.pitch = -0.03; } chase.in = s.ride; gunner.seat = s.seat; chase.d = undefined; gunner.h = null; gunner.zoom = 0; }
    shake *= Math.exp(-dt * 7); const aims = (top || has) && input.held.aim; gunner.zoom = lerp(gunner.zoom, aims ? 1 : 0, 1 - Math.exp(-dt * 13)); if (!aims && gunner.zoom < 0.01) gunner.zoom = 0; aim = gunner.zoom; const glass = has && gunner.zoom > 0.5; state.hidden = glass; let fov;
    if (top) {
      input.pitch = clamp(input.pitch, -0.45, 0.72); const to = hatchAim(c, input.yaw, input.pitch)[0]; if (Math.abs(wrapAngle(input.yaw - to)) > 0.02) input.yaw = to; const k = Math.cos(input.pitch), dx = Math.sin(input.yaw) * k, dy = Math.sin(input.pitch), dz = Math.cos(input.yaw) * k, [x, y, z] = onTurret(c, SIGHTS.hatch), jolt = shake * 0.011; eye.set(x - dx * 0.42, y - dy * 0.3, z - dz * 0.42); camera.position.copy(eye); camera.lookAt(eye.x + dx + Math.sin(time * 61) * jolt, eye.y + dy + Math.sin(time * 73) * jolt, eye.z + dz); fov = lerp(64, 38, gunner.zoom);
    } else if (glass) {
      const d = wrapAngle(input.yaw - s.aimYaw); if (Math.abs(d) > 0.13) input.yaw = s.aimYaw + Math.sign(d) * 0.13; input.pitch = clamp(input.pitch, s.aimPitch - 0.1, s.aimPitch + 0.1); const k = Math.cos(input.pitch), [x, y, z] = boat ? onBoat(c, SIGHTS.twin) : onTurret(c, SIGHTS.cannon), jolt = shake * 0.008; eye.set(x + o[0], y + o[1], z + o[2]); camera.position.copy(eye); camera.lookAt(eye.x + Math.sin(input.yaw) * k + Math.sin(time * 61) * jolt, eye.y + Math.sin(input.pitch) + Math.sin(time * 73) * jolt, eye.z + Math.cos(input.yaw) * k); fov = lerp(26, 15, gunner.zoom * 2 - 1);
    } else {
      if (!has) { if (Math.abs(wrapAngle(input.yaw - gunner.yaw)) + Math.abs(input.pitch - gunner.pitch) > 1e-4) gunner.idle = 0; else gunner.idle += dt; if (gunner.idle > 1.4 && Math.abs(car.speed) > 2) { const k = 1 - Math.exp(-dt * 1.6); input.yaw += wrapAngle(heading(c) - input.yaw) * k; input.pitch += (-0.03 - input.pitch) * k; } gunner.yaw = input.yaw; gunner.pitch = input.pitch; } input.pitch = clamp(input.pitch, -0.7, 0.42);
      gunner.h = gunner.h === null || Math.abs(gunner.h - g.y) > 3 ? g.y : lerp(gunner.h, g.y, 1 - Math.exp(-dt * 10)); const y = input.yaw, p = input.pitch - 0.05, fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = Math.cos(y) * Math.cos(p), dist = (boat ? 16.5 : wader ? 11.6 : 10.2) + Math.min(boat ? 2.4 : wader ? 1.8 : 1.4, Math.abs(car.speed) * (boat ? 0.16 : wader ? 0.12 : 0.09)); focus.set(g.x, gunner.h + (boat ? 5 : wader ? 4.1 : 3.7), g.z); let d = dist;
      for (let t = 4; t <= dist; t += 0.4) { const x = focus.x - fx * t, z = focus.z - fz * t, w = waterAt(map, x, z), floor = Math.max(heightAt(map, x, z) + 0.4, w === null ? -1e9 : w + 0.3); if (focus.y - fy * t < floor || treeAt(map, x, z, 0.2)) { d = Math.max(4, t - 0.4); break; } } const wall = houseHit(map, focus.x, focus.y, focus.z, -fx * (d + 0.4), -fy * (d + 0.4), -fz * (d + 0.4)); if (wall) d = Math.max(3, Math.min(d, wall.t * (d + 0.4) - 0.4));
      chase.d = chase.d === undefined || d < chase.d ? d : lerp(chase.d, d, 1 - Math.exp(-dt * 3)); eye.set(focus.x - fx * chase.d, focus.y - fy * chase.d, focus.z - fz * chase.d); if (shake > 0.01) eye.y += Math.sin(time * 51) * shake * 0.07; camera.position.copy(eye); camera.lookAt(eye.x + fx, eye.y + fy, eye.z + fz); fov = lerp(62 + Math.min(boat ? 13 : wader ? 9 : 6, Math.abs(car.speed) * (boat || wader ? 0.5 : 0.35)), 40, Math.min(1, gunner.zoom * 2));
    }
    if (has) { camera.getWorldDirection(v3); const { x, y, z } = v3, t = lookedAt(eye, x, y, z, s.ride - 1); gunner.p.set(eye.x + x * t, eye.y + y * t, eye.z + z * t); gunner.range = Math.max(14, gunner.p.distanceTo(g)); }
    if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = top || glass ? fov : lerp(camera.fov, fov, 1 - Math.exp(-dt * 9)); camera.updateProjectionMatrix(); }
  }
  // what is sent for the turret: not where he looks, but how the gun has to point to hit that
  function laid(i) { const s = client.s, c = client.map?.cars?.[s.ride - 1]; if (s.hold && client.alive && c) { i.yaw = wrapAngle(input.yaw - (lift.in === s.ride ? lift.yaw : heading(c))); return i; }   // (in the hold: against the helicopter's nose, sim.js)
    const boat = c?.kind === BOAT; if (!(boat ? s.weapon === TWIN : c?.kind === TANKS && s.weapon === CANNON) || !client.alive || chase.in !== s.ride || !mans(c, s)) return i; [i.yaw, i.pitch] = boat ? toHit(c, trunnion(c), gunner.p, shellOf(), WATER.barrel) : toHit(c, breech(c), gunner.p); return i; }

  const views = [lookCar, lookHeli, lookTank, lookLift, lookBoat, null, lookBoat];
  function look(car, vehicles, dt, clock, impact = 0) {
    const s = client.s;
    rides = vehicles;
    time = clock;
    map = client.map;
    shake = impact;
    aim = 0;
    state.hidden = false;
    state.visible = true;
    state.foot = null;
    if (car?.kind !== LIFTS) lift.in = 0;
    if (car?.c) views[car.kind || 0](s, car, dt);
    else { chase.in = 0; roof.on = false; }
    const near = roof.on ? 0.04 : 0.1; if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }   // (his eye is close over the gun)
    state.aim = aim;
    state.shake = shake;
    state.range = gunner.range;
    return state;
  }
  return { look, laid, state };
}
