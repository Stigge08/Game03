// Five tiles pack the 16 horizontal slices into RGBA. Adjacent tiles share
// one slice, so any two heights can be interpolated from one filtered sample.
// Snap to world coordinates so a stationary light doesn't swim with the camera.
import * as THREE from 'three';
import { LIMIT } from '../../../shared/commander.js';
const SIZE = 192, STEP = .75, W = SIZE * STEP, TILES = 5;
export const torchGLSL = `
float torch(vec3 p, vec4 origin, vec3 axis) {
  vec3 ray = p - origin.xyz;
  float dist = max(length(ray), .001);
  float aim = dot(ray, axis) / dist;
  float cone = smoothstep(.925, .988, aim) + 2.5 * smoothstep(.983, .998, aim);
  return origin.w * cone * smoothstep(.35, 1.1, dist) * (1. - smoothstep(19., 38., dist)) / (1. + .012 * dist * dist);
}`;
export const gridGLSL = `
uniform sampler2D beamMap;
uniform vec3 beamCentre;
uniform float beamOn;
float nearbyBeams(vec3 p) {
  vec3 q=p-beamCentre;
  vec2 uv=q.xz/${W}. + .5;
  float y=q.y+7.;
  if (y<0. || y>=15. || max(abs(q.x),abs(q.z))>70.) return 0.;
  float tile=floor(y/3.);
  vec4 layers=texture2D(beamMap,vec2((tile+uv.x)/${TILES}.,uv.y));
  vec4 weights=max(vec4(0.),1.-abs(vec4(0.,1.,2.,3.)-(y-3.*tile)));
  return 4.*dot(layers,weights)*min(1.,min(y,15.-y))*(1.-smoothstep(66.,70.,max(abs(q.x),abs(q.z))));
}`;

export class BeamGrid {
  constructor(uniforms) {
    this.u=uniforms;
    this.frustum=new THREE.Frustum();
    this.projection=new THREE.Matrix4();
    this.target=new THREE.WebGLRenderTarget(SIZE*TILES,SIZE,{depthBuffer:false});
    uniforms.beamMap.value=this.target.texture;
    const plane=new THREE.PlaneGeometry(1,1);
    const geo=new THREE.InstancedBufferGeometry();
    geo.setIndex(plane.index);
    geo.setAttribute('position',plane.attributes.position);
    geo.setAttribute('uv',plane.attributes.uv);
    const buffer=(name,n)=>{
      const a=new THREE.InstancedBufferAttribute(new Float32Array(LIMIT*n),n,false,TILES);
      geo.setAttribute(name,a.setUsage(THREE.DynamicDrawUsage));
      return a;
    };
    this.origin=buffer('origin',4);
    this.axis=buffer('axis',3);
    const mat=new THREE.ShaderMaterial({
      uniforms:{centre:uniforms.beamCentre},transparent:true,
      blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,
      depthTest:false,depthWrite:false,
      vertexShader:`attribute vec4 origin;
        attribute vec3 axis;
        uniform vec3 centre;
        varying vec3 ray, aim;
        varying float power;
        void main(){
          float tile=mod(float(gl_InstanceID),${TILES}.);
          vec2 start=origin.xz-centre.xz;
          vec2 end=start+38.*axis.xz;
          vec2 pos=mix(min(start,end-16.),max(start,end+16.),uv);
          pos=clamp(pos,vec2(-${W/2}.),vec2(${W/2}.));
          vec2 xy=pos/${W}.;
          gl_Position=vec4(2.*(tile+xy.x+.5)/${TILES}.-1.,2.*xy.y,0.,1.);
          ray=vec3(pos.x-start.x,centre.y+tile*3.-7.-origin.y,pos.y-start.y);
          aim=axis;
          power=origin.w;
        }`,
      fragmentShader:`varying vec3 ray, aim;
        varying float power;
        void main(){
          vec4 y=ray.y+vec4(0.,1.,2.,3.);
          vec4 d2=dot(ray.xz,ray.xz)+y*y;
          vec4 d=sqrt(max(d2,vec4(.000001)));
          vec4 cosine=(dot(ray.xz,aim.xz)+y*aim.y)/d;
          vec4 cone=smoothstep(.925,.988,cosine)+2.5*smoothstep(.983,.998,cosine);
          gl_FragColor=power*.25*cone*smoothstep(.35,1.1,d)*(1.-smoothstep(19.,38.,d))/(1.+.012*d2);
        }`
    });
    this.mesh=new THREE.Mesh(geo,mat);
    this.mesh.frustumCulled=false;
    this.scene=new THREE.Scene();
    this.clearColor=new THREE.Color();
    this.scene.add(this.mesh);
    this.camera=new THREE.Camera();
  }
  begin(eye,camera) {
    this.cull=!!camera;
    if (camera) {
      camera.updateWorldMatrix(true,false);
      this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    this.count=0;
    this.u.beamOn.value=0;
    this.u.beamCentre.value.set(Math.round(eye.x/STEP)*STEP,Math.round(eye.y),Math.round(eye.z/STEP)*STEP);
  }
  add(at,dir,power=at.w) {
    if(this.count>=LIMIT) return;
    // Test the whole cone so a soldier behind us can still light the road ahead.
    // The .925 outer cosine gives a base radius below 16 m at 38 m.
    // Allow two metres for interpolation between the surrounding samples.
    if (this.cull) for (const plane of this.frustum.planes) {
      const d = plane.normal.dot(at)+plane.constant;
      if (d>=-2) continue;
      const along = plane.normal.dot(dir);
      if (d+38*along+16*Math.sqrt(Math.max(0,1-along*along)) < -2) return;
    }
    this.origin.setXYZW(this.count,at.x,at.y,at.z,power);
    this.axis.setXYZ(this.count++,dir.x,dir.y,dir.z);
    this.u.beamOn.value=1;
  }
  warm(renderer) {
    // Allocate and compile while the loading screen is still up.
    this.count=1;
    this.render(renderer);
    this.count=0;
  }
  render(renderer) {
    if(!this.count) return;
    this.mesh.geometry.instanceCount=this.count*TILES;
    this.origin.needsUpdate=this.axis.needsUpdate=true;
    const previous=renderer.getRenderTarget();
    // Alpha holds light too, so all four channels must start at zero.
    const alpha=renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0,0);
    if (!renderer.autoClear || !renderer.autoClearColor) renderer.clear(true,false,false);
    renderer.render(this.scene,this.camera);
    renderer.setRenderTarget(previous);
    renderer.setClearColor(this.clearColor,alpha);
  }
}
