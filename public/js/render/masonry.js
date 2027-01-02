// What houses are made of: the workbench's blocks (building.village) and the one material they all wear, whole, broken or
// falling. Each face carries the number of its surface (outer, inner, wood, roof...) and its house's look (plaster, stone,
// boards); a small table turns the two into a layer of the textures and a colour. So everything of a house is one mesh.
// The look, the colours and the shader's sums are the workbench's own (workbench/src/houses.ts, docs/village-houses.md); its
// computed noise, which cost more than the textures, is one look-up in a small block of baked noise here.
import * as THREE from 'three';
import { CONCRETE, K, KINDS, KIT, WORKS, army, spot } from '/shared/houses.js';
import { lit } from './light.js';
import { json, models } from './load.js';

const DIR = '/assets/buildings/village/', LAYERS = ['stone', 'plaster', 'boards', 'core', 'slate', 'shingle'], [STONE, PLASTER, BOARDS, CORE, SLATE, SHINGLE] = [0, 1, 2, 3, 4, 5];
const LOOKS = [   // plaster, stone, boards, concrete, green sheet, as `m` of a house. Colour, layer
  { outer: [1.38, 1.30, 1.12, PLASTER], cover: [0.84, 0.92, 0.93, SLATE], under: [1.75, 1.74, 1.74, STONE], paint: [0.20, 0.042, 0.030] },
  { outer: [1.75, 1.76, 1.80, STONE], cover: [0.84, 0.92, 0.93, SLATE], paint: [0.045, 0.105, 0.078] },
  { outer: [1.45, 1.36, 1.24, BOARDS], cover: [1.15, 1.10, 1.02, SHINGLE], paint: [0.13, 0.145, 0.15] },
  { outer: [0.80, 0.84, 0.88, PLASTER], cover: [0.62, 0.65, 0.68, PLASTER], paint: [0.20, 0.21, 0.20] },
  { outer: [1.05, 1.35, 0.78, BOARDS], cover: [0.62, 0.80, 0.48, PLASTER], paint: [0.10, 0.12, 0.07] },
];
// the surfaces by number, as the models carry them
export const S = { outer: 0, inner: 1, wood: 2, paint: 3, core: 4, stone: 5, glass: 6, iron: 7, sill: 8, planks: 9, floor: 10, roof: 11 };
const rows = (l) => [l.outer, [1.25, 1.24, 1.18, PLASTER], [0.58, 0.47, 0.38, BOARDS], [1.4, 1.3, 1.2, BOARDS], [1.2, 1.17, 1.12, CORE], [1.75, 1.76, 1.78, STONE], [0, 0, 0, 0], [0.026, 0.021, 0.019, -1], [0.62, 0.64, 0.67, PLASTER], [1.12, 1.0, 0.86, BOARDS], [1.0, 0.92, 0.82, BOARDS], l.cover];
const INSIDE = 0.8;   // how much of the open sky's light reaches a room (a stand-in: rooms are not lit by their own windows)

const HEAD = `
  precision highp sampler2DArray; precision highp sampler3D;
  uniform sampler2DArray tAlbedo, tNormal, tArh; uniform sampler3D tNoise; uniform vec4 uTable[${LOOKS.length * 12}], uUnder[${LOOKS.length}]; uniform vec3 uPaint[${LOOKS.length}]; uniform float uNeed[${LOOKS.length}];
  varying vec2 vTile; varying float vSurface, vLook; varying vec4 vPaint; varying vec3 vWorld;
  const mat3 ASKEW = mat3(.0905, .0681, .0527, -.0862, .0787, .0463, -.0080, -.0700, .1039);   // (an eighth, turned: so it never repeats along a wall)
  float hSum(vec3 p) { return texture(tNoise, ASKEW * p).r; }
  vec3 houseNormal; float houseRough, houseAo;`;
