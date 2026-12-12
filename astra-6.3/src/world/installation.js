import * as T from 'three';
import { hazardTexture, stencilTexture } from '../core/textures.js';

// Frame the walk-through mirror without putting geometry across the opening.
export function fittingLights({box,glow,pipe,decal,wash,M}) {
  for (const side of [-1,1]) {
    const z=6.8+side*1.11;
    box(.124,3.18,.16,M.brushed,-7.94,1.59,z);
    box(.034,3.12,.105,M.gloss,-7.871,1.59,z);
    for(let i=0;i<3;i++)glow(.027,.884,.029,M.neonCold,-7.85,.61+.983*i,z);
    for(const y of [.12,1.1,2.084,3.065])pipe('x',.038,.023,M.chrome,-7.844,y,z);
    wash(.98,3.94,0x80b5ff,.23,-7.838,1.58,z,[0,Math.PI/2,0],'radial');
    const x=-4.75+side*.68;
    box(.092,2.54,.095,M.brushed,x,1.28,-9.047);
    glow(.022,2.43,.013,M.neonWhite,x,1.28,-8.993);
    box(.055,2.43,.085,M.brushed,-6.9+side*.505,1.22,-9.046);
    glow(.018,2.34,.011,M.neonPink,-6.9+side*.505,1.21,-8.997);
  }
  for(const z of [5.62,7.98])glow(.72,.006,.02,M.neonPink,-7.53,.005,z);
  decal(.35,.34,stencilTexture([{text:'01',x:10,y:215,size:420,maxW:496}],{w:512,h:512}),
    -5.92,1.43,-9.061,[0,0,0],{opacity:.94});
  decal(1.11,.092,stencilTexture([{text:'Ø     /     FITTING     +     02',x:4,y:43,size:75,maxW:1000,mono:true}],{h:96}),
    -7.917,3.32,6.8,[0,Math.PI/2,0]);
}

// The normal fluorescent room remains quiet. On the first beat a projection
// rises on three walls and sweeps across the carpet from the centre of the desk.
export function installation({root,box,pipe,decal,M,cx,cz}) {
  const caution=hazardTexture();
  for(const side of [-1,1]) {
    box(1.20,.029,.021,M.steel,cx,.74,cz+side*.404);
    for(const x of [-.54,.54]) {
      pipe('y',.055,.052,M.brushed,cx+x,.029,cz+side*.34);
      pipe('y',.005,.014,M.chrome,cx+x,.782,cz+side*.341);
    }
    decal(.73,.043,caution,cx+side*.541,.781,cz,[-Math.PI/2,0,Math.PI/2],{opacity:.91});
  }
  box(.38,.006,.38,M.plateDark,cx,.78,cz);
  for(const s of [-1,1])for(const t of [-1,1])pipe('y',.006,.009,M.chrome,cx+.163*s,.785,cz+.163*t);
  const projection = new T.Group();
  projection.visible=false;
  root.add(projection);
  const uniforms={beat:{value:0},gain:{value:0}};
  const surface=(floor)=>new T.ShaderMaterial({
    defines:floor?{FLOOR:1}:{},
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float beat,gain;
      varying vec2 v;
      void main(){
        vec3 magenta=vec3(1.,.008,.295);
        vec3 acid=vec3(.32,1.,.02);
        vec3 ice=vec3(.18,.42,1.);
        float pulse=cos(beat*6.28318)*.5+.5;
        #ifdef FLOOR
          vec2 coords=(v-.5)*18.;
          vec2 cell=floor(coords)+.5;
          float d=length(cell);
          float wave=sin(d*1.86-beat*1.57);
          float frame=max(abs(fract(coords.x)-.5),abs(fract(coords.y)-.5));
          float edge=1.-smoothstep(.415,.49,frame);
          float l=(.11+.72*pow(.5+.5*wave,4.))*(.15+.62*smoothstep(.35,.42,frame)+.18*pulse);
          vec3 color=mix(magenta,ice,.5+.5*sin(d*.91+beat*.4));
          color=mix(color,acid,pow(.5+.5*sin(d*1.57+beat*.785),5.));
          gl_FragColor=vec4(color*l*edge,gain);
        #else
          vec2 coords=v*vec2(56.,22.);
          vec2 panel=abs(fract(coords)-.5);
          float x=floor(coords.x);
          float h=.34+.14*sin(x*.32+beat*1.57)+.08*cos(beat*.79-x*.67)+.12*sin(beat*3.14-x*.28)+.1*pulse;
          float bar=1.-step(h,floor(coords.y)/22.);
          float led=(1.-smoothstep(.31,.43,panel.x))*(1.-smoothstep(.26,.39,panel.y));
          vec3 color=mix(magenta,ice,smoothstep(.12,.47,v.y));
          color=mix(color,acid,smoothstep(h-.12,h,v.y));
          gl_FragColor=vec4(color*bar*(led+.045),gain*.77);
        #endif
      }`
  });
  const mat=surface(false);
  for(const [x,z,angle] of [[-3.98,0,Math.PI/2],[0,-3.98,0],[0,3.98,Math.PI]]) {
    const wall=new T.Mesh(new T.PlaneGeometry(7.85,2.79),mat);
    wall.position.set(cx+x,1.5,cz+z);
    wall.rotation.y=angle;
    wall.userData.noShadow=true;
    projection.add(wall);
  }
  const floor=new T.Mesh(new T.PlaneGeometry(7.95,7.95),surface(true));
  floor.position.set(cx,.006,cz);
  floor.rotation.x=-Math.PI/2;
  floor.userData.noShadow=true;
  projection.add(floor);
  return (time,amount)=>{
    projection.visible=amount>.05;
    uniforms.beat.value=time*122/60;
    uniforms.gain.value=amount;
  };
}
