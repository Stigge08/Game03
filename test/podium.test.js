import test from 'node:test';
import assert from 'node:assert/strict';
import { podiumKit } from '../public/js/podium-kit.js';
import { classScore } from '../shared/statistics.js';

test('podium keeps the last held equipment and missing helmet, with a primary for mounted guns', () => {
  const name = (kit,weapon) => podiumKit({kit,weapon}).label;
  assert.equal(name(0,0),'Rifle (stowed)');
  assert.equal(name(1,2),'Pistol');
  assert.equal(name(2,3),'Rocket launcher');
  assert.equal(name(4,4),'Repair tool');
  assert.equal(name(3,5),'Binoculars');
  assert.equal(name(0,10),'Breach pack');
  assert.equal(name(3,3),'Long rifle');
  assert.equal(name(0,8),'Rifle');
  assert.equal(podiumKit({kit:1,weapon:1,helmet:false}).helmet,false);
});

test('twice the role work beats one qualifying action plus a large combat score', () => {
  for (const [kit,key] of ['captures','revives','supplies','spots','pieces'].entries()) {
    assert.ok(classScore(kit,{[key]:10}) > classScore(kit,{[key]:5,kills:100}));
    assert.equal(classScore(kit,{kills:100}),0);
  }
});
