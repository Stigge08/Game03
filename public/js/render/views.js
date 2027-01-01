// The picture of each kind of vehicle, by the number in its description (shared/vehicles.js). `from` is where its model lies in the loaded assets
import { CarView } from './car.js';
import { HeliView } from './heli.js';
import { TankView } from './tank.js';
import { TransportView } from './transport.js';
import { BoatView } from './boat.js';
import { AmphibView } from './amphib.js';
export const VIEWS = { 0: { view: CarView, from: 'car' }, 1: { view: HeliView, from: 'heli' }, 2: { view: TankView, from: 'tank' }, 3: { view: TransportView, from: 'lift' }, 4: { view: BoatView, from: 'boat' }, 6: { view: AmphibView, from: 'amphib' } };
export const viewOf = (c, assets, world) => { const { view: View, from } = VIEWS[c.kind || 0]; return new View(assets[from], world, () => assets.physics); };
