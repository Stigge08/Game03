// One batch for each distance and one for the luminous panels. All poles
// share geometry, even across roads of different widths.
import { advanceFall } from './falling.js';
import { fellTo } from '/shared/trees.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { POLE, ARM, streetPower } from '/shared/street.js';
import { heightAt } from '/shared/terrain.js';
import { box, tube } from './sentry.js';
import { lit, SHADE } from './light.js';
import { Q } from './quality.js';

const steel = 0x485152, trim = 0x242d32, alloy = 0x87908a;
const tilt = new THREE.Quaternion();
const axis = new THREE.Vector3(0,1,0), rot = new THREE.Quaternion(), matrix = new THREE.Matrix4();
const point = new THREE.Vector3(), scale = new THREE.Vector3();
function pole(close) {
  const post = tube(.09,POLE+.19,0,POLE/2,0,steel,'y',close ? 10 : 5,.052);
  const arm = tube(.05,ARM-.25,0,POLE+.09,(ARM-.25)/2,steel,'z',6);
  const head = box(.39,.14,.81,0,POLE+.095,ARM,trim);
  const pieces = [post,arm,head];
  if (close) {
    const brace = tube(.034,1.08,0,0,0,steel,'y',6).rotateX(.97).translate(0,POLE-.225,.44);
    pieces.push(brace, tube(.16,.68,0,.29,0,trim,'y',10,.135),
      tube(.155,.075,0,.65,0,alloy,'y',10), tube(.105,.09,0,POLE+.06,0,trim,'y',8),
      box(.33,.05,.69,0,POLE+.19,ARM,steel),
      box(.065,.19,.018,0,1.54,.086,alloy),
      tube(.095,.06,0,1.08,0,0xd7ae50,'y',10));
  }
  return mergeGeometries(pieces);
}

export class StreetView {
  constructor(scene) {
    const material = lit(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.25}));
    const batch = (geo,mat,n) => {
      const o = new THREE.InstancedMesh(geo,mat,n);
      o.count = 0;
      o.frustumCulled = false;
      scene.add(o);
      return o;
    };
    this.close = batch(pole(true), material, 256);
    this.far = batch(pole(false), material, 256);
    this.close.receiveShadow = this.close.castShadow = true;
    this.panels = batch(new THREE.BoxGeometry(.32,.048,.68),new THREE.MeshBasicMaterial({color:0xffe6bc,toneMapped:false}),256);
    // Soft projected shadows follow the nearby soldiers. No extra light
    // passes or shadow maps. Fade out at the edge of the pool.
    const shade = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
      vertexShader:`varying vec2 p; varying float opacity;
        void main(){p=uv*2.-1.; opacity=instanceMatrix[1].y;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 p; varying float opacity;
        void main(){gl_FragColor=vec4(.012,.009,.006,opacity*(1.-smoothstep(.24,1.,dot(p,p))));}`
    });
    this.shadows = batch(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2), shade, 12);
  }
  step(map,lamps,dt,eye,sound) {
    this.moving = false;
    for (const f of lamps) {
      const dir = f.source.down;
      if (dir == null) { f.fall = null; continue; }
      if (f.fall?.dir !== dir || f.source.animateFall) {
        const angle = fellTo(dir), x = Math.sin(angle), z = Math.cos(angle);
        const y = heightAt(map,f.px+x*POLE,f.pz+z*POLE);
        // Keep the projecting arm above the ground when it points into the fall.
        const drop = Math.max(0,(x*f.dx+z*f.dz)*(ARM+.4));
        const end = Math.PI/2 - Math.atan2(y-f.ground+drop,POLE);
        const live = f.source.animateFall;
        f.source.animateFall = false;
        f.fall = {dir,x,z,end,tall:POLE,axis:new THREE.Vector3(z,0,-x),
          a:live ? .02 : end, v:live ? 1.15 : 0, still:!live};
        if (live) sound?.clang(f.px,f.ground+.5,f.pz,.85,false);
      }
      const g = f.fall;
      if (g.still) continue;
      this.moving = true;
      if (advanceFall(g,dt)) sound?.thud(f.px+g.x*POLE,f.ground,f.pz+g.z*POLE,.18);
    }
  }
  update(lamps,eye,reach = this.reach || 260) {
    const {close,far,panels} = this;
    close.count = far.count = panels.count = 0;
    for (const f of lamps) {
      const d = (f.x-eye.x)**2+(f.z-eye.z)**2;
      if (d > reach**2) continue;
      const batch = d < 56**2 ? close : far;
      rot.setFromAxisAngle(axis,Math.atan2(f.dx,f.dz));
      if (f.fall) rot.premultiply(tilt.setFromAxisAngle(f.fall.axis,f.fall.a));
      if (batch.count < batch.instanceMatrix.count) batch.setMatrixAt(batch.count++,matrix.compose(point.set(f.px,f.ground+(f.fall ? .12*Math.sin(f.fall.a) : 0),f.pz),rot,scale.setScalar(1)));
      if (!f.fall && f.strength && panels.count < panels.instanceMatrix.count) panels.setMatrixAt(panels.count++,matrix.setPosition(f.x,f.y,f.z));
    }
    for (const o of [close,far,panels]) { o.visible = o.count>0; if (o.count) o.instanceMatrix.needsUpdate = true; }
  }
  project(map, lamps, eye, bodies) {
    const mesh = this.shadows;
    mesh.count = 0;
    if (!Q.off.shadows && SHADE.lampOn.value > .05) for (const b of bodies) {
      const range = (b.x-eye.x)**2 + (b.z-eye.z)**2;
      if (range > 32**2 || b.dead || b.air || b.ride || !b.grounded) continue;
      let best = null, power = .07;
      for (const f of lamps) {
        if (!f.strength || Math.abs(f.x-b.x)>16 || Math.abs(f.z-b.z)>16) continue;
        const k = streetPower(f,b.x,b.z);
        if (k>power) { power=k; best=f; }
      }
      if (!best || Math.abs(b.y-heightAt(map,b.x,b.z))>.25) continue;
      const dx=b.x-best.x, dz=b.z-best.z, d=Math.hypot(dx,dz)||.01;
      const length = .7 + d*(b.prone ? .07 : b.crouch ? .19 : .32);
      const x=b.x+dx/d*length*.34, z=b.z+dz/d*length*.34;
      const opacity = Math.min(.68,power*1.6)*SHADE.lampOn.value*Math.min(1,(1024-range)/370);
      rot.setFromAxisAngle(axis,Math.atan2(dx,dz));
      matrix.compose(point.set(x,heightAt(map,x,z)+.024,z),rot,scale.set(.82,opacity,length));
      matrix.elements[1] = heightAt(map,x+.41*dz/d,z-.41*dx/d)-heightAt(map,x-.41*dz/d,z+.41*dx/d);
      matrix.elements[9] = heightAt(map,x+length*.5*dx/d,z+length*.5*dz/d)-heightAt(map,x-length*.5*dx/d,z-length*.5*dz/d);
      mesh.setMatrixAt(mesh.count++,matrix);
      if (mesh.count === mesh.instanceMatrix.count) break;
    }
    mesh.visible = mesh.count>0;
    if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
  }
}
