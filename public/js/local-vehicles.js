// A separate set of the regular instruments for each local camera.
import * as THREE from 'three';
import { HeliHud } from './helihud.js';
import { TankHud } from './tankhud.js';
import { LiftHud } from './lifthud.js';
import { HeightMeter } from './height.js';
import { seatsOf } from '/shared/car.js';
import { HELI, clear } from '/shared/heli.js';
import { HATCH, KIND as TANK } from '/shared/tank.js';
import { KIND as BOAT } from '/shared/boat.js';
import { KIND as WADER } from '/shared/amphib.js';
import { KIND as LIFT, LIFTER, CHUTE, ROPE, SAFE, under as ropeGap } from '/shared/transport.js';

export class LocalVehicles {
  constructor(section) {
    const box = document.createElement('div');
    box.className = 'local-vehicles';
    box.hidden = true;
    section.append(box);
    this.box = box;
    const add = name => {
      const div = document.createElement('div');
      div.className = name;
      box.append(div);
      return div;
    };
    this.heli = new HeliHud(add('crew-hud'));
    this.tank = new TankHud(add('crew-hud crew-tank'));
    this.lift = new LiftHud(add('crew-hud crew-lift'));
    this.height = new HeightMeter(add('crew-height'));
    this.seat = add('crew-seat');
    this.hint = add('crew-hint');
    this.point = new THREE.Vector3();
  }
  update(c, input, camera, view, state, dt) {
    const { s, map } = c;
    const car = c.alive && !s.dead && s.ride && view?.c;
    this.box.hidden = !car;
    if (!car) return;
    const to = p => {
      const v = this.point.copy(p).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) return null;
      return [(v.x + 1) * innerWidth / 4, (1 - v.y) * innerHeight / 2];
    };
    const air = car.kind & 1, high = air ? Math.max(0, s.hang > 0 ? ropeGap(map, car, s) : clear(map, car)) : null;
    this.heli.update(s, car.kind === 1 ? car : null, map, to, high, input.cap('use'), dt);
    this.height.update(high, car.vy || 0, dt, { top: car.kind === LIFT ? LIFTER.high : HELI.high, jump: CHUTE, light: SAFE, ropes: car.kind === LIFT ? ROPE : 0 });
    this.lift.update(s, car.kind === LIFT ? car : null, high, { use: input.cap('use'), jump: input.cap('jump'), ramp: input.cap('gadget'), doors: input.cap('doors') });
    this.tank.update(s, car.kind === TANK || car.kind === BOAT || car.kind === WADER || (!car.kind && s.weapon === HATCH && !s.act) ? car : null, { map, to, bases: c.battle?.bases, team: c.team,
      sighted: state.hidden, range: state.range, dt, key: input.cap('grenade'), ramp: input.cap('gadget'), loaded: () => {} });
    const seats = seatsOf(car), name = seats[s.seat]?.name || 'Passenger';
    const text = name + '   ·   ' + Math.round(car.hp) + '% hull   ·   ' + (car.tyres ? 'Bad tyre   ·   ' : '') +
      (car.fuel === undefined ? '' : (car.fills ? 'Refuelling' : Math.round(car.fuel) + '% fuel') + '   ·   ') + Math.round(Math.abs(view.speed || 0) * 3.6) + ' km/h';
    if (this.seat.textContent !== text) this.seat.textContent = text;
    const change = seats.some((_, i) => i !== s.seat && (!car.seats[i] || map.isBot?.(car.seats[i])));
    const exit = air && high > 1.2 ? high >= CHUTE ? 'Jump out' : 'Too low to jump' : 'Exit';
    const hint = (change ? input.cap('last') + ' Change seat     ' : '') +
      (air && high > 1.2 && high < CHUTE ? '' : input.cap('use') + ' ') + exit;
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
  }
}
