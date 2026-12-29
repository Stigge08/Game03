import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LIMIT } from '../shared/commander.js';
import { BeamGrid } from '../public/js/render/beam-grid.js';

test('a full roster of flashlights shares one draw and clears when the lights go out', () => {
  const u={beamMap:{},beamCentre:{value:new THREE.Vector3()},beamOn:{}};
  const grid=new BeamGrid(u), at=new THREE.Vector3(), dir=new THREE.Vector3(0,0,1);
  grid.begin(at);
  for(let i=0;i<LIMIT;i++) grid.add(at.set(i,0,0),dir,1);
  assert.equal(grid.count,LIMIT);
  assert.equal(grid.origin.getX(LIMIT-1),LIMIT-1);
  assert.equal(u.beamOn.value,1);
  let draws=0, target=null;
  let alpha=1;
  const renderer={autoClear:true,autoClearColor:true,getClearAlpha:()=>alpha,getClearColor(){},
    setClearColor:(_,value)=>{alpha=value;},getRenderTarget:()=>target,setRenderTarget:t=>target=t,render(){
    assert.equal(alpha,0);
    assert.equal(target,grid.target);
    assert.equal(grid.mesh.geometry.instanceCount,grid.origin.meshPerAttribute*LIMIT);
    draws++;
  }};
  grid.render(renderer);
  assert.equal(target,null);
  assert.equal(alpha,1);
  grid.begin(at);
  grid.render(renderer);
  assert.equal(u.beamOn.value,0);
  assert.equal(draws,1);
});

test('culling keeps offscreen soldiers who shine into view and rejects beams entirely behind the camera', () => {
  const grid=new BeamGrid({beamMap:{},beamCentre:{value:new THREE.Vector3()},beamOn:{}});
  const camera=new THREE.PerspectiveCamera(60,1,.1,100);
  const at=new THREE.Vector4(0,0,10,1);
  grid.begin(camera.position,camera);
  grid.add(at,new THREE.Vector3(0,0,1));
  assert.equal(grid.count,0);
  grid.add(at,new THREE.Vector3(0,0,-1));
  assert.equal(grid.count,1);
  grid.begin(camera.position);
  grid.add(at,new THREE.Vector3(0,0,1));
  assert.equal(grid.count,1);
});
