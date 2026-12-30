// The ropes from the transport helicopter: the workbench's rope in pieces, its snap link, weighted end and roll, and each man's hook,
// sling and belt clip. Everything of one kind and level is one draw call, for all ropes there are. It is laid after the soldiers have
// their pose, so that it runs through their hands: eye, left hand, hook, round the right hip, right hand, and down.
// `Strands` only lays pieces along a line of points and knows nothing of helicopters: a grappling hook can lay its own with it.
import * as THREE from 'three';
import { END, HUNG, DROP, KIND, ROPES, onRope, ropeOf } from '/shared/transport.js';
import { groundAt } from '/shared/sim.js';
import { clamp } from '/fieldkit/core/math.js';
import { lit } from './light.js';
import { json, models } from './load.js';

const DIR = '/assets/equipment/rappel_rope_generic/', UP = new THREE.Vector3(0, 1, 0), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const MOST = { rope: 420, short: 900, top: 12, end: 12, coil: 12, hook: 12, sling: 12, clip: 12 }, TALL = 1.85, FULL = END + DROP + HUNG + 0.5;
const m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), s1 = V(), d1 = V();

let one = null;
export const loadRopes = (renderer) => (one ??= (async () => {
  const L = models(renderer), kit = await json(DIR + 'manifest.json'), T = kit.files.textures, [glb, map, normalMap, orm] = await Promise.all([L.loadAsync(DIR + kit.files.model), ...[T.colour, T.normal, T.orm].map((f) => L.ktx2Loader.loadAsync(DIR + f))]);
  for (const t of [map, normalMap, orm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; } map.colorSpace = THREE.SRGBColorSpace;
  const material = lit(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1, vertexColors: true }), { rim: true }); glb.scene.updateMatrixWorld(true);
  // (the sling's bend is a shape key, which an instanced mesh would pay for with a texture of its own: a slack one is drawn shorter)
  const parts = Object.fromEntries(Object.entries(kit.parts).map(([n, list]) => [n, list.map((l) => { const o = glb.scene.getObjectByName(l.node), g = o.geometry.clone(); g.morphAttributes = {}; return { g, m: o.matrixWorld.clone(), from: l.screenHeightMin ?? 0 }; })]));
  return { kit, parts, material };
})());

export class Strands {
  constructor(scene, { kit, parts, material }) {
    this.kit = kit; this.parts = parts; this.sets = {};
    for (const n in parts) this.sets[n] = parts[n].map(({ g, m }) => { const o = new THREE.InstancedMesh(g, material, MOST[n]); o.count = 0; o.visible = false; o.frustumCulled = false; o.castShadow = n === 'rope' || n === 'short' || n === 'coil'; o.receiveShadow = true; scene.add(o); return { o, m, n: 0 }; });
  }
  begin() { for (const n in this.sets) for (const s of this.sets[n]) s.n = 0; }
  // the level for something seen by a man's height on the screen (0 to 1), or -1: too small to draw
  level(part, share) { const L = this.parts[part], k = L.findIndex((l) => share >= l.from); return k; }
  put(part, level, m) { const L = this.sets[part], s = L[Math.min(level, L.length - 1)]; if (level < 0 || s.n >= MOST[part]) return; s.o.setMatrixAt(s.n++, d2.multiplyMatrices(m, s.m)); }
  // pieces from the first to the last of these points, each stretched a little so that they come out even. wide: thicker, far off
  lay(line, part, level, wide = 1) {
    const size = part === 'short' ? this.kit.rope.short : this.kit.rope.piece, run = [0]; for (let i = 1; i < line.length; i++) run.push(run[i - 1] + line[i].distanceTo(line[i - 1])); const all = run[run.length - 1]; if (all < 1e-3) return;
    let k = 1; const on = (d) => { while (k < run.length - 1 && run[k] < d) k++; return line[k - 1].clone().lerp(line[k], (d - run[k - 1]) / Math.max(1e-6, run[k] - run[k - 1])); };
    const n = Math.max(1, Math.round(all / size)); for (let i = 0, a = on(0); i < n; i++) { const b = on(all * (i + 1) / n), d = d1.copy(a).sub(b), l = d.length(); this.put(part, level, m1.compose(a, q1.setFromUnitVectors(UP, d.divideScalar(l || 1)), s1.set(wide, l / size, wide))); a = b; }
  }
  end() { for (const n in this.sets) for (const { o, n: c } of this.sets[n]) { if (!c && !o.count) continue; o.count = c; o.visible = c > 0; if (c) { o.instanceMatrix.clearUpdateRanges(); o.instanceMatrix.addUpdateRange(0, c * 16); o.instanceMatrix.needsUpdate = true; } } }
}
const d2 = new THREE.Matrix4(), bezier = (a, b, c, d) => new THREE.CubicBezierCurve3(a, b, c, d).getPoints(12);
const place = (p, x, y, z, s = 1) => new THREE.Matrix4().makeBasis(x, y, z).scale(s1.set(1, s, 1)).setPosition(p);

