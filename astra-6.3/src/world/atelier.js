// Pattern construction. Angles start at the centre front. Each cut returns a
// surface sampler shared by the shell, binding, hardware, artwork and seams.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { maps } from '../core/assets.js';
import { PALETTE } from '../config.js';

const { sin, cos, abs, exp, PI, pow } = Math;
const tau = PI * 2;
const mix = T.MathUtils.lerp;
const ramp = (a,b,t) => T.MathUtils.smoothstep(t,a,b);
const bell = x => exp(-x*x);
const vector = (x,y,z) => new T.Vector3(x,y,z);
const geometry = new Map(), prints = new Map(), scans = new Map();

function cached(id, create) {
  if (!geometry.has(id)) {
    const g = create();
    g.userData.shared = true;
    geometry.set(id,g);
  }
  return geometry.get(id);
}

function spline(values,t) {
  const x = t * (values.length-1);
  const i = Math.min(values.length-2, Math.floor(x));
  const f = x-i;
  const b = values[i], c = values[i+1];
  const a = values[i-1] ?? b, d = values[i+2] ?? c;
  return b + .5*f*(c-a + f*(2*a-5*b+4*c-d + f*(3*(b-c)+d-a)));
}

// Rectangular fabric cut with true metre UVs. Close the shading seam while
// leaving UVs split and neck, wrist and hem edges open.
function sheet(fn,cols,rows,width,height,wrap=false) {
  const g = new T.PlaneGeometry(1,1,cols,rows);
  const { position:p, uv } = g.attributes;
  const color = new T.BufferAttribute(new Float32Array(p.count*3),3);
  for (let i=0;i<p.count;i++) {
    const u = (i%(cols+1))/cols, t = Math.floor(i/(cols+1))/rows;
    const point = fn(u,t);
    p.setXYZ(i,point.x,point.y,point.z);
    const v = point.ao ?? 1;
    color.setXYZ(i,v,v,v);
    uv.setXY(i,u*width,(1-t)*height);
  }
  g.setAttribute('color',color);
  g.computeVertexNormals();
  if (wrap) {
    for(let i=0;i<=rows;i++) {
      const a=i*(cols+1), b=a+cols, n=g.attributes.normal;
      const avg=vector().fromBufferAttribute(n,a).add(vector().fromBufferAttribute(n,b)).normalize();
      n.setXYZ(a,avg.x,avg.y,avg.z);
      n.setXYZ(b,avg.x,avg.y,avg.z);
    }
  }
  return g;
}

function fabric(type,color,shine=false) {
  const scale = {crepe:4.7,jersey:3.3,fleece:3.8,wool:2.9,boucle:2.9,denim:4.2}[type];
  if (!scans.has(type)) scans.set(type,maps(type,scale));
  const m = new T.MeshPhysicalMaterial({
    ...scans.get(type), color, side:T.DoubleSide, vertexColors:true,
    normalScale:new T.Vector2().setScalar(shine ? .45 : 1.55),
    sheen:shine?.36:.64, sheenColor:new T.Color(color).lerp(new T.Color(0xe4eaff),shine?.18:.12),
    sheenRoughness:shine?.34:.65, roughness:shine?.89:.96,
    clearcoat:shine?.14:0, clearcoatRoughness:.35, metalness:shine?.04:0,
  });
  // Recessed lining. The dye stays rich in the dark parts of the store.
  if (color === PALETTE.green || color === PALETTE.pink) {
    m.emissive.set(color);
    m.emissiveIntensity=.075;
  }
  // Dry textiles scatter light broadly, even at grazing angles. The scanned
  // roughness modulates the nap without turning fleece into patent leather.
  m.customProgramCacheKey = () => 'fabric-'+type+'-'+shine;
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor = mix(${shine ? '.19' : type==='crepe' ? '.46' : '.73'}, 1., roughnessFactor);`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        if (!gl_FrontFacing) diffuseColor.rgb *= .12;`)
      .replace('#include <opaque_fragment>',`
        outgoingLight *= mix(.23,1.,float(gl_FrontFacing)) * mix(.46,1.,vColor.r);
        #include <opaque_fragment>`);
  };
  return m;
}

