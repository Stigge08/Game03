// Clothes and guns (public/js/render/outfits.js): every class has its own on either side, their files are here, and every
// character says how what a class carries hangs on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CLASSES } from '../shared/classes.js';
import { ARMOUR, KINDS } from '../shared/emplacement.js';
import { SENTRY } from '../shared/sentry.js';
import { ARMS, OUTFITS, outfitOf } from '../public/js/render/outfits.js';

const read = (dir) => JSON.parse(readFileSync(new URL(`../assets/${dir}/manifest.json`, import.meta.url), 'utf8')), here = (f) => existsSync(new URL(`../assets/${f}`, import.meta.url));
test('each class has a gun (the Engineer’s is the light gun’s model, until his is chosen) and clothes on both sides, and all the files are here', () => {
  assert.equal(ARMS.length, CLASSES.length); assert.equal(new Set(ARMS.slice(0, 4)).size, 4); for (const a of ARMS) assert.ok(here(`weapons/${a}/${read(`weapons/${a}`).files.model}`), a);
  for (const o of OUTFITS) { const { files } = read(`characters/${o}`); for (const f of [files.ragdoll, ...files.lods.map((l) => l.file)]) assert.ok(here(`characters/${o}/${f}`), `${o}/${f}`); }
  CLASSES.forEach((c, k) => { assert.notEqual(outfitOf(1, k), outfitOf(2, k), c.name); assert.equal(outfitOf(0, k), outfitOf(1, k), 'nobody’s look like side 1'); });
});
test('who wears a helmet has one that can come off', () => { CLASSES.forEach((c, k) => { if (c.helmet) for (const side of [1, 2]) assert.ok(read(`characters/${outfitOf(side, k)}`).removable.some((r) => r.node === 'helmet'), `${c.name}, side ${side}`); }); });
test('every outfit says how the gun, pistol and launcher of its class lie against it', () => {
  CLASSES.forEach((c, k) => { for (const side of [1, 2]) { const fit = read(`characters/${outfitOf(side, k)}`).stowFit, gun = `weapon.${ARMS[k]}`, what = `${c.name}, side ${side}`; assert.ok(fit[gun]?.position && fit['weapon.pistol_generic'], what); if (c.launcher) assert.ok(k === 0 || fit['weapon.launcher_generic'].over[gun], what); } });
});
test('the models of the sentry gun and the anti-tank gun turn, tilt and fire where the rules say', () => {
  const near = (a, b, w) => assert.ok(Math.abs(a - b) < 0.005, `${w}: ${a}, not ${b}`), T = KINDS[ARMOUR]; for (const [name, tall, long] of [['sentry_generic', SENTRY.eye, null], ['at_gun_generic', T.tall, T.long]]) {
    const m = read(`emplacements/${name}`), at = (k) => m.nodeFrames[k].origin_fwd_up_left_m; near(at('tilt')[1], tall, `${name} tilts`); near(at('muzzle')[1], tall, `${name} muzzle`); if (long) near(at('muzzle')[0], long, `${name} is long`); for (const f of [...m.files.lods, ...m.files.wreck]) assert.ok(here(`emplacements/${name}/${f.file}`), f.file);
  }
});
test('all outfits hang on the same bones, in the same order', () => {
  const bones = (o) => { const b = readFileSync(new URL(`../assets/characters/${o}/${read(`characters/${o}`).files.lods[1].file}`, import.meta.url)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)); return j.skins[0].joints.map((i) => j.nodes[i].name); }, first = bones(OUTFITS[0]); for (const o of OUTFITS) assert.deepEqual(bones(o), first, o);
});