const COLOUR = `
  int id = int(vSurface + .5), look = int(vLook + .5); vec4 row = uTable[look * 12 + id]; float layer = max(row.a, 0.);
  #ifdef HOUSE_FAR
  vec3 alb = texture(tAlbedo, vec3(vTile, layer)).rgb, nor = vec3(.5, .5, 1.), arh = vec3(.86, .86, .5);      // one read; the other two maps only matter up close
  #else
  vec3 alb = texture(tAlbedo, vec3(vTile, layer)).rgb, nor = texture(tNormal, vec3(vTile, layer)).xyz, arh = texture(tArh, vec3(vTile, layer)).rgb;
  #endif
  alb *= row.rgb; if (row.a < 0.) { alb = row.rgb; nor = vec3(.5, .5, 1.); arh = vec3(1., .85, .5); }
  float room = vPaint.g, wear = vPaint.b, streak = 1. - vPaint.a, n = hSum(vWorld * 1.6), big = hSum(vWorld * .55);
  // Fine grain up close, where 3 mm per pixel is too coarse for wood; it fades out before it can shimmer.
  #ifndef HOUSE_FAR
  if ((layer == 2. || layer == 5.) && row.a >= 0.) { vec2 g = vTile * 3.; float seen = 1. - smoothstep(.15, .55, max(length(vec2(dFdx(g.x), dFdy(g.x))) * 420., length(vec2(dFdx(g.y), dFdy(g.y))) * 14.));
    if (seen > 0.) { float l = hSum(vec3(g.x * 420., g.y * 9., 3.)) * .6 + hSum(vec3(g.x * 170., g.y * 5., 9.)) * .4; alb *= mix(1., .62 + .76 * l, seen * .75) * (1. - .45 * seen * smoothstep(.70, .80, l)); } }
  #endif
  // Paint flakes off along the grain, from some boards more than from others (wear).
  if (id == 3) alb = mix(uPaint[look] * (.8 + .4 * n), alb, smoothstep(.835, .885, arh.b * .45 + hSum(vWorld * vec3(13., 1.3, 13.)) * .80 + n * .20 + (wear - .35) * .26 + .16 * (1. - smoothstep(.0, .55, vWorld.y))));
  #ifdef HOUSE_FAR
  if (id == 3) alb *= .88;                                               // the straps and joints the far shutters lack
  #endif
  // The outer coat has come off where the wear allows it: plaster over stone outside, plaster over rubble inside.
  vec4 under = id == 0 ? uUnder[look] : vec4(1.2, 1.2, 1.2, 3.); float need = id == 0 ? uNeed[look] : id == 1 ? 1.05 : 9.;
  if (need < 5.) { float k = wear * .75 + n + (big - .5) * .5 + (hSum(vWorld * 13.) - .5) * .22, f = smoothstep(need, need + .015, k); vec3 at = vec3(vTile, under.a);
    alb *= 1. + .22 * smoothstep(need - .03, need - .005, k);          // the broken edge is clean and catches the light
    alb = mix(alb, texture(tAlbedo, at).rgb * under.rgb * mix(.45, 1., smoothstep(need, need + .07, k)), f);
    #ifndef HOUSE_FAR
    nor = mix(nor, texture(tNormal, at).xyz, f); arh = mix(arh, texture(tArh, at).rgb, f);
    #endif
  }
  // Weather, in world space, so nothing repeats with the 3 m tile. Height is measured from the foot of the house.
  // Floor boards: dark in the corners, worn pale where people walk, with dust.
  if (id == 10) { alb *= 1. + .55 * smoothstep(.88, 1., wear);          // the front edges of the steps, polished by boots
    float tread = smoothstep(.40, .62, big * .8 + n * .3 + (wear - .5) * .35); alb *= mix(vec3(.62, .58, .54), vec3(1.12, 1.10, 1.06), tread); arh.g = mix(arh.g, .62, tread * .5); alb = mix(alb, vec3(.20, .175, .14), .30 * smoothstep(.54, .72, hSum(vWorld * 2.6 + 11.) + (1. - arh.r) * .30 + (hSum(vWorld * 21.) - .5) * .25 - tread * .10)); }
  else if (row.a >= 0.) { float outside = 1. - room; bool plank = layer == 2. || layer == 5.; vec3 fine = vWorld * (plank ? vec3(9., .8, 9.) : vec3(5.));
    float speck = hSum(fine), h = max(vWorld.y, .16) - (n - .5) * 1.1 - (big - .5) * .8 - (plank ? (speck - .5) * .8 : 0.);
    alb *= mix(vec3(1.), mix(vec3(.80, .79, .77), vec3(1.10, 1.08, 1.05), smoothstep(.32, .68, big)), .4 + .6 * outside);
    float run = smoothstep(0., .22, hSum(vWorld * vec3(12., .30, 12.)) - .86 + .50 * streak) * outside; alb *= mix(vec3(1.), vec3(.62, .59, .52), run);      // rain runs, below sills and eaves
    alb *= mix(vec3(1.), vec3(.56, .53, .46), (1. - smoothstep(.0, .75, h)) * (.3 + .7 * outside));
    alb = mix(alb, vec3(.075, .088, .036), (plank ? .22 : .5) * outside * (1. - smoothstep(.10, .60, h)) * smoothstep(.30, .42, speck - arh.r * .22));
    alb = mix(alb, vec3(.105, .092, .068), .6 * outside * (1. - smoothstep(-.20, .25, h))); }
  // The roof. wear: 0 to .45 is a slab's own number, .5 a slab cut by the block's edge, 1 the ridge.
  if (id == 11) { float own = wear > .47 ? .5 : wear / .45; bool top = wear > .9;
    alb *= (.74 + .46 * own) * (own > .95 ? 1.45 : own < .05 ? .62 : 1.); if (top) alb *= layer == 5. ? vec3(.40, .40, .42) : vec3(.60, .60, .62);
    alb *= mix(vec3(.60, .62, .60), vec3(1.10), smoothstep(.34, .62, big * .8 + n * .2));                     // broad damp and dry areas
    float moss = smoothstep(.60, .70, big * .50 + hSum(vWorld * 2.3 + 5.) * .46 + (1. - arh.r) * .22 + (hSum(vWorld * 19.) - .5) * .42 + (own < .16 ? .05 : 0.) - (arh.b - .5) * .10);
    #ifdef HOUSE_FAR
    float lap = fract(vTile.y * 16.); alb *= .86 * (1. - .45 * (1. - smoothstep(.10, .22, lap))); moss *= .7;                 // the edge of each course, which the near blocks have as shape
    #endif
    alb = mix(alb, mix(vec3(.040, .046, .021), vec3(.084, .088, .034), hSum(vWorld * 31.)), .88 * moss); arh.g = mix(arh.g, .95, moss); }
  if (id == 8 && wear > .9) alb = mix(alb * vec3(.40, .39, .36), vec3(.115, .118, .088), .6 * smoothstep(.52, .62, hSum(vWorld * 9.)));     // the chimney's hood: soot and lichen
  if (id == 5 && wear > .05) { float clump = hSum(vWorld * 38.), soil = smoothstep(.62, .74, wear + (hSum(vWorld * 7.) - .5) * 1.5 + (clump - .5) * 1.1 + (.5 - arh.b) * .4); alb = mix(alb, mix(vec3(.060, .050, .034), vec3(.056, .061, .029), smoothstep(.45, .6, n)) * (.45 + 1.1 * clump), .85 * soil); }   // soil and moss on the ledge of the foot
  houseAo = arh.r * vPaint.r; houseRough = arh.g; houseNormal = nor * 2. - 1.;
  if (id == 6) { alb = vec3(.012, .015, .016); houseRough = .12; houseNormal = vec3(0., 0., 1.); }
  diffuseColor.rgb = alb * mix(1., vPaint.r, .5);`;