// the clips' own marks and measures (`rappel_*` in the clips' manifest), by the state soldier.js gives: v.tie = { id, t, k, shift }
const PULL = 0.45, FAR = 60;
export class RopeView {
  constructor(world, kit) { this.world = world; this.S = new Strands(world.scene, kit); this.out = new WeakMap(); this.kit = kit.kit; }
  // rides: the views of the vehicles; people: [soldier, his view]; clips: what the manifest says of each rappel clip
  update(rides, people, clips, dt, eye, second, fov = 1) {
    const { S, world } = this, users = new Map(); S.begin(); this.clips = clips;
    for (const [s, v] of people) { if (!v.tie) continue; v.tie.at = v.tie.hook = null; if (s.ride && s.hang > 0) v.tie.on = { ride: rides[s.ride - 1], k: ropeOf(s) }; if (v.tie.on?.ride) users.set(`${rides.indexOf(v.tie.on.ride)} ${v.tie.on.k}`, v); }
    const near = (p) => Math.min(eye.distanceTo(p), second ? second.distanceTo(p) : 1e9);
    rides.forEach((R, i) => {
      const c = R?.c; if (!c || R.kind !== KIND || R.burnt || R.secret) { if (R) this.out.delete(R); return; } let O = this.out.get(R); if (!O && !c.hung) return; if (!O) this.out.set(R, (O = [0, 0, 0, 0]));
      ROPES.forEach(([x, , z], k) => {
        const on = (c.hung || 0) >> k & 1, L = (O[k] = clamp(O[k] + (on ? 24 : -11) * dt, 0, FULL)); if (!L) return;
        const E = V(...onRope(c, x, z, 0)), v = users.get(`${i} ${k}`), body = v?.group.visible && !v.limp ? v : null, d = body ? Math.min(near(E), near(body.group.position)) : near(E), share = TALL * fov / Math.max(0.5, 2 * d * 0.6), wide = Math.max(1, d * 0.028), lvl = Math.max(0, S.level('rope', share));
        this.rope(R, c, x, z, k, E, L, on, lvl, wide, share, body && lvl < 2 ? body : null);
      });
    });
    for (const [s, v] of people) if (v.tie && v.group.visible && !v.limp && near(v.group.position) < FAR) this.gear(v, TALL * fov / Math.max(0.5, 1.2 * near(v.group.position)));
    this.also?.(S); S.end();
  }
  // where things are on him now: his belt, hook and hands
  at(v) {
    if (v.tie.at) return v.tie.at; const { sling } = this.kit, B = v.bones, W = this.belt(v), G = v.tie, info = this.clips[G.id]; v.group.updateMatrixWorld(true); const tab = new THREE.Matrix4().compose(W.p, W.q, s1.set(1, 1, 1)).premultiply(B.pelvis.matrixWorld), side = V(), up = V(), ahead = V(); tab.extractBasis(side, up, ahead); side.normalize(); ahead.normalize();
    const palm = (q) => { const g = info?.ropeGrip?.[q], b = B[`socket_hand_${q}`]; return b.localToWorld(g ? V(...g) : V(0, 0, 0.04)); }, thumb = V().setFromMatrixColumn(B.socket_hand_r.matrixWorld, 1).normalize();
    return (G.at = { tab, bow: V(...sling.clipBow).applyMatrix4(tab), side, ahead, L: palm('l'), R: palm('r'), thumb, fist: B.socket_hand_r.getWorldPosition(V()) });
  }
  belt(v) { const w = this.kit.wearers[`character.${v.body.name}`] || this.kit.wearers['character.rugged_operator']; return { p: V(...w.clip.position), q: new THREE.Quaternion(...w.clip.quaternion) }; }
  // is he fast to it: between the hook's click and the moment he takes his hands off
  fast(G) { const M = this.clips[G.id].marks; return G.id === 'rappel_hook' ? G.t >= M.hook_on : G.id === 'rappel_land' ? G.t < M.hands_off : true; }
  // where the hook is, and which way it points
  hook(v, E) {
    const A = this.at(v), G = v.tie, { sling } = this.kit, far = sling.length - sling.hookFoot; if (G.hook) return G.hook;
    if (this.fast(G) && E) { const dir = (G.id === 'rappel_hook' ? E.clone().sub(A.bow).normalize() : UP.clone()).multiplyScalar(0.32).add(A.ahead).addScaledVector(A.side, G.k * PULL).normalize(); return (G.hook = { p: A.bow.clone().addScaledVector(dir, far), up: dir }); }
    if (G.id === 'rappel_hook') return (G.hook = { p: A.fist.clone().addScaledVector(A.thumb, 0.055), up: A.thumb }); const up = UP.clone().addScaledVector(A.ahead, 0.1).normalize(); return (G.hook = { p: A.bow.clone().addScaledVector(up, -far * 0.6).addScaledVector(A.ahead, 0.02), up });
  }
  rope(R, c, x, z, k, E, L, on, lvl, wide, share, v) {
    const { S } = this, map = this.world.map, t = performance.now() / 1000, bottom = onRope(c, x, z, L), low = groundAt(map, bottom[0], bottom[2], bottom[1] + 3) + 0.03, lies = bottom[1] < low, reach = lies ? L * clamp((E.y - low) / (E.y - bottom[1]), 0, 1) : L, line = (from, a, b, loose) => { const n = Math.max(1, Math.ceil((b - a) / 1.5)), o = [], p0 = V(...onRope(c, x, z, a)); for (let j = 0; j <= n; j++) { const f = j / n, w = loose * f * f; o.push(V(...onRope(c, x, z, a + (b - a) * f)).sub(p0).add(from).add(V(Math.sin(t * 2.1 + f * 5 + k) * w, 0, Math.cos(t * 1.7 + f * 4 + k * 2) * w))); } if (lies) o[n].y = low; return o; };
    let end, first; const G = v?.tie, start = -this.kit.rope.start, from = (p) => E.clone().addScaledVector(d1.copy(p).sub(E).normalize(), start);
    if (v && this.fast(G)) {
      const A = this.at(v), H = this.hook(v, E), M = this.clips[G.id].marks, guided = G.k < 0.15 && (G.id !== 'rappel_hook' || G.t > M.feet_off - 0.25), locked = G.id === 'rappel_hang' || G.id === 'rappel_aim' || (G.id === 'rappel_stop' && G.t >= M.locked); first = guided ? A.L : H.p; S.lay([from(first), first], 'rope', lvl, wide); if (guided) S.lay([A.L, H.p], 'short', lvl);
      let foot; if (locked) {   // (twice round itself over the hook, then down)
        const d = E.clone().sub(H.p).normalize(), e1 = d.clone().cross(V(0, 0, 1)).normalize(), e2 = d.clone().cross(e1), turns = [H.p.clone().addScaledVector(d, 0.03)]; for (let i = 0; i <= 32; i++) turns.push(H.p.clone().addScaledVector(d, 0.05 + 0.09 * i / 32).addScaledVector(e1, 0.041 * Math.cos(i * Math.PI / 8)).addScaledVector(e2, 0.041 * Math.sin(i * Math.PI / 8)));
        foot = H.p.clone().add(V(0, -0.25, 0)); turns.push(H.p.clone().addScaledVector(e1, 0.05), foot); S.lay(turns, 'short', lvl);
      } else {
        const T = A.thumb; foot = A.R.clone().add(V(0, -0.5, 0)).addScaledVector(A.ahead, -0.02); S.lay(bezier(H.p, H.p.clone().addScaledVector(A.side, -0.084).add(V(0, -0.12, 0)), A.R.clone().addScaledVector(T, 0.15).addScaledVector(A.side, -0.1), A.R), 'short', lvl); S.lay(bezier(A.R, A.R.clone().addScaledVector(T, -0.14), foot.clone().add(V(0, 0.22, 0)), foot), 'short', lvl);
      }
      const a = E.y - foot.y; if (reach > a + 0.05 && foot.y > low + 0.05) { const pts = line(foot, a, reach, 0.06); S.lay(pts, 'rope', lvl, wide); end = pts[pts.length - 1]; } else end = foot;
    } else { const pts = line(E, 0, reach, on ? 0.05 : 0.3); first = pts[Math.min(1, pts.length - 1)]; if (reach > start * 1.5) { pts[0] = from(first); S.lay(pts, 'rope', lvl, wide); } end = pts[pts.length - 1]; }
    const far = share < 0.03, pull = d1.copy(E).sub(first).normalize(); if (!far) S.put('top', S.level('top', share), new THREE.Matrix4().compose(E, q1.setFromUnitVectors(UP, pull), s1.set(1, 1, 1)));
    // still in its roll as it falls out of the door; on the ground what is left of it lies in one
    const rolled = on && L < FULL ? 1 - L / FULL : 0, rest = lies ? clamp((L - reach) / FULL, 0, 1) : 0, r = rolled > 0.04 && !lies ? Math.sqrt(rolled) : rest > 0.04 ? 0.35 + 0.65 * Math.sqrt(rest) : 0;
    if (r && !far) { const o = lies ? 1 : 0; S.put('coil', S.level('coil', share), new THREE.Matrix4().compose(V(end.x, lies ? low + 0.045 * r : end.y, end.z), q1.setFromAxisAngle(o ? UP : X, o ? k : t * 9), s1.set(r, lies ? r * 0.6 : r, r))); }
    else if (!far) S.put('end', S.level('end', share), new THREE.Matrix4().compose(V(end.x, lies ? low + 0.03 : end.y, end.z), q1.setFromAxisAngle(X, lies ? Math.PI / 2 * 0.98 : 0), s1.set(1, 1, 1)));
  }
  gear(v, share) {
    const G = v.tie, { S } = this, { sling } = this.kit, l = S.level('hook', share); if (l < 0 || G.done) return; const A = this.at(v), c = G.on?.ride?.c, r = G.on && ROPES[G.on.k], H = this.hook(v, c && r ? V(...onRope(c, r[0], r[2], 0)) : null), X_ = V().crossVectors(H.up, A.ahead); if (X_.lengthSq() < 1e-4) X_.copy(A.side); X_.normalize();
    S.put('clip', l, A.tab); S.put('hook', l, place(H.p, X_, H.up, V().crossVectors(X_, H.up))); const foot = H.p.clone().addScaledVector(H.up, sling.hookFoot), d = A.bow.clone().sub(foot), D = Math.max(0.03, d.length()), Y = d.multiplyScalar(-1 / D), Z = A.ahead.clone().addScaledVector(Y, -A.ahead.dot(Y)).normalize(); S.put('sling', l, place(foot, V().crossVectors(Y, Z), Y, Z, D / sling.length));
  }
}
const X = V(1, 0, 0);
