// The grappling hook in the picture: the launcher on every soldier's thigh, the hook on its way and where it holds, the thin rope from
// there over the edge, through his hands and down, and the clamp that holds him (the rappelling rope's: its clip, sling and link).
import * as THREE from 'three';
import { ENTERS, HANGS, LONG, PATHS, SHOOTS, STARTS, T, WALL, houseOf, inClip, openings } from '/shared/grapple.js';
import { groundAt } from '/shared/sim.js';
import { M } from '/shared/houses.js';
import { clamp } from '/fieldkit/core/math.js';
import { lit } from './light.js';
import { json, models } from './load.js';
import { Strands } from './ropes.js';

const DIR = '/assets/equipment/grapple_generic/', V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), AHEAD = 0.31, ease = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); }, GRIP = V(0, 0.0013, 0.036);
const q1 = new THREE.Quaternion(), s1 = V(1, 1, 1);
let one = null;
export const loadHook = (renderer) => (one ??= (async () => {
  const L = models(renderer), kit = await json(DIR + 'manifest.json'), X = kit.files.textures, [glb, map, normalMap, orm] = await Promise.all([L.loadAsync(DIR + kit.files.model), ...[X.colour, X.normal, X.orm].map((f) => L.ktx2Loader.loadAsync(DIR + f))]);
  for (const t of [map, normalMap, orm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; } map.colorSpace = THREE.SRGBColorSpace;
  const material = lit(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1, vertexColors: true }), { rim: true }); glb.scene.updateMatrixWorld(true);
  // (the hook's claws are a shape key: one shape folded, one sprung open, so that both can be drawn many at a time)
  const shape = (node, open) => { const o = glb.scene.getObjectByName(node), g = o.geometry.clone(), M = g.morphAttributes.position?.[0]; if (open && M) { const p = g.attributes.position.clone(), a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = p.getComponent(i, k) + M.getComponent(i, k) - (g.morphTargetsRelative ? 0 : p.getComponent(i, k)); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals(); } g.morphAttributes = {}; g.applyMatrix4(o.matrixWorld); return g; };
  const on = (part, open) => { const l = kit.parts[part].map((q) => shape(q.node, open)); return Object.assign([l[0], l[1], l[2], l[2]], { small: true }); };
  const parts = Object.fromEntries(['rope', 'short', 'hook'].map((n) => [n, kit.parts[n].map((l) => ({ g: shape(l.node, n === 'hook'), m: new THREE.Matrix4(), from: l.screenHeightMin ?? 0 }))]));
  return { kit, parts, material, launcher: on('launcher'), folded: on('hook') };
})());
// the launcher with its hook in it, for one soldier
export function launcherOf({ kit, material, launcher, folded }) { const o = new THREE.Group(), a = new THREE.Mesh(launcher[0], material), b = new THREE.Mesh(folded[0], material); b.position.fromArray(kit.hookLoaded); o.add(a, b); return Object.assign(o, { hook: b }); }

