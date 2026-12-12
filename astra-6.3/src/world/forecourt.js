import * as THREE from 'three';
import { PALETTE } from '../config.js';
import { FX_TIME } from './materials.js';
import { glowTexture, grimeTexture } from '../core/textures.js';

// Machined bolt plates, service lines, dark reveals between rainscreen panels,
// and oblique light reflected up the wet facade from the two LED stacks.
export function detailStreet({ street, M, box, glow, pipe, wash, cable, decal, z }) {
  const hardware = { parent: street };
  const bolts = [];
  // A glazed maintenance bridge above the doors.
  box(9.8,1.43,.11,M.gloss,0,5.28,z+.08,hardware);
  for (const h of [4.6,4.87,5.85,5.99]) box(9.9,.05,.22,M.brushed,0,h,z+.19,hardware);
  for (let i=-9;i<=9;i++) {
    box(.045,1.39,.2,M.steel,i*.52,5.28,z+.16,hardware);
    if (i%4) {
      glow(.44,.035,.01,i%3 ? M.neonCold:M.neonPink,i*.52-.26,5.71,z+.146,street);
      wash(.44,.77,0x88aaee,.24,i*.52-.26,5.31,z+.155,[0,0,Math.PI],'linear',street);
    }
  }
  for(const d of [0,.08,.23]) cable([-4.9,5.56+d,z+.44],[2.5,6.12,z+.31],1.04+d,.018,street);
  for (const s of [-1, 1]) {
    const pink = s < 0;
    const tint = pink ? PALETTE.pink : PALETTE.green;
    const neon = pink ? M.neonPink : M.neonGreen;
    const x = s * 6.09;
    for (const u of [1.67, 3.25, 4.42, 6.9]) {
      box(.024, 8, .016, M.steel, u*s, 4, z+.01, hardware);
      for (let h=.34; h<8; h+=1.46) {
        bolts.push(new THREE.Matrix4().makeTranslation(u*s+.09, h, z+.018));
      }
    }
    for (const h of [0.42,2.52,4.62,6.35]) box(5.68,.016,.012,M.steel,s*4.28,h,z+.01,hardware);
    for(let i=0;i<3;i++) {
      const px=s*(4.35+.12*i);
      pipe('y',6.32,.03+i*.009,i===1 ? M.brushed : M.steel,px,3.16,z+.08,street);
      for(const h of [.3,1.9,4.1,5.9]) pipe('y',.055,.061,M.steel,px,h,z+.08,street);
    }
    for(const dy of [0,.16,.28]) cable([s*1.95,6.42,z+.29],[s*5.14,5.04+dy,z+.26],.61+dy,.013,street);
    for(let i=0;i<4;i++) {
      const px = s*(2.03+.34*i);
      box(.19, .035, 1.15, M.steel, px,6.39,z+.62,hardware);
    }
    decal(4.5, 6.3, grimeTexture(12+s), s*3.74, 3.15,z+.024,[0,0,0],{opacity:.79,parent:street});
    // A recessed grille on either side of the door.
    box(.52, 2.65,.08,M.steel,s*2.83,1.42,z+.058,hardware);
    for(let i=0;i<28;i++) box(.49,.024,.094,M.plateDark,s*2.83,.21+i*.09,z+.105,hardware);
    glow(.022,3.48,.028,neon,s*3.44,1.84,z+.123,street);
    box(.1,3.6,.09,M.steel,s*3.44,1.8,z+.07,hardware);
    wash(1.7,5.8,tint,.14,s*3.44,1.94,z+.16,[0,0,0],'radial',street);
    wash(4.5,6.7,tint,.42,x,2.9,z+.026,[0,0,0],'radial',street);
    for(const side of [-1,1]) {
      box(.065,4.2,.18,M.brushed,x+side*1.07,2.9,z+.084,hardware);
      for(const h of [1.02,2.05,3.75,4.77]) bolts.push(new THREE.Matrix4().makeTranslation(x+side*1.07,h,z+.18));
    }
    const lamp = new THREE.PointLight(tint,9,5,1.9);
    lamp.position.set(x,1.5,z+.96);
    street.add(lamp);
    for(let i=0;i<5;i++){
      const pz=z+2.4+i*3.1;
      pipe('y',.052,.137,M.plateDark,s*3.3,.026,pz,street);
      pipe('y',.02,.074,M.chrome,s*3.3,.755,pz,street);
      pipe('y',.032,.073,M.steel,s*3.3,.847,pz,street);
      wash(1.3,1.3,tint,.26,s*3.3,.815,pz+.081,[0,0,0],'radial',street);
    }
    // Shallow mist across the asphalt catches the side light.
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(7,1.5),new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
      uniforms:{time:FX_TIME, tint:{value:new THREE.Color(tint)}, smoke:{value:glowTexture('radial')}},
      vertexShader:`varying vec2 vUv;
        void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vUv; uniform vec3 tint; uniform float time; uniform sampler2D smoke;
        float h(vec2 p){return fract(sin(dot(p,vec2(57.4,121.3)))*15345.71);}
        float n(vec2 p){
          vec2 b=floor(p),f=smoothstep(0.,1.,fract(p));
          return mix(mix(h(b),h(b+vec2(1,0)),f.x),mix(h(b+vec2(0,1)),h(b+1.),f.x),f.y);
        }
        void main(){
          vec2 p=vUv*vec2(6.,3.)+time*vec2(-.34,-.06);
          float a=n(p+.6*n(p*1.7))*.55+n(p*3.+.15*time)*.29+n(p*8.)*.16;
          float cloud=texture2D(smoke, vUv).r*smoothstep(.15,.83,a);
          gl_FragColor=vec4((tint+.18)*cloud*.19,1.);
        }`
    }));
    haze.position.set(3.55*s,.27,z+1.91);
    street.add(haze);
  }
  const boltsMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(.026,.026,.018,6).rotateX(Math.PI/2), M.brushed, bolts.length);
  bolts.forEach((m,i)=>boltsMesh.setMatrixAt(i,m));
  street.add(boltsMesh);
}