// Screen ink and jacquard patches. All marks are drawn at print resolution,
// then projected onto the deformed cloth, including on the back of the piece.
export function artwork(style, light=false) {
  const id=style+light;
  if (prints.has(id)) return prints.get(id);
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=512;
  const g=canvas.getContext('2d');
  const ink=light?'#101112':'#f6f7ed';
  const type=(str,x,y,w,h,mono=false) => {
    g.save();
    g.font=mono?'bold 100px monospace':'1000 100px Helvetica Neue, Arial, sans-serif';
    g.translate(x,y);
    g.scale(w/g.measureText(str).width,h/73);
    g.fillText(str,0,0);
    g.restore();
  };
  const monogram=(x,y,r) => {
    g.save(); g.translate(x,y);g.transform(1,0,-.25,1,0,0);
    g.beginPath();g.ellipse(0,0,r*1.35,r,0,0,tau);
    g.lineWidth=r*.32;g.strokeStyle=g.fillStyle;g.stroke();
    g.beginPath();g.moveTo(-1.35*r,1.3*r);g.lineTo(1.35*r,-1.3*r);g.stroke();
    g.restore();
  };
  g.fillStyle=ink;
  if(style==='mark') monogram(512,256,166);
  if(style==='stamp') {
    type('RAWSOUL',22,299,980,240);
    type('INDUSTRIAL GARMENTS',34,404,492,41,true);
    type('SS26 / 001',692,404,302,41,true);
  }
  if(style==='race') {
    g.transform(1,0,-.18,1,45,0);
    type('RAWSOUL',52,321,912,266);
    for(const y of [355,388]) g.fillRect(54,y,590,11);
    type('SS — 26',678,411,270,58,true);
  }
  if(style==='back') {
    monogram(512,217,143);
    type('NO GOLD. NO GODS.',140,492,744,61);
    for(let i=0;i<6;i++) {
      const w=256-i*25;
      for(const x of [0,1024-w]) g.fillRect(x,116+i*37,w,16);
    }
  }
  if(style==='woven' || style==='flag' || style==='zip') {
    g.fillStyle=style==='flag'?'#b3ff09':'#0a0b0c';
    g.fillRect(0,0,1024,512);
    g.fillStyle=style==='flag'?'#141512':'#fafaf5';
    g.strokeStyle=g.fillStyle;g.setLineDash([12,11]);g.lineWidth=3;g.strokeRect(16,16,992,480);
    if(style==='zip') {
      type('RAWSOUL',56,397,901,288);
    } else {
      type('RAWSOUL',55,202,903,139);
      type('STORE 001   /   SS26',62,302,713,43,true);
      for(let x=64;x<776;x+=13)g.fillRect(x,345,2+Math.floor(x%10),91);
      type('Ø',813,435,137,156);
    }
  }
  if(style==='stripes') {
    for(let i=0;i<5;i++) g.fillRect(75+185*i,0,i===4?30:116,512);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  prints.set(id,map);
  return map;
}

const solid=(color,roughness=.74,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide});
const shade=(hex,k)=>new T.Color(hex).multiplyScalar(k).getHex();

// Soft insulation between pinched stitch channels. Compression concentrates
// at the inside elbow and cuff. The centre-front zip restricts the loft.
function loft(a,t,count,arm) {
  const phase=t*count;
  const wave = sin(PI*phase);
  const pillow=pow(abs(wave),.53);
  const pin=1-pillow;
  const gather = sin(52*a+3.7*phase+2.7*sin(a*7-t*18))*.47
    +sin(89*a-t*47+sin(23*a+phase))*.26 +sin(28*a+phase*6)*.36;
  const weight = arm ? .69 : .38+.62*ramp(0,.27,abs(sin(a)));
  return [(pillow-.62)*(arm?.025:.043)*weight+.0045*gather*(pin+.19),
    (.54+.46*pillow)*(1-.24*pin*abs(gather))];
}

