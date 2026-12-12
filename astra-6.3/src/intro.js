import * as THREE from 'three';
import { ROOM, PALETTE } from './config.js';
import { EYE_HEIGHT } from './controls/player.js';
import { Campaign } from './world/campaign.js';
import { wordmark } from './world/wordmark.js';

const TEXT_Z = 17;
const LOOK_Y = 2.15;
const STREET_FOV = 42;

// timeline, seconds after the visitor enters
const T = {
  melt: [0, 3.6],
  fade: [2.7, 3.9],
  drops: [0.25, 2.9],
  doors: [0.7, 3.3],
  walk: [1.7, 6.4],
  close: [6.6, 7.8],
};

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const span = (t, [a, b]) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
const STEEL = new THREE.Color(0xeeeeea);
const PINK = new THREE.Color(PALETTE.pink);

// ---- melt shader, injected into MeshStandardMaterial -----------------------
const MELT_DECL = /* glsl */ `
  uniform float uMelt, uTime, uMinY, uMaxY, uFloor, uFreq, uSeed, uDelay;
  float mHash(float n) { return fract(sin(n) * 43758.5453123); }
  float mNoise(float x) {
    float i = floor(x); float f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mHash(i), mHash(i + 1.0), f);
  }
`;
const MELT_BODY = /* glsl */ `
  vec3 transformed = vec3(position);
  {
    float m = clamp((uMelt - uDelay) / (1.0 - uDelay), 0.0, 1.0);
    float h = clamp((position.y - uMinY) / max(uMaxY - uMinY, 1e-4), 0.0, 1.0); // 0 = bottom edge
    float n = mNoise(position.x * uFreq + uSeed);
    float n2 = mNoise(position.x * uFreq * 2.7 + uSeed * 1.7);
    float drip = pow(n, 1.6) * 0.75 + n2 * 0.25;       // which columns run fastest
    float toFloor = uMinY - uFloor;
    // the bottom edge stretches into drips first...
    float sag = m * m * (0.12 + 1.3 * drip) * toFloor * 1.7 * pow(1.0 - h * 0.85, 1.4);
    // ...then the whole letter lets go
    float fall = smoothstep(0.4, 1.0, m) * (toFloor + (uMaxY - uMinY)) * (1.0 + 0.6 * n);
    float y = position.y - sag - fall;
    transformed.x += sin(position.y * 7.0 + uTime * 3.0 + n * 6.28) * 0.03 * m * (1.0 - h * 0.5);
    // pool on the ground: clamp to the floor and spread outwards
    float under = max(uFloor - y, 0.0);
    float spread = min(under * 0.3, 0.7);
    transformed.x += spread * (mHash(position.y * 19.3 + position.x * 3.1) - 0.5);
    transformed.z += spread * (mHash(position.x * 13.1 + position.y * 7.7) - 0.35) * 1.6;
    transformed.y = max(y, uFloor + mHash(position.x * 31.7 + position.z * 17.3) * 0.02);
  }
`;

