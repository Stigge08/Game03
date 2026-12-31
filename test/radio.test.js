import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Radio, LINES, MATES, WANTED, everyLine, idOf, voiceOf } from '../public/js/radio.js';
import { SAYS } from '../shared/squad.js';

const make = (has = () => true, secs = 1) => { const said = [], r = new Radio(has, (id) => { said.push(id); return secs; }); return [r, said]; };
const battle = (over = {}) => ({ winner: 0, tickets: [0, 250, 250], flags: [{ owner: 1, hold: 100 }, { owner: 2, hold: -100 }], ...over });
test('one voice at a time, the most important first, and no old news', () => {
  const [r, said] = make(undefined, 2); r.hear('yes', { who: 1 }, 0); r.hear('taken', { flag: 1 }, 0); r.hear('lost', { flag: 0 }, 0); r.update(0); r.update(1); assert.deepEqual(said, ['command_lost_a']);
  r.update(2.3); assert.deepEqual(said, ['command_lost_a', 'command_taken_b']); r.update(4.6); assert.equal(said.length, 2, 'the reply is too old by now');
  r.hear('attack', { who: 1, flag: 2 }, 5); r.hear('won', {}, 5); r.update(5); r.update(8); assert.deepEqual(said.slice(2), ['command_won'], 'nothing after the battle');
});
test('the same line at most every ten seconds, and newer news of a flag takes the older one’s place', () => {
  const [r, said] = make(); r.hear('attack', { who: 2, flag: 0 }, 0); r.update(0); assert.ok(r.hear('attack', { who: 2, flag: 0 }, 5), 'heard, so no tone either'); r.update(5); assert.equal(said.length, 1); r.hear('attack', { who: 2, flag: 0 }, 11); r.update(11); assert.equal(said.length, 2);
  r.hear('losing', { flag: 3 }, 20); r.hear('lost', { flag: 3 }, 20.5); r.update(20.5); r.update(22); assert.deepEqual(said.slice(2), ['command_lost_d']);
});
test('without the voice it says so, and what can’t be heard takes no time', () => {
  const [none] = make(() => false); assert.equal(none.hear('taken', { flag: 0 }, 0), false); const [r, said] = make(undefined, 0); r.hear('taken', { flag: 0 }, 0); r.hear('taken', { flag: 1 }, 0); r.update(0); r.update(0.1); assert.equal(said.length, 2);
});
test('the command says what the battle shows, each thing once', () => {
  const [r, said] = make(undefined, 0.1), run = (b, team, t) => { r.watch(b, team, t); r.update(t); }; run(battle(), 1, 0); assert.deepEqual(said, ['command_begins']);
  const f = (hold, owner = 1) => battle({ flags: [{ owner, hold }, { owner: 2, hold: -100 }] }); run(f(80), 1, 10); run(f(60), 1, 11); run(f(100), 1, 12); run(f(90), 1, 13); assert.deepEqual(said.slice(1), ['command_losing_a'], 'the same attack'); run(f(100), 1, 30); run(f(100), 1, 36); run(f(90), 1, 37); assert.equal(said.length, 3, 'a new one');
  run(battle({ tickets: [0, 50, 90] }), 1, 50); run(battle({ tickets: [0, 49, 90] }), 1, 65); assert.deepEqual(said.slice(3), ['command_tickets']); run(battle({ winner: 2, tickets: [0, 0, 90] }), 1, 70); run(battle({ winner: 2, tickets: [0, 0, 90] }), 1, 85); assert.deepEqual(said.slice(4), ['command_defeat']); run(battle(), 1, 90); assert.equal(said.at(-1), 'command_begins');
  let here = 0; const [slow, first] = make(() => here); slow.watch(battle(), 1, 0); here = 1; slow.watch(battle(), 1, 4); slow.update(4); slow.watch(battle(), 1, 30); slow.update(30); assert.deepEqual(first, ['command_begins'], 'also when the voices come a little later');
  const [late, heard] = make(); late.watch(battle({ tickets: [0, 40, 120] }), 1, 0); late.watch(battle({ tickets: [0, 39, 120] }), 1, 1); late.update(1); assert.deepEqual(heard, [], 'nothing about it to one who joins late');
});
test('each mate keeps a voice, every order has a line, and all of them can be played', () => {
  assert.equal(voiceOf(4), voiceOf(4)); assert.equal(new Set([1, 2, 3].map(voiceOf)).size, MATES.length); const all = everyLine(); assert.equal(new Set(all).size, all.length);
  for (const s of Object.values(SAYS)) if (s.voice) { assert.ok(LINES[s.voice]); assert.ok(all.includes(idOf(voiceOf(1), s.voice, s.turn === 'reply' ? -1 : 0)), s.voice); }
  const [r, said] = make(undefined, 1); assert.equal(r.demo(), all.length); for (let t = 0; t < 200; t += 0.1) r.update(t); assert.deepEqual(said, all); assert.equal(make(() => 2)[0].demo(), all.length * 2, 'every wording'); r.hear('taken', { flag: 0 }, 200); r.update(200); assert.equal(said.length, all.length + 1);
});
test('the home base: under attack, half, low, gone, and its fuel; each once, and only what is new', () => {
  const [r, said] = make(undefined, 0.1), guns = (n, hurt = 0) => Array.from({ length: 8 }, (_, i) => ({ kind: i % 2, hp: i < n ? 130 - (i ? 0 : hurt) : 0 })), at = (t, g, fuel = [1, 1]) => { const out = r.home(g, fuel, t); r.update(t); return out; };
  assert.deepEqual(at(0, guns(8)), []); at(6, guns(8)); assert.equal(at(7, guns(8, 40))[0][0], 'Our home base is under attack'); at(20, guns(7)); at(30, guns(6)); at(70, guns(5)); assert.deepEqual(said, ['command_base_attack'], 'one long fight');
  assert.match(at(80, guns(4))[0][0], /at 50 %: 2 anti-air and 2 anti-tank guns left/); assert.match(at(95, guns(2))[0][0], /critically low: 1 anti-air and 1 anti-tank gun left/); at(110, guns(0)); at(200, guns(0)); assert.deepEqual(said.slice(1), ['command_base_half', 'command_base_low', 'command_base_lost']);
  at(210, guns(0), [0, 1]); at(230, guns(0), [0.25, 0]); r.update(231); assert.deepEqual(said.slice(4), ['command_heli_fuel_lost', 'command_vehicle_fuel_lost', 'command_heli_fuel_back']); r.fresh(); assert.deepEqual(at(300, guns(8)), []); at(301, guns(3)); at(320, guns(3)); assert.equal(said.length, 7, 'nothing about it to one who joins late');
});
test('Breakthrough: sectors, rounds and last chances, each once; tones where the voice is missing', () => {
  const flags = [{ owner: 2, hold: 100, sector: 2 }, { owner: 2, hold: 100, sector: 1, hq: true }], b = (over = {}, more = {}) => ({ winner: 0, tickets: [0, 55, 0], flags, ...more, push: { side: 1, round: 1, sector: 1, opens: 5, turn: 0, late: 0, ...over } });
  const play = (team, has) => { const [r, said] = make(has, 0.1), out = []; let t = 0; for (const q of [b(), b({ sector: 2 }), b({ sector: 2, late: 1 }), b({ sector: 2, turn: 15 }), b({ sector: 2, turn: 3 }), b({ side: 2, round: 2 }), b({ side: 2, round: 2 }, { winner: 1 })]) { out.push(...r.watch(q, team, t)); r.update(t); t += 12; } return [said, out]; };
  assert.deepEqual(play(1), [['command_round_attack', 'command_taken_hq', 'command_last_chance', 'command_round_over', 'command_round_defend', 'command_won'], []]);
  assert.deepEqual(play(2), [['command_round_defend', 'command_lost_hq', 'command_last_stand', 'command_round_over', 'command_round_attack', 'command_defeat'], []]);
  const known = everyLine(); assert.deepEqual(play(1, (id) => known.includes(id)), [['command_begins', 'command_won'], [true, false, true, true]]);
  assert.equal(new Set([...known, ...WANTED]).size, known.length + WANTED.length); for (const id of ['command_taken_hq', 'command_round_over', 'george_attack_hq']) assert.ok(WANTED.includes(id));
});
const pack = new URL('../assets/sounds/radio/manifest.json', import.meta.url);
test('the pack has every line, in every format', { skip: !existsSync(pack) && 'the pack is not here yet' }, () => {
  const m = JSON.parse(readFileSync(pack, 'utf8')); assert.deepEqual(Object.keys(m.sounds).sort(), everyLine().sort()); for (const s of Object.values(m.sounds)) for (const f of s.files) for (const x of m.formats) assert.ok(existsSync(new URL(`${f}.${x}`, pack)), `${f}.${x}`);
});