function pattern(id,variant,detail) {
  const g=new T.Group();
  const worn=variant==='worn';
  const prefix=[id,worn?'fit':'rack',detail?'macro':'floor'].join('/');
  const geo=(name,build)=>cached(prefix+name,build);
  const add=(shape,mat,point) => {
    const obj=new T.Mesh(shape,mat);
    if(point) obj.position.copy(point);
    g.add(obj);
    return obj;
  };
  const shell=(name,sample,mat,w,h,n=112,rows=110) => {
    const cols=detail?n:Math.max(28,Math.round(n*.53));
    const steps=detail?rows:Math.max(8,Math.round(rows*.57));
    return add(geo(name,()=>sheet((u,t)=>sample((u-.5)*tau,t),cols,steps,w,h,true)),mat);
  };
  const line=(name,fn,r,mat,count=48,closed=false)=>{
    return add(geo(name,()=>{
      const points=Array.from({length:count+(closed?0:1)},(_,i)=>fn(i/count));
      return new T.TubeGeometry(new T.CatmullRomCurve3(points,closed),count,r,detail?7:4,closed);
    }),mat);
  };
  const seam=(name,fn,t,r,mat)=>line(name,u=>fn(tau*(u-.5),t),r,mat,detail?112:54,true);
  const patch=(name,fn,mat,cols=26,rows=14,w=1,h=1)=>{
    if (typeof mat==='string') {
      const map=artwork(mat,light);
      mat=new T.MeshStandardMaterial({map,color:0xbdbdbd,roughness:.81,alphaTest:.32,side:T.DoubleSide,
        polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1});
    }
    const p=add(geo(name,()=>sheet(fn,cols,rows,w,h)),mat);
    p.userData.noShadow=true;
    return p;
  };
  const rect=(name,fn,mat,a,b,t0,t1,lift=.003,cols=28,rows=16) =>
    patch(name,(u,t)=>fn(mix(a,b,u),mix(t0,t1,t),lift),mat,cols,rows);
  const block=(name,w,h,d,r,mat,p)=>add(geo(name,()=>new RoundedBoxGeometry(w,h,d,2,r)),mat,p);
  const metal=solid(0xc2cbd0,.22,.93), tape=solid(0x0d1014,.68), rubber=solid(0x06080a,.87);
  let light=false;
  const stud=(name,p,r=.006,mat=metal)=>add(geo(name,()=>new T.CylinderGeometry(r,r,.004,16).rotateX(PI/2)),mat,p);
  const zip=(name,fn,width,bright=false)=>{
    const at=(t,x=0,z=0)=>fn(t).add(vector(x,0,z));
    patch(name+'tape',(u,t)=>at(t,(u-.5)*width),tape,2,64);
    for(const s of [-1,1]) line(name+'welt'+s,t=>at(t,s*width*.43,.001),.0014,rubber,52);
    if(detail) {
      const n=Math.max(14,Math.floor(at(0).distanceTo(at(1))/.0041));
      const teeth=geo(name+'teeth',()=>mergeGeometries(Array.from({length:n},(_,i)=>{
        const p=at(i/n,(i%2-.5)*.002,.0016);
        return new T.BoxGeometry(.005,.002,.0015).translate(p.x,p.y,p.z);
      })));
      add(teeth,metal);
    } else line(name+'core',t=>at(t,0,.001),.0017,metal);
    const start=at(.054,0,.006);
    block(name+'slide',.014,.021,.009,.002,metal,start);
    const length=bright?.095:.057;
    const tail=(u,t)=>start.clone().add(vector((u-.5)*(bright?.021:.012)+t*.01,-length*t,.009+sin(PI*t)*.008+t*(bright?.048:.013)));
    patch(name+'pull',(u,t)=>tail(1-t,u),bright?'flag':'zip',18,3);
  };
  return {g,geo,add,shell,line,seam,patch,rect,block,stud,zip,metal,tape,rubber,setLight(v){light=v;}};
}

