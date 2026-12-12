import * as T from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';

// Stencil cut for the flagship. Counter shapes are through-cuts, so the
// illuminated street remains visible through the metal throughout the melt.
const glyphs = [
  [[0,0,0,100,47,100,58,89,58,56,48,47,58,0,36,0,28,40,22,40,22,0],
   [22,59,36,59,36,81,22,81]],
  [[0,0,13,100,51,100,64,0,41,0,39,19,24,19,22,0],
   [26,38,37,38,32,82]],
  [[0,100,21,100,25,36,33,100,52,100,60,36,64,100,85,100,74,0,49,0,42,49,36,0,11,0]],
  [[0,12,0,35,22,35,22,19,36,19,36,37,0,57,0,89,11,100,47,100,58,89,58,66,36,66,36,81,22,81,22,68,58,48,58,12,46,0,12,0]],
  [[0,11,0,89,11,100,49,100,60,89,60,11,49,0,11,0],[22,19,38,19,38,81,22,81]],
  [[0,11,0,100,22,100,22,19,37,19,37,100,59,100,59,11,48,0,11,0]],
  [[0,0,0,100,23,100,23,20,53,20,53,0]]
];
export function wordmark() {
  let offset=0;
  const shapes=glyphs.map(([outline,hole])=>{
    const points=arr=>Array.from({length:arr.length/2},(_,i)=>{
      const x=arr[2*i], y=arr[2*i+1];
      return new T.Vector2((x+offset+.126*y)/100,y/100);
    });
    const path=new T.Shape(points(outline));
    if(hole) path.holes.push(new T.Path(points(hole)));
    offset+=Math.max(...outline.filter((_,i)=>!(i%2)))+4;
    return path;
  });
  const g=new T.ExtrudeGeometry(shapes,{depth:.04,bevelEnabled:true,bevelThickness:.004,bevelSize:.002,bevelSegments:2});
  g.center();
  const result=new TessellateModifier(.052,10).modify(g);
  result.computeBoundingBox();
  return result;
}
