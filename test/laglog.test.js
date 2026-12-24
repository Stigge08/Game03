import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LagLog, Meter, tell, whole, why } from '../public/js/laglog.js';
import { Auto, Q, SETTINGS, choose, readChoice, stepsOf } from '../public/js/render/quality.js';
import { Strain } from '../server/strain.js';

// a match played frame by frame: `at` is the page's clock in ms
const rig = (o = {}) => { const r = { at: 0, looks: 0, took: 1, asked: [] }; r.log = new LagLog({ about: () => { r.looks++; return { gpu: 9, near: 3, fires: 0, smoke: 10, ...r.what }; }, clock: () => r.at, wall: () => 1e12 + r.at, work: () => { r.at += r.took; }, strain: async (a, b) => { r.asked.push([a, b]); return r.others || { cores: 8, busy: 0.3, load: 2, server: 0.1, test: false }; }, ...o }); r.play = (secs, ms, cpu = 6, made = 5) => { const end = r.at + secs * 1000; while (r.at < end) { r.at += ms; r.log.frame(r.at, ms, cpu, made); } }; return r; };
test('smooth: nothing is written, and nobody is asked what goes on', () => { const r = rig(); r.play(120, 16.7); assert.equal(r.log.lines.length, 0); assert.equal(r.looks, 0); });
test('a slow spell is one line, with how long and how slow', async () => { const r = rig(); r.play(20, 16.7); r.play(3, 27, 24); r.play(5, 16.7); assert.equal(r.log.lines.length, 1); const l = r.log.lines[0]; assert.ok(l.s > 2.4 && l.s < 3.7, `${l.s} s`); assert.ok(l.fps > 34 && l.fps < 42, `${l.fps} fps`); await 0; await 0; assert.match(tell(l), /too much to work out/); assert.equal(r.asked.length, 1); assert.ok(r.asked[0][0] < l.at && r.asked[0][1] > l.at); });
test('one long frame is a line too, told as one', () => { const r = rig(); r.play(20, 16.7); r.play(0.01, 90, 80, 7); r.play(2, 16.7, 6, 7); assert.equal(r.log.lines.length, 1); assert.match(tell(r.log.lines[0]), /one picture took 90 ms: something was drawn for the first time/); });
test('what held the page up between two frames is told by name', async () => { const r = rig(); r.play(20, 16.7); const from = r.at; r.play(0.01, 130, 3); r.log.held(from, 128, 'parse in net.js'); r.play(2, 16.7); await 0; assert.match(tell(r.log.lines[0]), /held up for 128 ms by parse in net.js/); r.log.held(r.log.lines[0].at - 1e12, 140, 'late in x.js'); assert.equal(r.log.lines[0].held, 140); });
test('coming back to the page is not a slow spell', () => { const r = rig(); r.play(20, 16.7); r.at += 60000; r.log.back(r.at); r.log.frame(r.at, 60000, 5, 5); r.play(5, 16.7); assert.equal(r.log.lines.length, 0); });
test('who is to blame: a test, a busy computer, heat, the chip, or none of them', () => {
  const l = { at: 0, n: 90, late: 80, s: 3, fps: 38, long: 40, cpu: 6, worst: 9, gpu: 9, playing: 99, tired: 1, made: 0, near: 2, fires: 0, blasts: 0, smoke: 0 }, calm = { cores: 8, busy: 0.3, load: 2, test: false };
  assert.match(why({ ...l, others: { ...calm, test: true } }), /a test/); assert.match(why({ ...l, others: { ...calm, busy: 0.95 } }), /busy with other things \(95%/); assert.match(why({ ...l, others: { ...calm, load: 133 } }), /busy/); assert.match(why({ ...l, tired: 1.6, others: calm }), /heat/); assert.match(why({ ...l, gpu: 19, fires: 3, others: calm }), /graphics chip had too much to draw, with fire/); assert.match(why({ ...l, others: calm }), /outside the game/); assert.match(why({ ...l, hidden: true }), /hidden/);
});
test('the piece of work takes longer: the computer has slowed itself down', () => { const r = rig(); r.play(60, 16.7); assert.ok(r.log.tired < 1.05); r.took = 1.6; r.play(60, 16.7); assert.ok(r.log.tired > 1.5); });
test('only the last hundred lines are kept', () => { const r = rig({ lines: Array.from({ length: 300 }, () => ({ at: 0 })) }); assert.equal(r.log.lines.length, 100); r.play(10, 16.7); r.play(1, 30); r.play(2, 16.7); assert.equal(r.log.lines.length, 100); assert.ok(whole(r.log.lines.slice(-1), 'x').includes('fps')); });
test('the figures: average, slowest hundredth, late ones, and only since the last change', () => {
  const m = new Meter(); for (let i = 0; i < 1000; i++) m.frame(i % 100 ? 16.7 : 50, 6, 10); const f = m.read(); assert.ok(Math.abs(f.fps - 58.7) < 0.5, `${f.fps}`); assert.ok(Math.abs(f.low - 20) < 0.5, `${f.low}`); assert.equal(f.late, 6); assert.equal(f.n, 600); m.clear(); assert.equal(m.read(), null); for (let i = 0; i < 100; i++) m.frame(16.7, 3, null); assert.equal(m.read().gpu, null); assert.ok(Math.abs(m.read().cpu - 3) < 1e-6);
});
test('the server tells how busy the computer is, and whether a test is running now', () => {
  const lock = join(tmpdir(), `game03-lock-${process.pid}`), s = new Strain({ every: 1e6, lock }); try { const spin = () => { const t = Date.now(); while (Date.now() - t < 120); s.look(); }, all = process.cpuUsage(), from = Date.now(); spin(); let q = s.between(0, Date.now()); const u = process.cpuUsage(all), got = (u.user + u.system) / 1000 / (Date.now() - from); assert.ok(q.busy > 0 && q.busy <= 1); assert.ok(q.server > 0 && Math.abs(q.server - got) < 0.1, `says ${q.server}, was given ${got}`);   // (on a busy computer the test itself gets less of a core: it must tell what we did get)
     assert.equal(q.test, false); mkdirSync(lock); spin(); assert.equal(s.between(0, Date.now()).test, true); utimesSync(lock, 1, 1); s.list = []; spin(); assert.equal(s.between(0, Date.now()).test, false, 'left behind by a program that is gone'); } finally { s.stop(); rmSync(lock, { force: true, recursive: true }); }
});

test('settings: the full picture until something is chosen, and nonsense in the browser does no harm', () => {
  const full = JSON.stringify(SETTINGS.map((s) => s.steps[0][1])); for (const t of [null, 'x', '{}', '{"ready":7,"level":9,"own":{"grass":99}}']) { choose(readChoice(t)); assert.equal(JSON.stringify(SETTINGS.map((s) => Q[s.id])), full); }
  const c = readChoice('{"ready":2}'); choose(c); assert.equal(Q.prints, false); assert.ok(Q.grass > 2 && Q.sharp === 0 && Q.effects > 0); c.own = { ...stepsOf(c), trees: 0 }; c.ready = 'own'; choose(readChoice(JSON.stringify(c))); assert.equal(Q.trees, 1); assert.ok(Q.grass > 2); choose(readChoice(null));
});
const auto = (a, secs, ms, scale = 1, busy = false) => { for (let t = 0; t < secs * 1000; t += ms) a.frame(ms, scale, busy); };
test('automatic: a smooth computer keeps High, a slow one goes down within seconds, hitches change nothing', () => {
  const a = new Auto(); auto(a, 120, 16.7); assert.equal(a.level, 0); for (let i = 0; i < 6000; i++) a.frame(i % 50 ? 16.7 : 70, 1, false); assert.equal(a.level, 0); auto(a, 9, 27, 1, true); assert.equal(a.level, 1); auto(a, 9, 27, 0.7); assert.equal(a.level, 2); auto(a, 30, 27, 0.7); assert.equal(a.level, 2);
});
test('automatic: up again after a long smooth time, and ever more seldom where that is too much', () => { const a = new Auto(1); let turns = 0, was = 1; for (let s = 0; s < 1800; s++) { auto(a, 1, a.level === 0 ? 26 : 16.7, 1, a.level === 0); if (a.level !== was) { turns++; was = a.level; } } assert.ok(turns >= 2 && turns < 14, `${turns} changes`); });