export function tailored(id,key,hex,variant,detail=false) {
  const kit=pattern(id,variant,detail);
  const {g,geo,add,shell,line,seam,patch,rect,block,stud,zip,metal,tape,rubber}=kit;
  const worn=variant==='worn';
  const puffer=id==='puffer', coat=id==='coat', tee=id==='tee', dress=id==='dress',
    hoodie=id==='hoodie', knit=id==='knit', pants=id==='trousers';
  const light=['bone','white','green','concrete'].includes(key);
  kit.setLight(light);
  const cloth=puffer||dress?'crepe':coat?'wool':tee?'jersey':knit?'boucle':pants?'denim':'fleece';
  const hue=key==='black'?(puffer?0x202329:0x191b1d):hex;
  const mat=fabric(cloth,hue,puffer);
  const panel=fabric(cloth,shade(hue,.56),puffer);
  const thread=solid(shade(hue,.45));
  const accent=key==='black'?PALETTE.green:light&&key!=='green'?PALETTE.pink:0x0b0d0e;
  const cord=solid(accent);
  const contrast=solid(light?0x171719:0xd9dcd4);
  const top=worn?(pants?.98:1.51):0;
  const len=coat?1.26:dress?1.34:puffer?.66:tee?.735:hoodie?.72:.686;
  const W=(worn?1:1.14)*(dress?.22:coat?.292:puffer?.306:tee?.267:.285);
  const D=(worn||detail?1:.66)*(puffer?.21:coat?.163:dress?.13:.158);
  const relief=(a,t,scale,phase=0)=>{
    const b=a+phase;
    const grain=sin(b*17+t*11+1.6*sin(b*5-t*5))*.23+sin(b*39-t*23+3*sin(b*4+t*8))*.105;
    const crease=sin(b*8+t*4+sin(b*4+t*9)*.74)+sin(b*13-t*5+sin(b*2)*2)*.51;
    const pinch=sin(43*t+abs(sin(b))*9+sin(12*t+b*3)*2)*bell((t-.36)/.17)*abs(sin(b));
    const waist=sin(t*60-11*sin(2*b)+1.2*sin(22*t+5*b))*bell((t-.85)/.115);
    return scale*(crease*(.14+.62*t)+grain+pinch*.76+waist*.63);
  };

  if(pants) {
    const depth=detail||worn?.128:.079;
    const waist=(a,t,lift=0)=>vector((.197+t*.03+lift)*sin(a),top-.264*t,
      (.9*depth+lift+.005*sin(15*a+4*t))*cos(a));
    shell('hip',waist,mat,1.12,.264,100,36);
    shell('waist',(a,t)=>waist(a,t*.18,.005),panel,1.15,.048,100,12);
    for(const t of [.009,.174]) seam('belt'+t,waist,t,.0022,thread);
    for(let i=-3;i<=3;i++) if(i) rect('loop'+i,waist,panel,i*.83-.047,i*.83+.047,0,.222,.011,4,8);
    stud('snap',waist(.05,.085,.011),.009);
    line('fly',t=>waist(.04,t*.86,.004),.003,thread);
    for(const side of [-1,1]) {
      const leg=(a,t,lift=0)=>{
        const depthFold=relief(a,t,.011,side)+.011*sin(t*39+cos(a+6*t)*5)*bell((t-.85)/.12);
        const k=depthFold+lift;
        const p=vector(side*(.106+(worn?.02:.065)*ramp(.02,.93,t))+(.113+k+.009*t)*sin(a),top-.205-t*(worn?.733:.878)+.007*t*sin(7*a),
          (depth+k)*cos(a)+.019*sin(t*PI));
        p.ao=.85+Math.min(.15,depthFold*11);
        return p;
      };
      shell('leg'+side,leg,mat,.78,.85);
      seam('hem'+side,leg,.997,.004,thread);
      line('crease'+side,t=>leg(side*1.51,t,.001),.0025,thread);
      const pocket=(u,t)=>leg(side*(.19+(side===1?u:1-u)*1.24),.186+t*.263,.007+.02*sin(u*PI)*sin(t*PI)+.008*abs(sin(u*2*PI)));
      patch('pocket'+side,pocket,panel,28,21,.19,.22);
      rect('flap'+side,leg,panel,side<0?-1.46:.16,side<0?-.16:1.46,.17,.237,.026);
      stud('snap',leg(side*.47,.207,.03));
      rect('cargoLabel'+side,leg,'woven',side*.35,side*1.09,.34,.396,.033);
      line('welt'+side,t=>leg(side*(.53+t*.67),.11-t*.094,.005),.005,tape);
      for(let i=0;i<2;i++) seam('bind'+side+i,leg,.92+i*.042,.003,thread);
    }
    return g;
  }

  const body=(a,t,lift=0)=>{
    const s=sin(a), c=cos(a);
    const shoulder=ramp(0,coat?.082:puffer?.215:dress?.096:.134,t);
    const base=dress?spline([.72,.92,.72,.865,.93,1.03,1.24],t):
      coat?spline([.91,.89,.83,.88,.95,1.04,1.10],t):
      spline([.92,.995,1,.97,.99,.982,puffer?.83:hoodie?.875:.976],t);
    const width=mix((puffer?.128:.102)/W,base,shoulder);
    const depth=mix(.53,puffer?1: .99, ramp(0,.235,t))*(dress?base:1);
    const [quilt,cavity]=puffer?loft(a,t,5,false):[0,1];
    const fold=relief(a,t,puffer?.005:dress?.009:coat?.009:.011);
    const drape=dress?.012*ramp(.28,.92,t)*sin(11*a+.73*sin(t*5+a*3)):0;
    const k=lift+fold+quilt+drape;
    const dip=(puffer?.012:tee?.059:dress?.10:.042)*Math.max(0,c)**2*exp(-t*18);
    const hem=sin(4*a+1.73)*.011+sin(9*a+.54)*.004;
    const y=top-t*len-dip-.03*abs(s)*shoulder*(1-t)**3+hem*t*t
      + (puffer?.034*(1-cos(a*2))*.5*sin(PI*t)+.006*sin(6*a+t*10)*sin(PI*t):.008*cos(4*a+9*t)*sin(t*PI));
    const p=vector((W*width+k)*s,y,(D*depth+k)*c*(1+.29*s*s));
    p.ao=cavity*(.91+Math.min(.09,fold*12))*(1-.48*bell((abs(s)-1)/.13)*bell((t-.32)/.21));
    return p;
  };
  shell('body',body,mat,4.84*W,len,detail?176:114,puffer?155:118);
  if(dress) {
    // Remove the faces inside each armscye and bind the exposed openings.
    const bodice=g.children[0].geometry;
    if(!bodice.userData.cut) {
      const uv=bodice.attributes.uv,idx=bodice.index.array,faces=[];
      for(let i=0;i<idx.length;i+=3) {
        const a=tau*((uv.getX(idx[i])+uv.getX(idx[i+1])+uv.getX(idx[i+2]))/(3*4.84*W)-.5);
        const t=1-(uv.getY(idx[i])+uv.getY(idx[i+1])+uv.getY(idx[i+2]))/(3*len);
        if(((abs(a)-PI/2)/.485)**2+((t-.112)/.078)**2>1)faces.push(idx[i],idx[i+1],idx[i+2]);
      }
      bodice.setIndex(faces);
      bodice.userData.cut=true;
    }
    for(const s of [-1,1])line('binding'+s,u=>body(s*PI/2+.485*cos(tau*u),.112+.078*sin(tau*u)),.006,thread,90,true);
  }
  seam('edge',body,1,.004,thread);
  seam('lockstitch',body,.977,.0012,thread);
  for(const s of [-1,1]) line('side'+s,t=>body(s*1.55,dress?.194+t*.806:.14+t*.86,.002),.002,thread);
  if(hoodie||knit||puffer) {
    const rib=(a,t)=>body(a,1-(1-t)*(puffer?.036:.095),.005+.0015*sin(a*125));
    shell('rib',rib,puffer?panel:mat,W*5,.07,detail?288:108,12);
    seam('ribbed',rib,0,.002,thread);
  }
  if(!dress) for(const side of [-1,1]) {
    const sleeve=(a,t,lift=0)=>{
      const x=sin(a), z=cos(a);
      const start=(worn?.163:.19)+(puffer?.01:0);
      const end=(worn?.305:tee?.422:coat?.394:.442)+(puffer?.033:0);
      const length=tee?.346:coat?.723:puffer?.682:.747;
      const axis=mix(start,end,pow(t,.76)) + (tee?.025:coat?.049:.058)*sin(t*PI);
      const fullness=(puffer?.118:tee?.116:coat?.087:.098)*(worn?1:1.08);
      const size=spline([.225,puffer?1.06:.94,1,.95,.93,.91,.85,tee?.92:.65],t);
      const [loftR,ao]=puffer?loft(a,t,5,true):[0,1];
      const elbow=bell((t-.63)/.185);
      const pinch=sin(41*t+4.4*sin(a+7*t)+2*cos(3*a+t*9))*.011*elbow;
      const tension=sin(66*t+2.1*sin(3*a+5*t)+cos(a*7))*.008*bell((t-.866)/.082);
      const crease=sin(a*9+2.6*sin(9*t+side))*sin(a*5+11*t)*.005+sin(39*a+8*t)*.0015;
      const k=lift+loftR+(pinch+tension)*(tee?.08:coat?.3:1)+crease*(tee?.39:.84);
      const p=vector(side*axis+(size*fullness+k)*x,
        top-(puffer?.049:.072)-(length-(puffer?.012:.036))*t+side*x*fullness*(tee?.24-.36*(1-t)**3:.095-.28*(1-t)**3)-.012*cos(a*3+9*t)*sin(PI*t),
        (size*fullness*(detail||worn?.966:.64)+k)*z + (tee?0:.063*t*t-.024*sin(PI*t)));
      p.ao=ao*(.91+.09*x*side)*(.9+Math.min(.1,(pinch+tension)*12));
      return p;
    };
    shell('arm'+side,sleeve,mat,.665,.69,108,puffer?131:99);
    const cuff=(a,t)=>sleeve(a,1-(1-t)*(tee?.053:.083),.005+(coat||tee?0:.0015*cos(68*a)));
    shell('cuff'+side,cuff,puffer?panel:mat,.5,.064,148,12);
    seam('turn'+side,cuff,0,.002,thread);
    seam('wrist'+side,cuff,1,.004,thread);
    line('sleeveSeam'+side,t=>sleeve(side*1.85,t,.0015),.002,thread);
    if(puffer) {
      for(let i=1;i<5;i++) seam('armBaffle'+side+i,sleeve,i/5,.0017,thread);
      rect('reflector'+side,sleeve,contrast,side*.45,side*2.35,.381,.392,.004);
      if(side===1) {
        rect('pouch',sleeve,tape,.26,1.73,.405,.607,.011);
        rect('armPrint',sleeve,'flag',.48,1.51,.445,.529,.014);
        line('pen',t=>sleeve(.28,.4+.208*t,.013),.004,metal);
      } else rect('armCode',sleeve,'stripes',-1.6,-.52,.46,.54,.004);
      rect('tighten'+side,sleeve,tape,-1.14,1.22,.91,.961,.012,24,5);
      block('snapBand',.033,.025,.008,.003,rubber,sleeve(0,.933,.016));
    }
    if((hoodie||tee)&&side>0) rect('sleeveTag'+side,sleeve,'flag',-.45,.65,.722,tee?.877:.813,.006);
    if(coat) for(let j=0;j<3;j++) stud('button',sleeve(side*.52,.817+.035*j,.005),.007);
  }

  if(puffer) {
    // Tall padded collar with a dipped throat and a folded-in lining.
    const neck=(a,t,lift=0)=>{
      const r=sin(t*PI)*.016+.006*cos(6*a+4*t)+lift;
      const p=vector((.134+.015*t+r)*sin(a),top+.116-t*.185-.056*Math.max(0,cos(a))**4+.011*sin(3*a),
        (.13+r)*cos(a)-.01);
      p.ao=.72+.27*sin(t*PI);
      return p;
    };
    shell('funnel',neck,mat,.902,.186,128,45);
    shell('liner',(a,t)=>neck(a,t,-.012),panel,.78,.19,80,23);
    seam('collar',neck,.006,.008,tape);
    seam('collarRow',neck,.10,.0015,thread);
    rect('neckPatch',neck,'stripes',.48,.93,.32,.49,.004);
    for(let i=1;i<5;i++) seam('baffle'+i,body,i/5,.0013,thread);
    // Contrast shoulder yoke, split reflective piping and front storm zip.
    rect('yoke',body,panel,-PI,PI,0,.197,.004,154,38,1.52,.144);
    seam('yokeTrim',(a,t)=>body(a,t,.005),.197,.0028,contrast);
    zip('centre',t=>{
      if(t<.095) return neck(0,t/.095*.46,.017);
      return body(0,(t-.095)/.905,.013);
    },.031,true);
    for(const side of [-1,1]) {
      zip('pocket'+side,t=>body(side*(.72-.374*t),.55+.311*t,.008),.018);
      line('binding'+side,t=>body(side*(.88+.23*t),.2+t*.78,.002),.002,thread);
    }
    rect('chest',body,'stamp',.176,.762,.25,.362,.005);
    rect('soul',body,'mark',-.745,-.193,.218,.377,.004);
    rect('waistlabel',body,'woven',.62,1.022,.817,.91,.006);
    rect('rear',body,'back',PI-.866,PI+.866,.219,.696,.006,74,78);
  } else if(hoodie) {
    const hood=(a,t,lift=0)=>{
      const front=Math.max(0,cos(a));
      const radius=.105+.062*sin(t*PI*.85)+lift+.008*sin(6*a+5*t);
      const p=vector((radius-.035*front*t)*sin(a)+.017*t,top-.034+.209*t-front**1.3*(.016+.217*t)+.011*t*sin(3*a-.45),
        (.13+.056*sin(t*PI)+.04*t+lift)*cos(a)-.023*t+.008*sin(4*a+7*t));
      p.ao=.66+.29*t;
      return p;
    };
    shell('hood',(a,t)=>hood(-a,t),mat,.94,.33,128,65);
    // Turn the facing back inside and sink a woven label below the neck.
    shell('hoodLining',(a,t)=>hood(-a,t,-.008),panel,.89,.31,90,35);
    rect('sizeTag',hood,'woven',PI+.31,PI-.31,.36,.53,-.011);
    seam('hoodFacing',hood,1,.011,panelEdge());
    seam('channel',hood,.925,.002,thread);
    line('hoodSpine',t=>hood(PI,t,.002),.002,thread);
    function panelEdge(){return solid(shade(hue,.68));}
    const pouch=(u,t)=>body((u-.5)*(1.02+.56*ramp(.02,.58,t)),.60+.286*t,.006+.012*sin(PI*u)*sin(t*PI));
    patch('muff',pouch,panel,51,29,.37,.229);
    for(const side of [-1,1]) {
      line('pocketSeam'+side,t=>pouch(side<0?0:1,t),.004,thread);
      const start=body(side*.175,.135,.01);
      add(geo('eye',()=>new T.TorusGeometry(.007,.0019,8,20)),metal,start);
      const tie=t=>start.clone().add(vector(.014*sin(4*t+side)*t,-t*(.181+side*.012),.027*sin(t*2.5)+.031*t));
      line('cord'+side,tie,.0032,cord);
      block('tip',.007,.027,.008,.003,metal,tie(1));
    }
    rect('print',body,'race',-.782,.782,.443,.565,.004,64,18);
    rect('tag',body,'woven',.31,.662,.781,.845,.026);
    rect('rear',body,'back',PI-.953,PI+.953,.252,.704,.006,76,45);
  } else if(coat) {
    for(const side of [-1,1]) {
      const lapel=(u,t)=>{
        if(side<0)u=1-u;
        const width=spline([.24,.39,.33,.46,.35,.23,.18,.01],t);
        return body(side*(.42*(1-t)+u*width),.025+.428*t,.006+.026*sin(PI*u)+.009*u);
      };
      patch('lapel'+side,lapel,panel,26,52,.175,.458);
      line('roll'+side,t=>lapel(side===1?1:0,t),.003,thread);
      rect('flap'+side,body,panel,side<0?-1.13:.35,side<0?-.35:1.13,.554,.611,.008);
      line('flapEdge'+side,t=>body(side*(.35+.78*t),.611,.008),.002,thread);
    }
    line('opening',t=>body(-.08,.42+t*.58,.004),.003,thread);
    for(let j=0;j<3;j++) stud('horn',body(.08,.423+j*.111,.007),.013);
    rect('breast',body,'woven',.641,1.085,.211,.25,.005);
    seam('neck',body,0,.01,thread);
  } else {
    seam('neck',body,0,tee||knit?.012:.004,thread);
    if(dress) {
      for(const side of [-1,1]) line('dart'+side,t=>body(side*(.64+.135*sin(t*PI)),.033+.636*t,.002),.002,thread);
      cord.emissive.set(accent); cord.emissiveIntensity=.48;
      line('live',t=>body(.384+.11*sin(t*PI*2),t,.002),.003,cord,112);
    } else {
      rect('necklabel',body,'woven',PI+.44,PI-.44,.055,.119,-.006);
      rect('front',body,tee?'race':'mark',tee?-1.026:.275,tee?1.026:.86,.292,tee?.489:.438,.005,60,24);
      rect('tab',body,'flag',.651,1.044,.881,.944,.011);
      rect('back',body,'back',PI-.98,PI+.98,.226,.721,.006,74,55);
    }
  }
  return g;
}