const NORMAL = `
  { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec2 du = dFdx(vTile), dv = dFdy(vTile);
    vec3 p1 = cross(dy, normal), p2 = cross(normal, dx), T = p1 * du.x + p2 * dv.x, B = -(p1 * du.y + p2 * dv.y);  // image up is -v
    float s = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12)) * faceDirection; normal = normalize(T * s * houseNormal.x + B * s * houseNormal.y + normal * max(houseNormal.z, .2)); }`;

// three sizes of noise in one, 64 points a side, repeating every 8 steps of the largest
function noise() {
  const N = 64, v = new Float32Array(N ** 3); let s = 4177; const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return ((s ^ (s >>> 15)) >>> 0) / 4294967296; };
  for (const [cells, k] of [[8, 0.54], [16, 0.29], [32, 0.17]]) {
    const g = Float32Array.from({ length: cells ** 3 }, rand), at = Array.from({ length: N }, (_, i) => { const x = (i + 0.5) * cells / N, a = Math.floor(x), f = x - a; return [a, (a + 1) % cells, f * f * (3 - 2 * f)]; });
    for (let z = 0, o = 0; z < N; z++) { const [c0, c1, w] = at[z]; for (let y = 0; y < N; y++) { const [b0, b1, u] = at[y], p = (c0 * cells + b0) * cells, q = (c0 * cells + b1) * cells, r = (c1 * cells + b0) * cells, t = (c1 * cells + b1) * cells; for (let x = 0; x < N; x++, o++) { const [a, b, f] = at[x], m = (i) => g[i + a] + (g[i + b] - g[i + a]) * f, l = m(p) + (m(q) - m(p)) * u, h = m(r) + (m(t) - m(r)) * u; v[o] += (l + (h - l) * w) * k; } } }
  }
  const t = new THREE.Data3DTexture(Uint8Array.from(v, (x) => Math.round(x * 255)), N, N, N); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
