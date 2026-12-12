import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildItem, disposeItem } from './garments.js';
import { glowTexture } from '../core/textures.js';
import { PRODUCTS } from '../config.js';
import { neon } from './materials.js';

// A touring window display. Every piece is the same pattern as on the shop floor.
const looks = [
  ['puffer','black'],['hoodie','bone'],['tee','black'],['coat','concrete'],
  ['trousers','bone'],['dress','white'],['bag','pink'],['sneaker','white'],['knit','black'],['cap','pink']
];
export class Campaign {
  constructor(parent, env) {
    this.env=env;
    this.stage = new T.Group();
    this.pivot = new T.Group();
    this.halo = new T.Group();
    this.base = new T.Group();
    this.stage.add(this.pivot,this.halo,this.base);
    parent.add(this.stage);
    const pink=neon(0xff087e,4.7);
    const shell=new T.MeshStandardMaterial({metalness:.8,roughness:.36,color:0x20232b});
    const edge=new T.MeshStandardMaterial({metalness:.96,roughness:.17,color:0xb0abb1});
    const arc=(r,thickness,mat,z,angle,length)=>{
      const part=new T.Mesh(new T.TorusGeometry(r,thickness,12,164,length),mat);
      part.position.z=z;
      part.rotation.z=angle;
      this.halo.add(part);
    };
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3-.13;
      arc(.582,.031,shell,-.026,a,2.073);
      arc(.583,.013,pink,.004,a,2.064);
      arc(.556,.0025,pink,.005,a+.026,2.006);
      arc(.626,.003,edge,-.015,a,.94);
    }
    const ticks=[];
    for(let i=0;i<120;i++) {
      if(i%40<2)continue;
      ticks.push(new T.BoxGeometry(.0025,i%5?.011:.022,.005).translate(0,.612,.005).rotateZ(i*Math.PI/60));
    }
    this.halo.add(new T.Mesh(mergeGeometries(ticks),neon(0xff4182,1.34)));
    const haze=new T.Mesh(new T.PlaneGeometry(3,3),new T.MeshBasicMaterial({map:glowTexture('radial'),
      transparent:true,color:0xff0080,opacity:1.04,depthWrite:false,blending:T.AdditiveBlending}));
    haze.position.z=-.12;
    this.halo.add(haze);
    for(const [r,h,y,m] of [[.62,.092,-.069,shell],[.64,.009,-.024,pink],[.635,.014,-.012,edge],[.619,.011,0,shell],[.55,.007,.008,pink],[.539,.008,.01,shell]]) {
      const part=new T.Mesh(new T.CylinderGeometry(r,r,h,120),m);
      part.position.y=y;
      this.base.add(part);
    }
    this.rim = new T.PointLight(0xff157e,11,5,1.8);
    this.key = new T.PointLight(0xd0e2ff,12,6,1.9);
    this.fill = new T.PointLight(0x9cff45,3.8,4,1.9);
    this.stage.add(this.rim,this.key,this.fill);
    this.show(0);
  }

  show(index) {
    this.index=(index+looks.length)%looks.length;
    const [id,key]=looks[this.index];
    const p=PRODUCTS[id];
    document.getElementById('look-count').textContent=String(this.index+1).padStart(2,'0');
    document.getElementById('look-id').textContent=p.category.split('/ ')[1];
    document.getElementById('look-title').textContent=p.name;
    if(this.piece) {
      this.pivot.remove(this.piece);
      disposeItem(this.piece);
    }
    const piece=this.piece=buildItem(id,key,id==='knit'?'worn':undefined,true);
    const bounds=new T.Box3().setFromObject(piece);
    const size=bounds.getSize(new T.Vector3());
    // Frame and center the geometry inside a one-metre display volume.
    const magnification=1/Math.max(size.y,size.x*.92,size.z);
    const center=bounds.getCenter(new T.Vector3());
    piece.position.sub(center).multiplyScalar(magnification);
    piece.scale.setScalar(magnification);
    this.pivot.add(piece);
    piece.traverse(o=>{
      if(!o.isMesh)return;
      o.material.envMap=this.env;
      o.material.envMapIntensity=key==='black'?.57:.47;
    });
    this.change=0;
  }

  fit(frameH,aspect,phone) {
    this.scale=frameH*(phone?Math.min(.353,aspect*.67):Math.min(.518,aspect*.38));
    this.stage.position.set(frameH*(phone?0:.235)*aspect,frameH*(phone?-.012:.032),0);
    this.stage.scale.setScalar(this.scale);
    this.halo.position.set(phone?0:.112,.02,-.40);
    this.base.position.y=-.688;
    this.rim.position.set(.56,.1,-.38);
    this.key.position.set(-.48,.65,.79);
    this.fill.position.set(-.59,.05,-.21);
    this.angle=phone?0:-.42;
  }

  update(time,dt,leave) {
    this.change=Math.min(1,this.change+dt*2.15);
    const ease=(1-this.change)**3;
    this.pivot.rotation.set((this.piece.userData.productId==='sneaker'?.36:.113)+Math.sin(time*.49)*.045,this.angle-.32+.27*Math.sin(time*.63)+ease*1.35,-.056+.038*Math.cos(time*.7),'YXZ');
    this.pivot.position.y=.019*Math.sin(time*1.43)+ease*.16+leave*1.9;
    this.pivot.scale.setScalar(1-ease*.23);
    this.halo.rotation.z=.055*time;
    this.halo.rotation.y=this.angle*.48;
    this.halo.position.y=.02+leave*1.96;
    this.base.position.y=-.688-leave*.62;
    this.rim.intensity=16*(1-leave);
    this.key.intensity=4.1*(1-leave);
    this.fill.intensity=1.5*(1-leave);
    this.stage.visible=leave<1;
  }
}