export class HookView {
  constructor(world, loaded, clamps, sound = null) { this.world = world; this.sound = sound; this.kit = loaded.kit; this.S = new Strands(world.scene, loaded); this.belt = clamps; clamps.also = (S) => this.clamps(S); this.held = []; }
  update(people, eye, second, fov) {
    const { S } = this, map = this.world.map; S.begin(); this.held.length = 0;
    for (const [s, v] of people) { if (s.grap && v?.H && this.sound) this.hear(s, v.H); if (s.grap === ENTERS && v?.H && !v.H.broke) this.glass(map, s, v); if (!s.grap || !v?.group.visible || v.limp || !v.H) continue; const near = Math.min(eye.distanceTo(v.group.position), second ? second.distanceTo(v.group.position) : 1e9); if (near < 140) this.one(map, s, v, 1.85 * fov / Math.max(0.5, 1.2 * near), Math.max(1, near * 0.07)); }
    S.end();
  }
  // what is heard of him: each once, as the picture comes to it
  hear(s, H) {
    const at = s.grap > SHOOTS || s.grapT >= T.caught ? 2 : s.grapT >= T.fires ? 1 : 0; if (H.heard === undefined) H.heard = s.grap > SHOOTS ? 2 : at; else if (at > H.heard) { H.heard = at; if (at === 1) this.sound.grapple('shot', s.x, s.y + 1.4, s.z); else this.sound.grapple('caught', s.ex, s.ey, s.ez); }
    const n = Math.floor(H.climb / 0.4) + 2 * Math.floor((H.step || 0) / 0.35); if (H.foot !== undefined && n !== H.foot && s.grap === HANGS) this.sound.grapple('foot', s.x, s.y + 0.6, s.z); H.foot = n;
  }
  // his boots go through the pane: for show, in each browser, as every pane
  glass(map, s, v) {
    const h = houseOf(map, s), o = h && openings(h).find((q) => q.n === s.grapI); if (!o || o.roof || inClip(s, false) < PATHS.window.breaks) return; v.H.broke = true;
    for (const side of [-0.3, 0.3]) for (const up of [0.3, 0.9]) { const x = o.x - o.oz * side, z = o.z + o.ox * side, y = o.y + up; this.world.houses?.pierce(x + o.ox * 0.6, y, z + o.oz * 0.6, x - o.ox * 0.6, y, z - o.oz * 0.6); }
  }
  one(map, s, v, share, wide) {
    const h = houseOf(map, s), o = h && openings(h).find((q) => q.n === s.grapB); if (!o || (s.grap === SHOOTS && s.grapT < T.fires)) return; const { S } = this, lvl = Math.max(0, S.level('rope', share)), hl = S.level('hook', share), B = v.bones, n = V(o.ox, 0, o.oz), left = V(-o.oz, 0, o.ox);
    const edge = V(s.ex, s.ey, s.ez), caught = o.roof ? edge.clone().addScaledVector(n, -1.5).add(V(0, 1.5 * o.tilt + 0.02, 0)) : edge.clone().addScaledVector(n, -0.341).add(V(0, 0.018, 0)), lies = o.roof ? V(0, o.tilt * 0.8, 0).addScaledVector(n, -1).normalize() : V(0, -0.05, 0).addScaledVector(n, -1).normalize();
    v.group.updateMatrixWorld(true); const out = v.launcher.localToWorld(V(...this.kit.ropeOut)), hook = (p, d) => hl >= 0 && S.put('hook', hl, new THREE.Matrix4().compose(p, q1.setFromUnitVectors(V(0, 0, 1), d.normalize()), s1.set(1, 1, 1))), sag = (a, b, d, k = 14) => new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(V(0, -2 * d, 0)), b).getPoints(k);
    if (s.grap === SHOOTS && s.grapT < T.caught) { const f = (s.grapT - T.fires) / (T.caught - T.fires), way = new THREE.QuadraticBezierCurve3(out, edge.clone().add(V(0, o.roof ? 1.7 : 0.4, 0)), caught), p = way.getPoint(f); hook(p.clone(), way.getTangent(f)); S.lay(sag(p, out, 0.12), 'rope', lvl, wide); return; }
    hook(caught, lies); S.lay([caught, edge.clone().add(V(0, 0.012, 0))], 'short', lvl, wide); const over = edge.clone().addScaledVector(n, 0.006).add(V(0, 0.006, 0)), fist = (q) => B[`socket_hand_${q}`].localToWorld(GRIP.clone());
    if (s.grap < STARTS || (s.grap === STARTS && s.grapT < 17)) { S.lay(sag(over, out, 0.12), 'rope', lvl, wide); return; }
    // the line his hands are on: before him, from under the edge
    const rootOut = WALL - AHEAD - o.out, at = v.group.position, away = (at.x - edge.x) * left.x + (at.z - edge.z) * left.z, slope = away / Math.max(0.5, edge.y - at.y), t = s.grap === ENTERS ? inClip(s, openings(h).find((q) => q.n === s.grapI)?.roof) : 0, w = s.grap === ENTERS ? 1 - ease((t - 0.45) / 0.35) : 1;
    const free = (y) => edge.clone().setY(y).addScaledVector(n, 0.03), line = (y) => free(y).lerp(edge.clone().setY(y).addScaledVector(n, rootOut).addScaledVector(left, slope * (edge.y - y)), w), on = ['l', 'r'].map(fist).filter((p) => w > 0.9 && p.distanceTo(line(p.y)) < 0.09), bow = this.bow(v), clampOn = s.grap === STARTS ? s.grapT > 30 : s.grap === ENTERS ? t < 0.6 : true;
    const ys = on.map((p) => p.y).filter((y) => y > bow.y + 0.12), top = line(Math.min(edge.y - 0.12, ys.length ? Math.max(...ys) : at.y + 1.3)), hand = line(ys.length ? Math.min(...ys) : Math.min(top.y, bow.y + 0.35)), sling = this.belt.kit.sling, link = clampOn ? bow.clone().add(hand.clone().sub(bow).setLength(sling.length - sling.hookFoot)) : line(at.y + 0.9);
    if (clampOn && share > 0.12) this.held.push([v, link, bow]); S.lay([over, top], 'rope', lvl, wide); if (hand.distanceTo(top) > 0.02) S.lay([top, hand], 'short', lvl, wide); S.lay([hand, link], 'short', lvl, wide);
    const ground = groundAt(map, link.x, link.z, link.y) + 0.012, end = Math.max(ground, edge.y - LONG + 1.5), low = V(link.x, end, link.z); if (link.y - end > 0.1) S.lay(end > ground ? [link, low] : new THREE.QuadraticBezierCurve3(link, V(link.x, Math.min(ground + 0.25, (link.y + ground) / 2), link.z), low.clone().addScaledVector(n, 0.12).addScaledVector(left, -0.1)).getPoints(8), 'rope', lvl, wide);
  }
  tab(v) { const w = this.belt.belt(v); return new THREE.Matrix4().compose(w.p, w.q, s1.set(1, 1, 1)).premultiply(v.bones.pelvis.matrixWorld); }
  bow(v) { return V(...this.belt.kit.sling.clipBow).applyMatrix4(this.tab(v)); }
  // drawn with the rappelling ropes' own (ropes.js)
  clamps(S) {
    const { sling } = this.belt.kit; for (const [v, p, bow] of this.held) {
      const tab = this.tab(v), side = V(), up = V(), ahead = V(); tab.extractBasis(side, up, ahead); ahead.normalize(); const y = p.clone().sub(bow).normalize(), x = V().crossVectors(y, ahead).normalize(), M = (o, X, Y, Z, k = 1) => new THREE.Matrix4().makeBasis(X, Y, Z).scale(s1.set(1, k, 1)).setPosition(o);
      S.put('clip', 0, tab); S.put('hook', 0, M(p, x, y, V().crossVectors(x, y))); const foot = p.clone().addScaledVector(y, sling.hookFoot), Y = foot.clone().sub(bow), D = Math.max(0.03, Y.length()); Y.divideScalar(D); const Z = ahead.clone().addScaledVector(Y, -ahead.dot(Y)).normalize(); S.put('sling', 0, M(foot, V().crossVectors(Y, Z), Y, Z, D / sling.length));
    }
  }
}