function meltMaterial(color, glow, geo, meshY, shared, opts) {
  const { freq, seed, delay } = opts;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: glow,
    roughness: opts.rough ?? 0.3,
    metalness: opts.metal ?? 0.1,
    flatShading: true, // normals come from screen-space derivatives, so they stay correct while deforming
    transparent: true,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uMelt: shared.uMelt,
      uTime: shared.uTime,
      uMinY: { value: bb.min.y },
      uMaxY: { value: bb.max.y },
      uFloor: shared.floor,
      uFreq: { value: freq },
      uSeed: { value: seed },
      uDelay: { value: delay },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + MELT_DECL)
      .replace('#include <begin_vertex>', MELT_BODY);
  };
  const melt=mat.onBeforeCompile;
  mat.onBeforeCompile=shader=>{
    melt(shader);
    shader.vertexShader='varying vec3 vMetal;\n'+shader.vertexShader
      .replace('#include <project_vertex>', 'vMetal = position;\n#include <project_vertex>');
    shader.fragmentShader='varying vec3 vMetal; uniform float uMelt;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>', `
      vec3 n = inverseTransformDirection(normal,viewMatrix);
      float grain = fract(sin(dot(floor(vMetal.xy*vec2(57.,1300.)),vec2(4.95,35.22))) * 23487.);
      vec3 face = vec3(.87,.864,.803)*(.9+.13*grain+.39*vMetal.y);
      vec3 metal = mix(min(outgoingLight,vec3(1.)),face,smoothstep(.86,.99,n.z));
      outgoingLight = mix(metal, vec3(1.7,.006,.37)+.15*outgoingLight,smoothstep(.03,.46,uMelt));
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'campaign-melt';
  return mat;
}

export class Intro {
  constructor(scene,camera,{studio,doors,spawn,onArrive,onIndoors}) {
    Object.assign(this,{scene,camera,doors,onArrive,onIndoors});
    this.started=false;
    this.arrived=false;
    this.indoors=false;
    this.active=true;
    this.t=0;
    this.pointer={x:0,y:0};
    this.shared={floor:{value:-3.8},uMelt:{value:0},uTime:{value:0}};
    this.group=new THREE.Group();
    this.group.position.set(0,LOOK_Y,TEXT_Z);
    scene.add(this.group);
    this.campaign = new Campaign(this.group, studio);
    const geo=wordmark();
    const ink=meltMaterial(STEEL,0,geo,3.8,this.shared,{freq:7.8,seed:3,delay:0,metal:.95,rough:.27});
    this.wordmark=new THREE.Mesh(geo,ink);
    this.wordmark.frustumCulled=false;
    this.wordmark.renderOrder=10;
    this.group.add(this.wordmark);
    this.halfWidth=geo.boundingBox.max.x;
    // Left-hand negative space is graded in world space so the type can
    // disintegrate in front of it and sink into the street.
    this.scrim=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({
      uniforms:{fade:{value:1},phone:{value:0}},transparent:true,depthWrite:false,
      vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;uniform float fade,phone;
        void main(){
          float side=(1.-smoothstep(.20,.64,v.x))*.89;
          float top=smoothstep(.58,.8,v.y)*.87;
          float opacity=mix(side*(.36+.64*smoothstep(.14,.37,v.y)),top,phone);
          gl_FragColor=vec4(.001,.002,.003,fade*opacity);
        }`
    }));
    this.scrim.renderOrder=7;
    this.scrim.position.z=.83;
    this.group.add(this.scrim);
    // --- droplets that fall from the melting type ---
    this.dropCount = 150;
    this.drops = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.017, 8, 6),
      new THREE.MeshStandardMaterial({ color: PALETTE.pink, emissive: PALETTE.pink, emissiveIntensity: 1.1, roughness: 0.2 }),
      this.dropCount,
    );
    this.drops.frustumCulled = false;
    this.dropState = Array.from({ length: this.dropCount }, () => ({
      x: (Math.random() * 2 - 1) * (this.halfWidth + 0.1),
      y0: -0.46 + Math.random() * 0.74,
      z: (Math.random() - 0.5) * 0.25,
      start: T.drops[0] + Math.random() * (T.drops[1] - T.drops[0]),
      size: 0.6 + Math.random() * 1.3,
    }));
    this.drops.renderOrder=11;
    this.group.add(this.drops);
    this.updateDrops(-1);

    this.camEnd = new THREE.Vector3(spawn.x, EYE_HEIGHT, spawn.z);
    this.lookStart = new THREE.Vector3(0, LOOK_Y, TEXT_Z);
    this.lookEnd = new THREE.Vector3(spawn.x, EYE_HEIGHT, spawn.z - 10);
    this.look = new THREE.Vector3();
    this.frame();
  }

  /** Fit the logo block in view for the current aspect ratio. */
  frame() {
    if (this.started) return;
    const aspect=this.camera.aspect;
    const phone=aspect<=1;
    this.camera.fov=STREET_FOV;
    this.camera.updateProjectionMatrix();
    this.camHome=new THREE.Vector3(0,LOOK_Y,22.6);
    const frameH=2*Math.tan(STREET_FOV*Math.PI/360)*(22.6-TEXT_Z);
    const faceH=frameH*(1-1.08/5.6);
    const targetW=faceH*aspect*(phone?.854:.453);
    const x=(phone?0:-.214)*aspect*faceH;
    this.wordmark.position.set(x,faceH*(phone?.297:.074),1.08);
    this.wordmark.scale.set(targetW/(this.halfWidth*2),faceH*(phone?Math.min(.109,.246*aspect):.158),.74);
    this.drops.position.copy(this.wordmark.position);
    this.drops.scale.copy(this.wordmark.scale);
    this.scrim.material.uniforms.phone.value=phone?1:0;
    this.scrim.scale.set(frameH*aspect,frameH,1);
    this.campaign.fit(frameH,aspect,phone);
    this.camera.position.copy(this.camHome);
    this.camera.lookAt(this.lookStart);
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.t = 0;
    this.camStart = this.camera.position.clone();

  }

  updateDrops(t) {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    this.dropState.forEach((d, i) => {
      const age = t - d.start;
      // thick liquid: slow to let go, then accelerating
      const y = d.y0 - 3.2 * age * age;
      const alive = age > 0 && y > this.shared.floor.value;
      const stretch = alive ? 1 + Math.min(age * 2.2, 1.6) : 0;
      p.set(d.x, y, d.z);
      s.set(alive ? d.size : 0, d.size * stretch * (alive ? 1 : 0), alive ? d.size : 0);
      this.drops.setMatrixAt(i, m.compose(p, q, s));
    });
    this.drops.instanceMatrix.needsUpdate = true;
  }

  update(dt, time) {
    this.shared.uTime.value = time;

    if (!this.started) {
      this.campaign.update(time,dt,0);
      this.camera.position.x += (this.pointer.x*.087-this.camera.position.x)*Math.min(1,dt*3);
      this.camera.position.y += (this.camHome.y+this.pointer.y*.052-this.camera.position.y)*Math.min(1,dt*3);
      this.camera.lookAt(this.lookStart);
      return;
    }
    const t=this.t+=dt;
    if(!this.arrived) {
      this.campaign.update(time,dt,ease(span(t,[.15,2.38])));
      this.scrim.material.uniforms.fade.value=1-span(t,[.08,1.8]);
      this.shared.floor.value = (.015-LOOK_Y-this.wordmark.position.y)/this.wordmark.scale.y;
      this.shared.uMelt.value = span(t, T.melt);
      this.wordmark.material.opacity = 1-span(t,T.fade);
      this.wordmark.visible = t<T.fade[1];
      this.updateDrops(t);
      this.camera.fov=THREE.MathUtils.lerp(STREET_FOV,65,ease(span(t,[1.32,5.93])));
      this.camera.updateProjectionMatrix();

      // 2. doors
      this.doors.set(ease(span(t, T.doors)));

      // 3. walk in
      const w = ease(span(t, T.walk));
      this.camera.position.lerpVectors(this.camStart, this.camEnd, w);
      const stride = Math.sin(w * Math.PI);
      this.camera.position.y += stride * (0.075 + Math.cos(w * 9 * Math.PI) * 0.021);
      this.camera.position.x += stride * Math.sin(w * 4.5 * Math.PI) * 0.035;
      this.camera.lookAt(this.look.lerpVectors(this.lookStart, this.lookEnd, w));

      // crossing the threshold: the street is behind the camera from here on
      if (!this.indoors && this.camera.position.z < ROOM.halfD + 0.2) {
        this.indoors = true;
        this.onIndoors?.();
      }

      if (t >= T.walk[1]) {
        this.arrived = true;
        this.disposeStage();
        this.onArrive();
      }
      return;
    }

    // 4. doors swing shut behind the visitor
    this.doors.set(1 - ease(span(t, T.close)));
    if (t >= T.close[1]) this.active = false;
  }

  /** Remove the type, droplets and forecourt lights once they are out of sight. */
  disposeStage() {
    this.scene.remove(this.group);
    this.group.traverse(o=>{
      if(!o.isMesh)return;
      if(!o.geometry.userData.shared)o.geometry.dispose();
      o.material.dispose();
    });
  }
}
