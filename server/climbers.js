// Bots and the grappling hook. A Recon goes up on a roof by a flag, on the side away from it, and watches from behind the ridge; others now and
// then go in by a high window of a house at a flag the enemy holds, or up after a person who leads them. As everywhere a bot only makes up
// input: whether the hook holds is `hookFor`, what a player's marker asks too. The places are looked for once, a little in each tick, and
// again for a house that has changed. Down again he steps over the edge where he came up, or takes the stairs (fieldcraft.js).
import { heightAt } from '../shared/terrain.js';
import { BTN, CMD, TICK_RATE, groundAt, hookFor, newSoldier } from '../shared/sim.js';
import { HANGS, WALL, beside, openings } from '../shared/grapple.js';
import { inZone } from '../shared/battle.js';
import { classOf } from '../shared/classes.js';
import { army, housesAt, indoors } from '../shared/houses.js';
import { wrapAngle } from '../fieldkit/core/math.js';

const NEAR = 110, HOUSE = 30, HIGH = 3, REACH = 170, COMES = 130;       // m: roofs looked at round a flag; houses that are gone into by a window; how high up is worth it; how far the way there is known; from where he sets out
const A_SIDE = 5, EACH = 3, AGAIN = 25, SOON = 6, ASKS = 6, ROOFS = 0.9, WINDOWS = 0.5, OTHERS = 0.25;   // bots of a side at it at once, and for the same reason; s until the next time, and if something came between; s until the next time; s between two thoughts of it; how likely it then is: Recon onto a roof, anybody in by a high window, anybody else onto a roof close to the flag
const UNSEEN = 3, TOO_NEAR = 30, FIGHTS = 25, WAITS = 25, CLOSE = 60, STAYS = [45, 45], EYE = 1.05;          // s since he saw an enemy nearer than TOO_NEAR; m: an enemy so near ends it, one further off only holds him up, for WAITS s at most; how near the flag the roof is for those who are no Recon; s up there, and up to so many more
export class Climbers {
  constructor(craft) { this.craft = craft; this.bots = craft.bots; this.game = craft.game; this.battle = craft.battle; this.luck = craft.luck; this.of = new Map(); this.run = null; this.map = null; }
  update() { const { map } = this.game.current; if (this.map !== map) { this.map = map; this.of = new Map(); this.run = null; } if (!map.houses) return; this.run ??= this.search(map); for (let k = 0; k < 3 && this.run; k++) if (this.run.next().done) this.run = null; }
  *search(map) {
    const { flags } = this.battle; for (const h of [...map.houses.list]) {
      yield; const known = this.of.get(h); if (known?.again === h.again || army(h.m) || h.works || !flags.some((f) => Math.hypot(f.x - h.x, f.z - h.z) < NEAR)) continue; const { again } = h, list = [];
      for (const o of openings(h)) { yield; if (h.again !== again) break; const s = this.spot(map, h, o); if (!s) continue; if (o.roof) { yield; if (!this.crest(map, h, s)) continue; for (let f = 0; f < flags.length; f++) { const F = flags[f], d = Math.hypot(F.x - s.post.x, F.z - s.post.z); if (d > NEAR || d < 14 || (F.x - o.x) * o.ox + (F.z - o.z) * o.oz > -2) continue; yield; const v = this.craft.lookouts.view(map, s.post.x, s.post.y + EYE, s.post.z, F); if (v >= 0.4) (s.sees ??= {})[f] = v; } } list.push(s); }
      if (h.again === again) this.of.set(h, { again, list });
    }
    for (const h of this.of.keys()) if (!map.houses.list.includes(h)) this.of.delete(h); for (let k = 0; k < TICK_RATE; k++) yield;
  }
  // from where on the ground he can shoot it to this opening
  spot(map, h, o) {
    for (const off of [4.5, 6, 3.5]) {
      const [x, z] = beside(o, 0, WALL + off); if (!this.battle.nav?.open(x, z)) continue; const y = groundAt(map, x, z, h.y + 1), s = Object.assign(newSoldier(0), { x, z, y, yaw: o.yaw, aimYaw: o.yaw, grounded: true }); if (o.y - y < HIGH) return null;
      s.aimPitch = Math.atan2(o.y + (o.roof ? 0 : 0.5) - y - s.eye, off + WALL - (o.roof ? o.out : 0)); if (map.houses.list[hookFor(map, s)?.h] === h) return { h, again: h.again, o, x, z, y, yaw: o.yaw };
    } return null;
  }
  // where he kneels on a roof: so far below its ridge that he just sees over it
  crest(map, h, s) {
    const { o } = s, at = (d) => { const [x, z] = beside(o, 0, -d); return { x, z, y: groundAt(map, x, z, h.y + 40) }; }; let top = at(0.4); for (let d = 0.6; d < 12; d += 0.2) { const q = at(d); if (q.y < top.y - 0.02 || q.y > top.y + 0.6) break; top = { ...q, d }; } if (!top.d) return false;
    s.post = at(Math.max(0.5, top.d - 0.9)); return s.post.y > h.y + HIGH;
  }
  up(p) { const c = p.bot.climb; return !!c && c.phase !== 'to'; }
  // on a roof, however he came there
  roof(map, s) { return s.grounded && s.y > heightAt(map, s.x, s.z) + 1.5 ? housesAt(map, s.x, s.z).find((h) => !army(h.m) && !h.works && s.y > h.y + h.n * 3 - 0.35 && !indoors(map, s.x, s.y, s.z)) || null : null; }
  free(p) { const b = p.bot; return !(b.house || b.watch || b.run || b.aid || b.cover || b.trip || b.mend || b.post || b.hunt || b.creep || b.raid || b.lay || b.lie || b.throwing || b.shell || b.calling || b.leaves || b.foe) && p.s.weapon === 1 && p.s.grounded && !p.s.act; }
  // ---- b.climb: { at: the spot, why: 'watch', 'window' or 'lead', phase: 'to', 'aim', 'rope', 'on', 'down', till } ----  a few times a second (fieldcraft.js, look)
  look(p, f, flag, now) {
    const b = p.bot, s = p.s, { map } = this, C = b.climb, lead = b.with && this.battle.squads.guide(p); if (!map?.houses) return;
    if (C) {
      if (b.watch?.at.roof && C.phase !== 'on') b.watch = null; if (C.phase === 'to' && (b.trip || b.house || (b.foe && b.far < FIGHTS) || (C.why !== 'lead' && b.with) || C.at.h.again !== C.at.again || now > C.till)) return this.end(p, now, SOON);
      if (C.phase === 'on') { if (!this.roof(map, s)) { b.watch = null; return this.end(p, now); } if (C.why === 'watch' ? !b.watch : !lead || lead.s.y < s.y - 2.5) { b.watch = null; this.phase(C, 'down', now, 12); } }
      if (C.phase !== 'to') b.aid = b.trip = b.cover = b.spot = b.house = null; return;
    }
    if (b.watch?.at.roof) b.watch = null; const on = this.roof(map, s); if (on && !b.house) { const o = openings(on).filter((q) => q.roof).sort((m, n) => Math.hypot(m.x - s.x, m.z - s.z) - Math.hypot(n.x - s.x, n.z - s.z))[0]; if (o) { b.climb = { at: { h: on, again: on.again, o }, why: 'down' }; this.phase(b.climb, 'down', now, 12); } return; }
    if (s.grapC || now < (b.climbAt || 0) || now < b.under || !this.free(p) || (b.seen && now - b.seen.at < UNSEEN * TICK_RATE && Math.hypot(b.seen.x - s.x, b.seen.z - s.z) < TOO_NEAR)) return;
    // up after a person who leads
    if (lead && !lead.bot && lead.alive && !lead.s.ride && !lead.s.air) { const h = lead.s.grap >= HANGS ? map.houses.list[lead.s.grapH - 1] : this.roof(map, lead.s); if (h && Math.hypot(h.x - s.x, h.z - s.z) < 40) { const at = this.best(p, this.of.get(h)?.list.filter((q) => q.o.roof), 60); if (at) return this.send(p, at, 'lead', now); } }
    if (b.with || this.battle.squads.party(p)) return; const far = Math.hypot(flag.x - s.x, flag.z - s.z); if (far > COMES) return; let n = 0; const why = {}; for (const q of this.bots.all()) if (q !== p && q.alive && q.team === p.team && q.bot.climb) { n++; why[q.bot.climb.why] = (why[q.bot.climb.why] || 0) + 1; } if (n >= A_SIDE) return;
    const all = [...this.of.values()].filter((q) => q.list.length && q.list[0].h.again === q.again).flatMap((q) => q.list);
    const asked = () => { b.climbAt = now + (ASKS + this.luck() * ASKS) * TICK_RATE; };   // (only once there is something to choose)
    if (classOf(s).bot.watches) { if (b.wants?.window && b.wants.f === f && now < b.wants.till) return; const roofs = all.filter((q) => q.sees?.[f]); if (!roofs.length || why.watch >= EACH || (inZone(flag, s) && flag.owner !== p.team)) return; asked(); if (this.luck() > ROOFS) return; const at = this.best(p, roofs, REACH, (q) => q.sees[f] * 20); if (at) this.send(p, at, 'watch', now, f); return; }
    const near = why.watch >= EACH || far > CLOSE + 20 ? [] : all.filter((q) => q.sees?.[f] && Math.hypot(q.post.x - flag.x, q.post.z - flag.z) < CLOSE); if (near.length && this.luck() < OTHERS) { asked(); const at = this.best(p, near, 70, (q) => q.sees[f] * 20); if (at) return this.send(p, at, 'watch', now, f); }
    const high = why.window >= EACH ? [] : all.filter((q) => !q.o.roof && Math.hypot(q.h.x - flag.x, q.h.z - flag.z) < HOUSE && !this.taken(q.h, p)); if (!high.length) return; asked(); if (this.luck() > WINDOWS) return;
    const at = this.best(p, high, 70, (q) => ((flag.x - q.o.x) * q.o.ox + (flag.z - q.o.z) * q.o.oz < 0 ? 12 : 0)); if (at) this.send(p, at, 'window', now, f);
  }
  taken(h, p) { return this.game.ruins?.falls.has(h) || [...this.bots.all()].some((q) => q !== p && q.alive && q.team === p.team && (q.bot.house?.h === h || q.bot.climb?.at.h === h)); }
  best(p, list, most, worth = () => 0) { let best = null, top = -Infinity; for (const q of list || []) { const d = Math.hypot(q.x - p.s.x, q.z - p.s.z); if (d > most || [...this.bots.all()].some((o) => o !== p && o.alive && o.bot.climb?.at === q)) continue; const v = worth(q) - d * 0.25 + this.luck() * 6; if (v > top) { top = v; best = q; } } return best; }
  send(p, at, why, now, f = 0) { p.bot.climb = { at, why, f }; this.phase(p.bot.climb, 'to', now, 25 + Math.hypot(at.x - p.s.x, at.z - p.s.z) / 1.6); }
  phase(C, phase, now, s) { C.phase = phase; C.since = now; C.till = now + s * TICK_RATE; }
  end(p, now, s = AGAIN) { p.bot.climb = null; p.bot.climbAt = now + s * TICK_RATE; }
  // every tick (bots.js, act). True: this is all he does now
  act(p, i, now) {
    const b = p.bot, s = p.s, C = b.climb, { at } = C, { o } = at, { map } = this, look = (yaw, pitch) => { this.bots.turn(b, yaw, pitch, 0.09); i.yaw = b.yaw; i.pitch = b.pitch; }, step = (x, z, most) => this.craft.tread(i, [x - s.x, z - s.z], most);
    if (C.phase === 'on') return this.post(p, i, now);
    if (C.phase === 'to') {
      if (b.foe || b.aid || b.run || b.cover) { if ((C.held = (C.held || 0) + 1) < WAITS * TICK_RATE) C.till++; return false; }   // (first that, as he would anyway; then on)
      const d = Math.hypot(at.x - s.x, at.z - s.z); if (d < 0.5) { this.phase(C, 'aim', now, 5); return true; } let to = [at.x, at.z];
      if (d > 2.2 && !(now % 15 && C.straight) && !(C.straight = d < 12 && this.bots.engineers.straight(s, at.x, at.z))) { const { nav } = this.battle; if (!at.field) { at.flood ??= nav.flood(at.x, at.z, REACH, 300); at.field = at.flood.next().value || null; if (at.field) at.flood = null; else return false; } const w = nav.next(at.field, s.x, s.z, 3); if (!w) { this.end(p, now); return false; } to = w; }
      const go = [to[0] - s.x, to[1] - s.z]; look(Math.atan2(...go), 0); if (d < 2.2) step(...to); else this.bots.walk(p, i, go, d > 6, now, map); return true;
    }
    if (C.phase !== 'down' && !o.roof) this.craft.rooms.of(map, at.h, now);   // (so that he knows his way about once he is in)
    if (C.phase === 'aim') {
      if (s.grap) { this.phase(C, 'rope', now, 40); return true; } if (now > C.till || at.h.again !== at.again) { this.end(p, now); return false; }
      const pitch = Math.atan2(o.y + (o.roof ? 0 : 0.5) - s.y - s.eye, Math.hypot(o.x - s.x, o.z - s.z) - (o.roof ? o.out : 0)), yaw = Math.atan2(o.x - s.x, o.z - s.z); look(yaw, pitch); if (Math.hypot(at.x - s.x, at.z - s.z) > 0.6) step(at.x, at.z, 0.6);
      if (now - C.since > 25 && now % 10 === 0 && Math.abs(wrapAngle(yaw - b.yaw)) < 0.03 && Math.abs(pitch - b.pitch) < 0.03 && hookFor(map, { ...s, aimYaw: b.yaw, aimPitch: b.pitch })) i.cmd = CMD.HOOK; return true;
    }
    if (C.phase === 'rope') {
      if (s.grap) { look(o.yaw, 0.5); i.mz = 1; if (now > C.till) i.buttons |= BTN.CROUCH; return true; }
      if (!s.grounded) return true; if (o.roof && this.roof(map, s)) { this.phase(C, 'on', now, (STAYS[0] + this.luck() * STAYS[1]) * (classOf(s).bot.watches ? 1 : 0.5)); return true; }
      const plan = !o.roof && s.y > at.h.y + 1.5 && this.craft.rooms.of(map, at.h, now); this.end(p, now); if (plan && plan.posts.length) { const post = plan.posts.filter((q) => q.floor).sort((m, n) => Math.hypot(m.x - s.x, m.z - s.z) - Math.hypot(n.x - s.x, n.z - s.z))[0] || plan.posts[0], H = { h: at.h, again: at.h.again, f: C.f, plan, post, path: this.craft.rooms.way(plan, post.n), k: 0, phase: 'in', till: now + (STAYS[0] + this.luck() * STAYS[1]) * 0.4 * TICK_RATE, moved: now, best: Infinity }; H.k = this.craft.close(s, H); b.house = H; } return false;   // (inside he takes a window, and later the stairs: fieldcraft.js)
    }
    // over the edge again: straight out from the wall, from wherever he is
    if (!this.roof(map, s) && s.grounded) { this.end(p, now); return false; } if (now > C.till) { C.turn = (C.turn || 0) + 1; this.phase(C, 'down', now, 6); } const a = Math.atan2(o.ox, o.oz) + (C.turn || 0) * Math.PI / 2; look(a, -0.3); step(s.x + Math.sin(a) * 2, s.z + Math.cos(a) * 2, C.turn ? 1 : 0.8); return true;
  }
  // up there: to his place behind the ridge, and then he watches as from any lookout (lookouts.js)
  post(p, i, now) {
    const b = p.bot, s = p.s, C = b.climb, { post } = C.at; if (!post || b.run) return false; const d = Math.hypot(post.x - s.x, post.z - s.z);
    if (C.why === 'watch' && !b.watch && !C.took) { C.took = true; const F = this.battle.flags[C.f]; b.watch = { at: { ...post, yaw: Math.atan2(F.x - post.x, F.z - post.z), f: C.f, lies: false, roof: true }, there: d < 3, stays: true, since: now, seen: now, till: C.till }; }
    if (d > 0.45 && (d > 1.2 || !C.there)) { C.there = false; const a = Math.atan2(post.x - s.x, post.z - s.z); this.bots.turn(b, a, 0, 0.09); i.yaw = b.yaw; i.pitch = b.pitch; this.craft.tread(i, [post.x - s.x, post.z - s.z], 0.8); if (s.weapon !== 1 && !s.act && !s.next) i.cmd = CMD.HANDS + 1; return true; } C.there = true; if (b.watch) b.watch.there = true; i.buttons |= BTN.CROUCH; return false;
  }
}