// Where the hook would hold if he shot it now: a thin pale line along the edge or round the window, which comes and goes softly and never
// lies over what stands before it. One for each player on this screen, seen by that one alone
const LINE = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, uniforms: { shown: { value: 0 }, roof: { value: 0 }, size: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float shown, roof; uniform vec2 size; varying vec2 at;
void main() { vec2 p = (at - 0.5) * size, q = size * 0.5 - abs(p); float d = roof > 0.5 ? abs(p.y) : abs(min(q.x, q.y) - 0.03), f = fwidth(d) + 1e-4, a = 1.0 - smoothstep(0.009, 0.009 + f * 1.3, d);
  if (roof > 0.5) a *= smoothstep(0.5, 0.2, abs(at.x - 0.5)); else a *= smoothstep(0.32, 0.22, min(q.x, q.y) + max(0.0, max(q.x, q.y) - 0.1));
  gl_FragColor = vec4(1.0, 0.96, 0.86, a * shown * 0.6); if (gl_FragColor.a < 0.01) discard; }` });
export class HookMark {
  constructor(scene) { this.marks = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), LINE.clone()); m.renderOrder = 60; m.frustumCulled = false; m.visible = false; m.userData.shown = 0; scene.add(m); return m; }); this.time = 0; }
  // at: what hookFor gave for each of the two players here, or null
  update(first, second, eye, time) { const dt = Math.min(0.1, Math.max(0, time - this.time)); this.time = time; [first, second].forEach((at, k) => { const m = this.marks[k], u = m.userData; if (at) { if (u.at && (u.at.h !== at.h || u.at.o.n !== at.o.n && !(at.o.roof && u.at.o.roof))) u.shown = 0; u.at = at; } u.shown = Math.min(1, Math.max(0, u.shown + dt * (at ? 6 : -8))); }); this.show(0, eye); }
  // before each picture: only what this player is to see
  show(who, eye) {
    this.marks.forEach((m, k) => {
      const { at, shown } = m.userData; m.visible = k === who && shown > 0 && !!at; if (!m.visible) return; const { o } = at, { uniforms: U } = m.material, w = o.roof ? 1.3 : M.window.w + 0.1, tall = o.roof ? 0.12 : M.window.y1 - M.window.y0 + 0.1, [x, z] = o.roof ? [at.x, at.z] : [o.x + o.ox * 0.2, o.z + o.oz * 0.2], a = Math.max(-o.wide, at.side - 0.5), b = Math.min(o.wide, at.side + 0.5), lean = o.up ? Math.atan((o.up(b) - o.up(a)) / (b - a)) : 0;   // (over the ridge of a gable it lies level)
      const out = o.roof ? 0.14 : 0.05; m.position.set(x + o.ox * out, o.roof ? at.y - 0.2 : o.y + tall / 2 - 0.05, z + o.oz * out); m.rotation.set(0, Math.atan2(o.ox, o.oz), 0); if (lean) m.rotateZ(-lean); m.scale.set(w, tall, 1); U.size.value.set(w, tall); U.roof.value = o.roof ? 1 : 0; U.shown.value = shown;
    });
  }
}
