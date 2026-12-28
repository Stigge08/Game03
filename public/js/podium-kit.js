import { carries, classOf, gadgetOf } from '../../shared/classes.js';
import { gunIn } from '../../shared/weapons.js';
import { PACKS, TOOL } from '../../shared/packs.js';
import { RECON } from '../../shared/strike.js';
import { CHARGE, CHARGES } from '../../shared/charges.js';

// Mounted weapons stay on their vehicle. A dismounted portrait carries the class primary.
export function podiumKit(player) {
  const { kit, weapon: slot } = player;
  const weapon = [0,1,2,3,TOOL,RECON,CHARGE].includes(slot) && carries(player,slot) ? slot : 1;
  const label = weapon === 0 ? classOf(player).gunName + ' (stowed)' : weapon === TOOL ? PACKS[classOf(player).tool].name :
    weapon === RECON ? 'Binoculars' : weapon === CHARGE ? CHARGES[gadgetOf(player)].name :
    gunIn(player,weapon).name;
  return { kit, weapon, helmet:player.helmet ?? classOf(player).helmet, label };
}