// single textures of the same size and kind, one behind the other
function stack(list, srgb) {
  const mips = list[0].mipmaps.map((m, i) => { const part = list.map((t) => t.mipmaps[i].data), data = new Uint8Array(part.reduce((n, p) => n + p.byteLength, 0)); let o = 0; for (const p of part) { data.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), o); o += p.byteLength; } return { data, width: m.width, height: m.height }; });
  const [{ image, format, type }] = list, a = new THREE.CompressedArrayTexture(mips, image.width, image.height, list.length, format, type); a.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; a.wrapS = a.wrapT = THREE.RepeatWrapping; a.anisotropy = 4; a.minFilter = THREE.LinearMipmapLinearFilter; a.magFilter = THREE.LinearFilter; a.needsUpdate = true; for (const t of list) t.dispose(); return a;
}
// far: one texture instead of three, for houses that are some way off
function material(maps, far, paving = false) {
  const u = { tAlbedo: { value: maps.albedo }, tNormal: { value: maps.normal }, tArh: { value: maps.arh }, tNoise: { value: maps.noise }, uTable: { value: LOOKS.flatMap((l) => rows(l).map((r) => new THREE.Vector4(...r))) }, uUnder: { value: LOOKS.map((l) => new THREE.Vector4(...(l.under ?? l.outer))) }, uPaint: { value: LOOKS.map((l) => new THREE.Vector3(...l.paint)) }, uNeed: { value: LOOKS.map((l) => (l.under ? 0.75 : 9)) } };
  const m = new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, shadowSide: THREE.FrontSide, polygonOffset: paving, polygonOffsetUnits: -2 }); if (far) m.defines = { ...m.defines, HOUSE_FAR: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    // vWorld: a place that stays with the surface, its height from the foot of the house: weather lies by it. mark: surface, look
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 color, mark; varying vec2 vTile; varying float vSurface, vLook; varying vec4 vPaint; varying vec3 vWorld;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vTile = uv; vSurface = mark.x; vPaint = color;
      #if defined(USE_BATCHING)
        vLook = getBatchingColor(getIndirectIndex(gl_DrawID)).r; vWorld = position + vec3(0., 1.7, 0.);
      #elif defined(USE_INSTANCING)
        vLook = instanceColor.r; vWorld = (instanceMatrix * vec4(position, 1.)).xyz; vWorld.y = position.y + .7;
        if (instanceColor.g > .5) { vSurface = instanceColor.g; vWorld = position * .5 + vec3(instanceColor.b * 40., 1.4, 0.); vTile = uv * .7 + instanceColor.b * 3.; }   // (crumbs of all kinds share a shape: what they are of comes with each)
      #else
        vLook = mark.y; vWorld = (modelMatrix * vec4(position, 1.)).xyz; vWorld.y = position.y;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <map_fragment>', COLOUR).replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= houseRough;').replace('#include <normal_fragment_maps>', far ? '' : NORMAL)
      .replace('#include <lights_physical_fragment>', 'if (lying > .01) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .84, .9), lying * (1. - room) * smoothstep(.55, .8, dot(normal, viewMatrix[1].xyz)));\n#include <lights_physical_fragment>')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      { float dim = houseAo * mix(1., ${INSIDE}, room); reflectedLight.indirectDiffuse *= dim; reflectedLight.indirectSpecular *= dim; reflectedLight.directSpecular *= .5; vec2 off = abs(cameraPosition.xz + vRay.xz - shadowed.xy); reflectedLight.directDiffuse *= 1. - room * smoothstep(shadowed.z - 6., shadowed.z, max(off.x, off.y));   // (no sun in rooms where no real shadows are drawn)
        if (id == 6 && lampOn > .01) { vec3 w = inverseTransformDirection(normal, viewMatrix); float k = roomAt(cameraPosition + vRay - w * 1.1 - vec3(0., .6, 0.)); totalEmissiveRadiance += WARM * k * lampOn * .95 * (.7 + .5 * hSum(vWorld * 1.7)); }   // (a lit window seen from far)
        if (id == 6) { vec3 up = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix); reflectedLight.indirectSpecular += mix(airCol, topCol, clamp(up.y * 1.6, 0., 1.)) * (up.y < 0. ? .35 : 1.) * (.09 + .91 * pow(1. - saturate(dot(normal, geometryViewDir)), 5.)) * lightHere.y; } }`);
  };
  return lit(m, { fine: true, ao: 'houseAo', tag: `masonry ${far}` });
}

let one = null, kit = null;
// everything read and ready; `kit` stays here for all who build with it
export const loadHouses = (renderer, plain = false) => (one ??= read(renderer, plain));
export const theKit = () => kit;
async function read(renderer, plain) {
  const L = models(renderer), pics = (map) => Promise.all(LAYERS.map((l) => L.ktx2Loader.loadAsync(`${DIR}textures/${l}_${map}.ktx2`))), [table, burst, glb, albedo, normal, arh] = await Promise.all([json(`${DIR}table.json`), json(`${DIR}window_break.json`), L.loadAsync(`${DIR}village_blocks.glb`), pics('albedo'), ...(plain ? [null, null] : [pics('normal'), pics('arh')])]);
  const nodes = {}; glb.scene.updateMatrixWorld(true); for (const o of glb.scene.children) nodes[o.name] = shape(o);
  const maps = { albedo: stack(albedo, true), normal: plain ? null : stack(normal, false), arh: plain ? null : stack(arh, false), noise: noise() }, far = material(maps, true);
  // From the air the depth buffer can no longer resolve the small gap between a slab and the land.
  const pad = material(maps, true, true), paving = { far: pad, near: plain ? pad : material(maps, false, true) };
  return (kit = { table, nodes, burst, shape: alone, noise: maps.noise, paving, far, near: plain ? far : material(maps, false) });   // (plain, for phones: the cheap one everywhere)
}
// one node as plain numbers: p places, n normals, t texture, c data, s surface, i which corners; what is fitted into a wall (frames,
// shutters, panes) comes last, from `fit` on, as it can stay when the wall round it is hit.
// glass: the corners of its panes, kept apart (houses.js puts them in far off; near by they are panes.js)
const FITTED = new Set([S.wood, S.paint, S.glass, S.iron, S.sill]);
function shape(o) {
  const p = [], n = [], t = [], c = [], s = [], wall = [], fitted = [], panes = [], v = new THREE.Vector3(), N = new THREE.Matrix3();
  o.traverse((q) => { if (!q.isMesh) return; const { position, normal, uv, color, _surface } = q.geometry.attributes, from = s.length, at = q.geometry.index, glass = q.material.name === 'glass'; N.getNormalMatrix(q.matrixWorld);
    for (let k = 0; k < position.count; k++) { v.fromBufferAttribute(position, k).applyMatrix4(q.matrixWorld); p.push(v.x, v.y, v.z); v.fromBufferAttribute(normal, k).applyMatrix3(N).normalize(); n.push(v.x, v.y, v.z); t.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0); for (const f of ['getX', 'getY', 'getZ', 'getW']) c.push(color ? Math.round(color[f](k) * 255) : 255); s.push(glass ? S.glass : Math.round(_surface.getX(k))); }
    for (let k = 0; k < at.count; k += 3) (glass ? panes : FITTED.has(s[from + at.getX(k)] & 15) ? fitted : wall).push(from + at.getX(k), from + at.getX(k + 1), from + at.getX(k + 2)); });
  return { p, n, t, c, s, i: [...wall, ...fitted], fit: wall.length, glass: panes };
}

// one node as a shape of its own. fitted: only what is fitted into the wall
function alone(name, fitted = false) { const N = kit.nodes[name], pile = new Pile(), base = pile.add(N, new THREE.Matrix4(), 0); pile.order(N.i.length ? N.i : N.glass, base, fitted ? N.fit : 0); return pile.geometry(); }

// ---- from the game's blocks to nodes ----
const Y = new THREE.Vector3(0, 1, 0), RISER = 0.17647058823529413, ONE = new THREE.Vector3();
// the nodes that draw block b of house h, each with its place in the house's frame (table.json; after the workbench's house-table.ts)
export function nodesOf(h, b, name = KINDS[b.k]) {
  if (army(h.m) || WORKS.has(b.k)) return [{ node: grey(name, b.f), at: new THREE.Matrix4().makeRotationAxis(Y, b.s * Math.PI / 2).setPosition(...spot(h, b)) }];
  const { table } = kit, east = b.i + (b.s < 2 ? 1 : 0), south = b.j + (b.s === 0 || b.s === 3 ? 1 : 0), ew = east === 0 || east === h.w, ns = south === 0 || south === h.d, side = ns ? (south ? 0 : 2) : east ? 1 : 3;
  const is = { end: ew && ns, along: ew !== ns, inside: !ew && !ns, deep: b.h > 1.5, left: b.s === 0 ? b.i === 0 : b.i === h.w - 1, right: b.s === 0 ? b.i === h.w - 1 : b.i === 0 }, own = new THREE.Matrix4().makeRotationAxis(Y, b.s * Math.PI / 2).setPosition(...spot(h, b));
  const list = table.blocks[name].filter((e) => (!e.when || is[e.when]) && (!e.looks || e.looks.includes(table.looks.names[h.m]))); if (stackOn(h, b)) list.push({ node: 'chimney', ...table.extras.chimney });
  return list.map((e) => {
    let { node } = e, tall = 1; if (e.scaleY === 'h') tall = b.h; if (e.scaleY === 'h/steps') { const { choices, switchAt } = table.steps, n = choices[switchAt.filter((q) => b.h / RISER > q).length]; node = node.replace('*', n); tall = b.h / (n * RISER); }
    const turn = e.turn === null ? (side - b.s) * 90 : e.turn; return { node, at: new THREE.Matrix4().makeRotationAxis(Y, turn * Math.PI / 180).setPosition(...e.at).scale(ONE.set(1, tall, 1)).premultiply(own) };
  });
}
const ROOF = KINDS.indexOf('roof'), stackOn = (h, b) => b.k === ROOF && h.m !== 2 && b.s === 0 && b.h === h.d - 1 && b.i === (Math.round(h.x + h.z) & 1 ? 0 : h.w - 1);   // (the chimney goes with the roof it stands on)

// (Of a fuel tank only its foot: the tank is in depots.js.) Blocks of concrete have no models of their own yet: they are drawn as their solid parts, and look the same near and far. (What stands about in a base is in base.js)
function grey(name, f) {
  const planks = WORKS.has(K[name]), slab = /^(floor|pave)/.test(name), key = `grey_${name}${slab && f ? '_up' : ''}`; if (kit.nodes[`${key}_whole`]) return key; const o = { p: [], n: [], t: [], c: [], s: [], i: [], glass: [] };
  if (!KIT[name].prop) for (const q of name === 'fuel' ? KIT[name].parts.map((p) => ({ ...p, t0: 0.18, t1: 0.18 })) : KIT[name].parts.filter((p) => !p.solid)) for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    if (y < 0 && !(slab && f) && !planks && Math.max(q.b0, q.b1 ?? q.b0) < 0.1) continue; if (slab && !y) continue;   // (never seen: what lies on the ground, and the edges between slabs)
    const at = (u, v) => { const X = x ? (x > 0 ? q.x1 : q.x0) : u ? q.x1 : q.x0, Z = z ? (z > 0 ? q.z1 : q.z0) : x ? (u ? q.z1 : q.z0) : v ? q.z1 : q.z0, far = !!q.axis && (q.axis === 'z' ? Z === q.z1 : X === q.x1); return [X, (y ? y > 0 : v) ? (far ? q.t1 : q.t0) : far ? q.b1 : q.b0, Z]; }, tilt = !q.axis || !y ? 0 : ((y > 0 ? q.t1 - q.t0 : q.b1 - q.b0) / (q.axis === 'z' ? q.z1 - q.z0 : q.x1 - q.x0)), len = Math.hypot(1, tilt), way = tilt ? (q.axis === 'z' ? [0, y / len, -tilt * y / len] : [-tilt * y / len, y / len, 0]) : [x, y, z], base = o.s.length, room = (y < 0 && (slab || /^(vault|hut)/.test(name))) || (z < 0 && /^(wall|door|window|gate)$/.test(name)) ? 255 : 0;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const a = at(u, v); o.p.push(...a); o.n.push(...way); o.t.push((x ? a[2] : a[0]) / 3 + 0.5, (y ? a[2] : a[1]) / 3); o.c.push(255, room, 40, 255); o.s.push(planks ? S.planks : name === 'helipad' ? S.sill : /^(vault|hut_roof)/.test(name) && y ? S.roof : S.outer); }
    const P = (k) => o.p.slice((base + k) * 3, (base + k) * 3 + 3), [a, b, c] = [P(0), P(1), P(2)], u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), out = (u[1] * v[2] - u[2] * v[1]) * x + (u[2] * v[0] - u[0] * v[2]) * y + (u[0] * v[1] - u[1] * v[0]) * z > 0;
    o.i.push(...(out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => base + k));
  }
  o.fit = o.i.length; kit.nodes[`${key}_whole`] = kit.nodes[`${key}_far`] = o; return key;
}

// Puts nodes one after another into one shape. Numbers that depend on where a thing stands (each slate's own, the run of a gable's pattern) are
// worked out here, once
export class Pile {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.k = []; this.i = []; }
  add({ p, n, t, c, s }, at, look, from = 0) {
    const e = at.elements, base = this.k.length / 4, seat = Math.sin(Math.floor(e[12] * 4 + 0.5) * 12.99 + Math.floor(e[13] * 4 + 0.5) * 78.23 + Math.floor(e[14] * 4 + 0.5) * 37.72 + from) * 437.585, tall = Math.hypot(e[4], e[5], e[6]);
    for (let k = 0, a = 0, b = 0, d = 0; k < s.length; k++, a += 3, b += 2, d += 4) {
      const x = p[a], y = p[a + 1], z = p[a + 2], u = n[a], v = n[a + 1] / tall, w = n[a + 2], l = 1 / Math.hypot(u, v, w); let f = s[k], T = t[b], V = t[b + 1], wear = c[d + 2];
      this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]); this.n.push((e[0] * u + e[4] / tall * v + e[8] * w) * l * 127, (e[1] * u + e[5] / tall * v + e[9] * w) * l * 127, (e[2] * u + e[6] / tall * v + e[10] * w) * l * 127);
      if (f > 31) { f -= 32; T += (w > 0 ? 1 : -1) * (e[12] * e[0] + e[13] * e[1] + e[14] * e[2]) / 3; V -= e[13] / 3; } else if (f > 15) f -= 16; if (f === S.roof && wear < 120) { const r = Math.sin(seat + wear * 3.81) * 437.585; wear = 0.45 * (r - Math.floor(r)) * 255; }
      this.t.push(T, V); this.c.push(c[d], c[d + 1], wear, c[d + 3]); this.k.push(f, look, 0, 0);
    } return base;
  }
  order(list, base, from = 0, to = list.length) { for (let k = from; k < to; k++) this.i.push(base + list[k]); }
  geometry(index = true) {
    const g = new THREE.BufferGeometry(), put = (name, a, size, norm) => g.setAttribute(name, new THREE.BufferAttribute(a, size, norm)); put('position', new Float32Array(this.p), 3); put('normal', new Int8Array(this.n), 3, true); put('uv', new Float32Array(this.t), 2); put('color', new Uint8Array(this.c), 4, true); put('mark', new Uint8Array(this.k), 4); if (index) g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1)); return g;
  }
}
// a rough lump, w x h x d: a box with its corners moved, laid on the texture at a place of its own. r: random numbers
export function lumpOf(w, h, d, r) {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 1).toNonIndexed(), P = g.attributes.position, off = new Map(), t = [], u0 = r(), v0 = r(), size = [w, h, d];
  for (let i = 0; i < P.count; i++) { const k = `${P.getX(i)},${P.getY(i)},${P.getZ(i)}`; if (!off.has(k)) off.set(k, [r() - 0.5, r() - 0.5, r() - 0.5]); const o = off.get(k), a = [P.getX(i), P.getY(i), P.getZ(i)]; for (let q = 0; q < 3; q++) a[q] = (a[q] * (Math.abs(a[(q + 1) % 3]) > 0.4 && Math.abs(a[(q + 2) % 3]) > 0.4 ? 0.8 : 1) + o[q] * 0.32) * size[q]; P.setXYZ(i, ...a); }
  g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i < P.count; i++) { const a = Math.abs(N.getX(i)), b = Math.abs(N.getY(i)), c = Math.abs(N.getZ(i)), [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)]; t.push(...(a >= b && a >= c ? [u0 + z / 3, v0 + y / 3] : b >= c ? [u0 + x / 3, v0 + z / 3] : [u0 + x / 3, v0 + y / 3])); }
  return { p: P.array, n: N.array, t };
}
// a shape without an index from numbers as breaks.js makes them; and an empty one, so that its shader is ready before it is needed (warm.js)
export function shapeFrom({ p, n, t, c, k }) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(t, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); g.setAttribute('mark', new THREE.BufferAttribute(k, 4)); return g; }
export const empty = () => shapeFrom({ p: new Float32Array(9), n: new Int8Array(9), t: new Float32Array(6), c: new Uint8Array(12), k: new Uint8Array(12) });
// one kind of block by itself, for a part that flies off whole: round `c`, in its own frame
export function loose(name, c) {
  const pile = new Pile(), list = kit.table.blocks[name] || [{ node: grey(name, 0), at: [0, 0, 0] }], some = list.filter((e) => !e.when && !e.looks); for (const e of some.length ? some : list.slice(0, 1)) { const N = kit.nodes[`${e.node.replace('*', 4)}_whole`], at = new THREE.Matrix4().makeRotationAxis(Y, (e.turn || 0) * Math.PI / 180).setPosition(e.at[0], e.at[1], e.at[2]), base = pile.add(N, at, 0); pile.order(N.i, base); } for (let k = 0; k < pile.p.length; k++) pile.p[k] -= c[k % 3];
  const g = pile.geometry().toNonIndexed(); for (const [name2, size, T, norm] of [['normal', 3, Int8Array, true], ['color', 4, Uint8Array, true], ['mark', 4, Uint8Array, false]]) if (!(g.attributes[name2].array instanceof T)) g.setAttribute(name2, new THREE.BufferAttribute(new T(g.attributes[name2].array), size, norm)); return g;
}

// what the crumbs of a block are of: [look, surface]
export function crumbOf(name, m) { if (army(m)) return [m, m === CONCRETE ? S.core : S.outer]; return [m || 0, /^(roof|eaves|ridge)/.test(name) ? S.roof : m === 2 && !/^(inner|base|doorstep|gatestep)/.test(name) || /^(band|floor|stairs|rail|deck|fence)/.test(name) ? S.wood : /^(base|doorstep|gatestep)/.test(name) ? S.stone : S.core]; }
// their one shape
export function crumb() { let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), L = lumpOf(1, 1, 1, r), n = L.p.length / 3, mark = new Uint8Array(n * 4); for (let k = 0; k < n; k++) mark[k * 4] = S.core; return shapeFrom({ p: L.p, n: Int8Array.from(L.n, (v) => v * 127), t: new Float32Array(L.t), c: Uint8Array.from({ length: n * 4 }, (_, k) => [235, 0, 77, 255][k % 4]), k: mark }); }
