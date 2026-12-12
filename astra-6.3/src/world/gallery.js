import * as T from 'three';
import { PALETTE } from '../config.js';
import { stencilTexture, ledWallTexture } from '../core/textures.js';
import { screenMaterial, neon } from './materials.js';

// Ceiling ribs, reveal lighting, runway and display furniture. Keep the floor
// footprint and mounting heights independent of the finish of each fixture.
export function gallery({root,M,box,glow,pipe,wash,decal,blockers}) {
  const {neonPink:pink,neonGreen:acid,neonCold:cold,steel,brushed,chrome,matteBlack:black}=M;
  const alloy=new T.MeshStandardMaterial({color:0xb6b8bf,metalness:.68,roughness:.36});
  const pale=neon(0xb7e6ff,.82);
  const stripes=new Map();
  function strip(mat,x,y,z,w,h,d,angle=0,yaw=0) {
    if(!stripes.has(mat)) stripes.set(mat,[]);
    const quat=new T.Quaternion().setFromEuler(new T.Euler(0,yaw,angle));
    stripes.get(mat).push(new T.Matrix4().compose(new T.Vector3(x,y,z),quat,new T.Vector3(w,h,d)));
  }
  function disk(mat,x,y,z,r,h) {
    const m=new T.Mesh(new T.CylinderGeometry(r,r,h,72),mat);
    m.position.set(x,y,z);
    m.userData.noShadow=!!mat.isMeshBasicMaterial;
    root.add(m);
    return m;
  }
  function ring(mat,r,tube,y) {
    const m=new T.Mesh(new T.TorusGeometry(r,tube,10,128),mat);
    m.position.set(0,y,-4.2);
    m.rotation.x=Math.PI/2;
    m.userData.noShadow=true;
    root.add(m);
  }
  for(const s of [-1,1]) {
    const color=s===-1?pink:acid;
    const hue=s===-1?PALETTE.pink:PALETTE.green;
    // A hollow box truss running along the shoulders of the room.
    for(const z of [-8,-5.7,-2.5,.7,3.9,7.1,10.3]) {
      const beam=(mat,x,y,length,height,depth)=>strip(mat,s*x,y,z,length,height,depth,-s*.59);
      beam(alloy,4.14,3.81,3.03,.32,.38);
      beam(black,4.07,3.696,3.03,.09,.392);
      beam(cold,4.02,3.643,2.7,.043,.19);
      beam(brushed,4.05,3.69,2.92,.025,.42);
      for(let j=0;j<13;j++) beam(steel,3.06+j*.18,4.59-j*.12,.065,.132,.401);
      strip(steel,s*6.6,2.93,z,2.8,.34,.38);
      strip(color,s*6.61,2.75,z,2.67,.04,.18);
      strip(alloy,s*5.36,2.92,z,.36,.53,.44);
      for(let j=0;j<3;j++)strip(black,s*5.36,2.81+j*.082,z,.27,.036,.45);
      strip(brushed,s*1.52,4.68,z,3.04,.22,.35);
      strip(pale,s*1.54,4.563,z,2.81,.023,.078);
    }
    strip(steel,s*5.36,3.16,0,.26,.45,21.98);
    strip(color,s*5.207,3.063,0,.039,.037,21.95);
    strip(steel,s*2.88,4.693,0,.19,.3,21.99);
    strip(cold,s*2.88,4.52,0,.04,.03,21.98);
    // Edge-lit fins stop before the mirror, shelving and fitting room.
    for(let i=0;i<15;i++){
      const z=-8.55+i*.83;
      strip(brushed,s*7.95,1.35,z,.082,2.58,.054);
      if(i%3===0)strip(color,s*7.9,1.34,z,.018,2.56,.024);
    }
    for(let i=0;i<4;i++)wash(4.1,4.2,hue,.32,s*7.88,1.47,-7.7+i*3.12,[0,-s*Math.PI/2,0],'radial');
    // Stainless inlays and recessed guidance lights, flush with the walking plane.
    strip(chrome,s*2.245,.001,3.65,.116,.002,14.4);
    strip(steel,s*2.151,.001,3.65,.029,.002,14.4);
    for(let j=0;j<18;j++) {
      const z=-3.07+.8*j;
      strip(j%4===0?color:pale,s*2.245,.003,z,.019,.002,.733);
      strip(alloy,s*2.05,.002,z,.104,.002,.023);
      if(j%4===0) for(let k=1;k<=5;k++)strip(alloy,s*2.045,.002,z+.054*k,.058,.002,.019);
    }
    // Turned fluted display columns.
    const x=3.4*s;
    blockers.push(disk(steel,x,.5,-.3,.277,.98));
    for(let i=0;i<40;i++) {
      const a=i*Math.PI/20;
      strip(alloy,x+.281*Math.sin(a),.51,-.3+.281*Math.cos(a),.018,.818,.026,0,a);
    }
    for(const [m,r,y,h] of [[brushed,.343,.039,.078],[color,.315,.09,.019],[color,.294,.936,.033],[brushed,.35,.97,.033],[alloy,.349,.996,.02]])disk(m,x,y,-.3,r,h);
    wash(2,2,hue,.58,x,.004,-.3,[-Math.PI/2,0,0],'radial');
    // Central island. The illuminated edge floats above two turbine-like legs.
    for(const z of [2.4,3.6]){
      strip(chrome,s*1.28,.701,z,.078,.109,.024);
      for(let k=0;k<4;k++) strip(black,s*(1.189-.038*k),.71,z,.019,.069,.024,-.41);
    }
    const leg=.872*s;
    disk(steel,leg,.37,3,.339,.646);
    for(let j=0;j<44;j++){
      const a=j*Math.PI/22;
      strip(brushed,leg+.34*Math.sin(a),.353,3+.34*Math.cos(a),.02,.58,.051,0,a);
    }
    disk(pink,leg,.081,3,.352,.018);
    disk(chrome,leg,.043,3,.397,.068);
    wash(2.2,2.2,PALETTE.pink,.6,leg,.006,3,[-Math.PI/2,0,0],'radial');
  }
  box(2.62,.117,1.202,alloy,0,.701,3,{blocker:true});
  box(2.64,.012,1.24,M.gloss,0,.766,3);
  glow(2.622,.014,1.207,acid,0,.663,3);
  box(2.48,.044,1.08,black,0,.622,3);
  decal(.69,.083,stencilTexture([{text:'R S    /    O B J E C T S     +     0 1',x:20,y:60,size:84,maxW:978,mono:true}],{h:128,color:'#141717'}),0,.717,3.604,[0,0,0]);
  // Raised runway, suspended circular luminaire and eclipse display.
  box(4.52,.234,1.62,steel,0,.117,-4.2,{blocker:true});
  glow(4.51,.049,1.63,pink,0,.182,-4.2);
  box(4.64,.069,1.74,alloy,0,.2655,-4.2);
  wash(6,2.5,PALETTE.pink,.48,0,.005,-3.39,[-Math.PI/2,0,0],'radial');
  for(const x of [-1.45,0,1.45]) disk(brushed,x,.298,-4.2,.49,.01);
  box(3.8,3.4,.28,steel,0,1.7,-5.35,{blocker:true});
  const led = new T.Mesh(new T.PlaneGeometry(3.758,3.37),screenMaterial(ledWallTexture(), {scroll:[0,0],gain:1.55,grid:[240,210],tear:.12}));
  led.position.set(0,1.7,-5.205);
  led.userData.noShadow=true;
  root.add(led);
  for(const s of [-1,1]){
    for(let j=0;j<5;j++)strip(j===1?pink:brushed,s*(1.93+.062*j),1.71,-5.34,.039,3.39,.31);
    pipe('y',1.64,.011,chrome,2.13*s,4.18,-4.2);
    for(const t of [-1,1]) pipe('y',1.64,.01,chrome,1.13*s,4.18,-4.2+1.81*t);
  }
  ring(brushed,2.13,.115,3.43);
  ring(pink,2.22,.036,3.385);
  ring(cold,2.115,.037,3.336);
  ring(pink,1.854,.024,3.397);
  ring(chrome,1.845,.038,3.441);
  wash(8,6,PALETTE.pink,.4,0,2.46,-5.17,[0,0,0],'radial');
  const fill=new T.PointLight(0xb3d6ff,22,10,1.9);
  fill.position.set(0,3.6,1.88);
  root.add(fill);
  for(const [material,instances] of stripes) {
    const parts=new T.InstancedMesh(new T.BoxGeometry(),material,instances.length);
    instances.forEach((transform,i)=>parts.setMatrixAt(i,transform));
    parts.userData.noShadow=true;
    root.add(parts);
  }
}
