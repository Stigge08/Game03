// Help with aiming, for gamepads only. Near an enemy in plain sight the stick turns the view more slowly, and while the player moves
// or looks round it goes a part of the way along with one who passes. It never turns the view towards anybody, bends no bullet, and
// works on the player's own view before the input is sent, so the server knows nothing of it. No DOM, no Three.js: tests run it.
import { seated } from '../../shared/transport.js';
import { friends } from '../../shared/battle.js';
import { meet } from '../../shared/bullets.js';
import { inGrass } from '../../shared/prone.js';
import { veiled } from '../../shared/smoke.js';
import { branches } from '../../shared/trees.js';
import { isDown } from '../../shared/sim.js';
import { NORMAL, STEPS, helpStep } from './input-settings.js';
import { clamp, wrapAngle } from '../../fieldkit/core/math.js';

// near, none: metres, all of it and nothing left; edge: radians round the body over which it fades, unzoomed; wide: half a body, m;
// most: radians a second it may turn the view; ease: seconds until it is there; shows: how much of him must show between branches
export const HELP = { near: 45, none: 130, edge: 0.06, wide: 0.32, most: 1.5, ease: 0.09, shows: 0.6 };
const heights = (o) => (o.prone ? [0.1, 0.55] : o.crouch ? [0.15, 1.2] : [0.15, 1.75]);   // from and to over his feet
// can he be helped against o at all?
export const counts = (me, o) => o.hp !== 0 && !o.dead && !o.ride && !o.air && !isDown(o) && !friends(me, o);
// does he see him: nothing solid, no smoke, not much of him behind branches, and not lying in the grass
export function inSight(map, eye, o, d, smokes) {
  if (o.prone && inGrass(map, o.x, o.z)) return false; const y = o.y + heights(o)[1] - 0.25;
  return !meet(map, eye.x, eye.y, eye.z, o.x, y, o.z) && !veiled(smokes, 0, eye.x, eye.y, eye.z, o.x, y, o.z) && branches(map, eye, o, d, eye.y, y) >= HELP.shows;
}
export class AimHelp {
  constructor() { this.step = NORMAL; this.last = null; this.k = 0; }
  drop() { this.last = null; this.k = 0; }
  // Whom the crosshair is on or near: { o, d, yaw, pitch, k }, k from 0 to 1. eye: where the line of the view begins
  find(map, me, eye, yaw, pitch, people, zoom, smokes) {
    const edge = HELP.edge * zoom, list = [];
    for (const o of people) {
      if (!counts(me, o)) continue; const x = o.x - eye.x, z = o.z - eye.z, d = Math.hypot(x, z); if (d > HELP.none || d < 1) continue;
      const to = Math.atan2(x, z), [low, high] = heights(o), a = Math.atan2(o.y + low - eye.y, d), b = Math.atan2(o.y + high - eye.y, d);
      const off = Math.hypot(Math.max(0, Math.abs(wrapAngle(to - yaw)) - Math.atan2(HELP.wide, d)), Math.max(0, a - pitch, pitch - b)); if (off >= edge) continue;
      list.push({ o, d, yaw: to, pitch: (a + b) / 2, off, k: (1 - off / edge) * clamp((HELP.none - d) / (HELP.none - HELP.near), 0, 1) });
    }
    list.sort((p, q) => p.off - q.off || p.d - q.d); return list.slice(0, 3).find((q) => inSight(map, eye, q.o, q.d, smokes)) || null;
  }
  // The stick has turned the view from (yaw, pitch) to v.yaw and v.pitch. Changes v. moves: the player walks or looks round with his sticks
  apply(dt, v, yaw, pitch, moves, hit) {
    const { slow, follow } = STEPS[this.step], was = this.last; this.k += ((hit?.k || 0) - this.k) * (1 - Math.exp(-dt / HELP.ease)); this.last = hit && { id: hit.o.id, yaw: hit.yaw, pitch: hit.pitch };
    const left = 1 - slow * this.k; v.yaw = yaw + (v.yaw - yaw) * left; v.pitch = pitch + (v.pitch - pitch) * left; if (!hit || !moves || was?.id !== hit.o.id) return;
    const most = HELP.most * dt, part = follow * this.k; v.yaw += clamp(wrapAngle(hit.yaw - was.yaw) * part, -most, most); v.pitch += clamp((hit.pitch - was.pitch) * part, -most, most);
  }
}
// Hangs it on a player's controls. fov(): what the camera sees, up and down, in degrees; smokes(): clouds that hang, as veiled wants them, their age counted from tick 0
export function helpAim(input, client, { guest = false, fov, smokes = () => [] }) {
  const help = input.aimHelp = new AimHelp(); help.step = helpStep(guest);
  input.assist = (dt, yaw, pitch) => {
    const s = client.s, map = client.map;
    if (!STEPS[help.step].slow || input.device !== 'pad' || input.blockGame || input.still || !map || !client.alive || s.dead || !(s.hp > 0) || seated(s) || s.man || s.air || !(s.weapon === 1 || s.weapon === 2)) return help.drop();
    const [a, b, c] = client.offset, eye = { x: s.x + a - Math.cos(yaw) * s.side, y: s.y + b + s.eye, z: s.z + c + Math.sin(yaw) * s.side };
    const hit = help.find(map, { team: client.team }, eye, input.yaw, input.pitch, client.others(), Math.tan(fov() * Math.PI / 360) / Math.tan(31 * Math.PI / 180), smokes());
    help.apply(dt, input, yaw, pitch, !!(input.gp.mx || input.gp.mz) || input.yaw !== yaw || input.pitch !== pitch, hit); input.pitch = clamp(input.pitch, -1.35, 1.35);
  };
}
