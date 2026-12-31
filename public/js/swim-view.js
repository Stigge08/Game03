// What a swimmer sees: on which side of the surface his view is (never half way through it), his breath, and the two hints. Used by both halves of a split screen
import { DEEP, LUNG, FLOATS, UNDER, below } from '/shared/swim.js';
import { heightAt, waterAt } from '/shared/terrain.js';

const OVER = 0.2, BENEATH = 0.3;
// p: the point his view turns about; it is moved off the surface. 1: over the water, -1: under it, 0: he doesn't swim
export function waterSide(map, s, p) { const w = s.swim ? waterAt(map, p.x, p.z) : null; if (w === null) return 0; if (p.y > w - 0.05) { p.y = Math.max(p.y, w + OVER); return 1; } p.y = Math.max(heightAt(map, p.x, p.z) + 0.25, Math.min(p.y, w - BENEATH)); return -1; }
// may the camera be there? side: as above; 0 and 1: over ground and water
export function dry(map, side, x, y, z) { const w = waterAt(map, x, z), h = heightAt(map, x, z) + 0.25; return side < 0 ? y > h && w !== null && y < w - BENEATH + 0.08 : y > h && (w === null || y > w + OVER - 0.01); }
export const sunk = (map, p) => (waterAt(map, p.x, p.z) ?? -1e9) > p.y;

export class Breath {
  constructor(root) { this.box = document.createElement('div'); this.box.className = 'breath'; this.box.hidden = true; this.box.innerHTML = '<span></span><i><b></b></i>'; root.append(this.box); [this.text, this.bar] = this.box.children; this.was = ''; this.floats = 0; }
  // hints: may one be shown; cap: what a key is called. How to dive is said for a few seconds where it can be done; how to come up once his breath runs low
  update(map, s, dt, hints, cap) {
    const on = !!s.swim && s.hp > 0 && !s.dead, under = on && below(s), left = Math.max(0, 1 - (s.lung || 0) / LUNG); this.floats = on ? this.floats + dt : 0;
    const deep = on && s.swim === FLOATS && this.floats < 6 && (waterAt(map, s.x, s.z) ?? 0) - heightAt(map, s.x, s.z) > DEEP, text = !on ? '' : s.swim === UNDER && (left < 0.4 || (hints && s.swimT < 240)) ? `${cap('jump', 'Jump')}: up for air` : deep && hints ? `${cap('crouch', 'Crouch')}: dive` : '', bar = on && (under || left < 0.97);
    const now = `${text}|${bar ? Math.round(left * 100) : ''}`; if (now === this.was) return; this.was = now; this.box.hidden = !text && !bar; this.text.textContent = text; this.bar.hidden = !bar; this.bar.firstChild.style.width = `${left * 100}%`; this.box.classList.toggle('low', bar && left < 0.3);
  }
}
