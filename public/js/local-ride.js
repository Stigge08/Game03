// Merge the guest's prediction into the render list only. The driver owns
// movement, while another local player may independently control the turret.
import { kindOf } from '../../shared/vehicles.js';
import { travels } from '../../shared/car.js';
import { ahead as flyAhead } from '../../shared/heli.js';
import { KIND as TANK, CANNON, ahead as rollAhead, aimsAt, mans } from '../../shared/tank.js';
import { TWIN } from '../../shared/boat.js';

export function guestRide(cars, guest, acc) {
  const { s, map } = guest, i = s.ride - 1;
  if (!guest.alive || s.dead || i < 0) return -1;
  const c = map?.cars?.[i];
  if (!c || !cars[i] || cars[i].kind !== c.kind || c.seats[s.seat] !== guest.id) return -1;
  if (!s.seat) {
    const turret = cars[i];
    cars[i] = kindOf(c).flies ? flyAhead(c, acc) : c.kind ? rollAhead(c, acc) : { ...c, travel: travels(c) };
    if (c.kind === TANK && c.seats[1] && c.seats[1] === turret.seats[1]) {
      cars[i].gy = turret.gy;
      cars[i].gp = turret.gp;
    }
  }
  if ((s.weapon === CANNON || s.weapon === TWIN) && mans(c, s) && s.oz) {
    const [gy, gp] = aimsAt(cars[i], s.aimYaw, s.aimPitch);
    cars[i] = { ...cars[i], gy, gp, load: c.kind === TANK ? Math.max(cars[i].load, s.cool) : 0 };
  }
  return s.seat ? -1 : i;
}
