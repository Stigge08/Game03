// Fixed road furniture and switch times. Identical on server and clients,
// including after a late join. Snapshots carry head damage and fallen post directions.
import { heightAt, waterAt } from './terrain.js';
import { offRoad } from './trees.js';
import { M, army, PROPS, K, cellAt, TURNS, toHouse } from './houses.js';
import { fortsOf, fromFort } from './fort.js';
import { hash } from './weather.js';

export const POLE = 6.4, ARM = 1.65, THROW = 16;
export const houseDusk = h => .084 + .058 * hash(Math.round(h.x*16)*65537 + Math.round(h.z*16));
export const streetOn = (lamp, sunY) => !lamp.broken && -sunY >= lamp.dusk;

// Wider along the road, aimed slightly across it. The pavement behind the
// fixture catches a softer fringe. This also defines exposure for bot sight.
export function streetPower(f, x, z) {
  const u = x-f.x, v = z-f.z, along = u*f.dz-v*f.dx, across = u*f.dx+v*f.dz-1.6;
  const r = along*along/196 + across*across/(across < 0 ? 49 : 100);
  return r >= 1 ? 0 : (1-r)**2 / (1+2.6*r);
}

// only: a lamp [x, z, t] somebody wants to put down: gives it alone, or nothing where it can't stand
export function streetLayout(map, only = null) {
  const meta = map.meta || {}, roads = meta.roads || [], lamps = [], houses = map.houses?.list || [];
  const plaza = roads.find(r => r[1] === r[3] && r[2] === r[4]);
  const cx = plaza?.[1] ?? (meta.laid ? meta.spawn.x : roads[0]?.[1]) ?? 0, cz = plaza?.[2] ?? (meta.laid ? meta.spawn.z : roads[0]?.[2]) ?? 0;
  // on a map laid out by lay.js lamps stand close wherever there are houses, and far apart in the country
  const homes = meta.laid ? houses.filter(h => !army(h.m) && !h.works) : null, lived = (x,z) => homes.some(h => (h.x-x)**2+(h.z-z)**2 < 34**2);
  function place(px,pz,dx,dz,spacing) {
    if (Math.max(Math.abs(px),Math.abs(pz)) > map.half-3 || offRoad(roads,px,pz) < .55) return false;
    if (lamps.some(f => (f.px-px)**2+(f.pz-pz)**2 < spacing**2)) return false;
    const ground = heightAt(map,px,pz), water = waterAt(map,px,pz);
    if (water !== null && water > ground) return false;
    const x = px+ARM*dx, z = pz+ARM*dz;
    if (Math.abs(heightAt(map,x,z)-ground) > .85) return false;
    for (const h of houses) {
      if (Math.abs(px-h.x) > h.r+3 || Math.abs(pz-h.z) > h.r+3) continue;
      const [u,v] = toHouse(h,px,pz);
      if (h.b[0]?.k === K.pave) continue;
      if (PROPS.has(h.b[0]?.k)) {
        if (h.b.some(b => { const [a,c] = cellAt(h,b); return (a-u)**2+(c-v)**2 < 2.8**2; })) return false;
        continue;
      }
      if (Math.abs(u)<h.w*M.cell/2+.75 && Math.abs(v)<h.d*M.cell/2+.75) return false;
    }
    lamps.push({ street:true, px,pz,ground,x,y:ground+POLE,z,dx,dz,radius:.33, distance:(px-cx)**2+(pz-cz)**2 });
    return true;
  }
  function surround(x,z,r,count) {
    for (const [c,s] of TURNS) if (place(x+c*r,z+s*r,-c,-s,1.22*r) && !--count) break;
  }
  const own = ([x,z,t]) => place(x,z,TURNS[t][1],TURNS[t][0],3);
  if (only) { own(only); return lamps; }
  for (const l of meta.lamps || []) own(l);   // (put there by hand)
  if (plaza) surround(cx,cz,plaza[0]+1.2,4);
  for (const p of meta.battle?.flags || []) surround(p.x,p.z,7,2);
  const forts = fortsOf(map);
  for (const f of forts) {
    for (const [a,b] of [[5,-56],[16,-56],[-65,-17],[-65,-8],[60,-31],[60,31],[-60,31]]) {
      const [x,z] = fromFort(f,a,b), d = Math.hypot(f.x-x,f.z-z);
      place(x,z,(f.x-x)/d,(f.z-z)/d,8);
    }
  }
  if (!forts.length) for (const p of meta.battle?.bases || []) surround(p.x,p.z,12,3);
  for (const r of roads) {
    let next = 9, side = 1;
    for (let i=1;i+3<r.length;i+=2) {
      const a = r[i], b = r[i+1], vx = r[i+2]-a, vz = r[i+3]-b, length = Math.hypot(vx,vz);
      if (!length) continue;
      const tx=vx/length, tz=vz/length;
      while (next < length) {
        const x=a+tx*next, z=b+tz*next, urban=homes ? lived(x,z) : (x-cx)**2+(z-cz)**2 < 65**2;
        for (const sign of [side,-side]) {
          const dx=tz*sign, dz=-tx*sign;
          if (place(x-dx*(r[0]+1.25),z-dz*(r[0]+1.25),dx,dz,urban ? 10 : 14)) { side=-sign; break; }
        }
        next += urban ? 18 : homes ? 42 : 25;
      }
      next -= length;
    }
  }
  lamps.sort((a,b) => a.distance-b.distance);
  lamps.forEach((f,i) => { f.dusk = .004 + .074*i/lamps.length; });
  return lamps;
}
