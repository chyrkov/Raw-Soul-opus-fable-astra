import * as THREE from 'three';
import { tailored, artwork } from './atelier.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PRODUCTS, COLORS, PALETTE } from '../config.js';
import { maps } from '../core/assets.js';
import { hangTagTexture } from '../core/textures.js';
import { scaleUv } from './materials.js';

// ---------- materials -------------------------------------------------------

const isNeon = (key) => key === 'pink' || key === 'green';
const isLight = (key) => key === 'white' || key === 'bone' || key === 'green';

// weave scans are shared between every garment that uses them
const weaveCache = {};
const weave = (kind, rep) => (weaveCache[kind + rep] ??= maps(kind, rep));

// kind → [texture repeats per metre, roughness, sheen, weave depth]
const CLOTH = {
  fleece: [3.2, 1.0, 0.9, 1.0],
  jersey: [4.5, 1.0, 0.5, 0.7],
  wool: [3.5, 1.0, 1.0, 1.1],
  denim: [5.0, 0.95, 0.35, 0.9],
  crepe: [5.0, 0.62, 0.8, 0.5],
  boucle: [2.6, 1.0, 1.0, 1.6],
};

function fabric(kind, hex, { neon = false, side = THREE.FrontSide, rough, tube = false } = {}) {
  if (tube) side = THREE.DoubleSide;
  const [rep, r, sheen, depth] = CLOTH[kind];
  const c = new THREE.Color(hex);
  const m = new THREE.MeshPhysicalMaterial({
    color: hex,
    roughness: rough ?? r,
    metalness: 0,
    ...weave(kind, rep),
    normalScale: new THREE.Vector2(depth, depth),
    sheen,
    sheenRoughness: 0.55,
    sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.18),
    side,
  });
  // the toxic colours get a little self-glow so they read as "toxic" in shade
  if (neon) {
    m.emissive.set(hex);
    m.emissiveIntensity = 0.14;
  }
  if (tube) {
    // cloth tubes: vertex colour carries the shadow in each fold, and the inside of the garment is dim
    m.vertexColors = true;
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb *= 0.28;');
    };
    m.customProgramCacheKey = () => 'cloth-tube';
  }
  return m;
}

function leather(hex, { neon = false, rough = 0.5, coat = 0.5 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: hex, roughness: rough, ...weave('leather', 6), normalScale: new THREE.Vector2(0.7, 0.7),
    clearcoat: coat, clearcoatRoughness: 0.35,
  });
  if (neon) {
    m.emissive.set(hex);
    m.emissiveIntensity = 0.12;
  }
  return m;
}

const plain = (hex, rough = 0.5, extra = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, ...extra });
const chrome = () => new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.16 });

function shade(hex, f) {
  return new THREE.Color(hex).multiplyScalar(f).getHex();
}

/** Contrast accent for a given garment colour. */
function accentFor(key) {
  if (key === 'black') return PALETTE.green;
  if (key === 'concrete' || key === 'white') return PALETTE.pink;
  return 0x0a0a0a;
}

// ---------- geometry helpers ------------------------------------------------

// Geometry depends only on the product, never on its colour, so it is built once.
const geoCache = new Map();
function cached(key, build) {
  let g = geoCache.get(key);
  if (!g) {
    g = build();
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

const sstep = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Body of revolution with cloth folds; the seam of the lathe is turned to the back. */
function lathe(key, profile, zScale, { folds = 0.007, seed = 0, smooth = true } = {}) {
  return cached(key, () => {
    let pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
    if (smooth) pts = new THREE.SplineCurve(pts).getPoints(36).map((v) => v.set(Math.max(v.x, 0.001), v.y));
    const geo = new THREE.LatheGeometry(pts, 64);
    geo.rotateY(Math.PI);
    const ys = profile.map(([, y]) => y);
    const top = Math.max(...ys);
    const bottom = Math.min(...ys);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 0.01) continue;
      const a = Math.atan2(z, x);
      const t = sstep(top, bottom, y);
      const d = folds * (0.2 + 0.8 * t) * (Math.sin(a * 9 + y * 6 + seed) * 0.6 + Math.sin(a * 17 - y * 11 + seed) * 0.4);
      p.setXYZ(i, x + (x / r) * d, y, (z + (z / r) * d) * zScale);
    }
    geo.computeVertexNormals();
    return scaleUv(geo, 1.3, top - bottom);
  });
}

const part = (key, build) => cached(key, build);
const capsule = (r, len) => part(`cap${r}|${len}`, () => scaleUv(new THREE.CapsuleGeometry(r, len, 8, 20), r * 6.3, len + r * 2));
const rbox = (w, h, d, seg, r) => part(`rb${w}|${h}|${d}|${r}`, () => scaleUv(new RoundedBoxGeometry(w, h, d, seg, r), Math.max(w, d), Math.max(h, d)));
const box = (w, h, d) => part(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
const sphere = (r, ws = 24, hs = 16) => part(`s${r}|${ws}`, () => scaleUv(new THREE.SphereGeometry(r, ws, hs), r * 6.3, r * 3.1));
const cyl = (rt, rb, h, seg = 12, open = false) => part(`c${rt}|${rb}|${h}|${seg}|${open}`, () => scaleUv(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), rt * 6.3, h));
const torus = (R, r, a, b, arc = Math.PI * 2) => part(`t${R}|${r}|${a}|${b}|${arc}`, () => scaleUv(new THREE.TorusGeometry(R, r, a, b, arc), R * 6.3, r * 6.3));

// Catmull-Rom through an array of numbers; f runs 0 … n-1.
const cr = (arr, f) => {
  const n = arr.length - 1;
  const i = Math.min(Math.floor(f), n - 1);
  const t = f - i;
  const p0 = arr[Math.max(i - 1, 0)];
  const p1 = arr[i];
  const p2 = arr[i + 1];
  const p3 = arr[Math.min(i + 2, n)];
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
};

/** Swing tag on a thread. */
function swingTag(x, y, z) {
  const g = new THREE.Group();
  const card = mesh(part('tag', () => new THREE.PlaneGeometry(0.045, 0.09)), new THREE.MeshStandardMaterial({ map: hangTagTexture(), roughness: 0.6, side: THREE.DoubleSide }), 0, -0.1, 0);
  const thread = mesh(cyl(0.0012, 0.0012, 0.07, 5), plain(0xe8e8e0, 0.8), 0, -0.03, 0);
  g.add(card, thread);
  g.position.set(x, y, z);
  g.rotation.set(0.05, 0.3, 0.12);
  return g;
}

function sneakerWorn(key, hex) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const one = shoe(hex, key);
    one.rotation.y = -Math.PI / 2 - s * 0.08; // toes forward, slightly turned out
    one.position.set(s * 0.1, 0, 0.04);
    g.add(one);
  }
  return g;
}

function capWorn(key, hex) {
  const g = cap(key, hex);
  g.scale.setScalar(1.12);
  g.position.set(0, 1.71, 0.005);
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

function bagWorn(key, hex) {
  const g = bag(key, hex);
  g.rotation.y = Math.PI / 2; // carried side-on in the right hand
  g.position.set(0.36, 0.42, 0.02);
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

// ---------- display items (origin at bottom centre) -------------------------

function bag(key, hex) {
  const g = new THREE.Group();
  const body = leather(hex, { neon: isNeon(key), rough: 0.42, coat: 0.7 });
  const flap = leather(shade(hex, 0.82), { neon: isNeon(key), rough: 0.38, coat: 0.8 });
  const steel = chrome();
  g.add(mesh(rbox(0.4, 0.27, 0.15, 4, 0.03), body, 0, 0.135, 0));
  g.add(mesh(rbox(0.412, 0.13, 0.162, 4, 0.03), flap, 0, 0.21, 0));
  g.add(mesh(torus(0.11, 0.012, 10, 32, Math.PI), steel, 0, 0.268, 0)); // top handle
  for (const s of [-1, 1]) g.add(mesh(cyl(0.016, 0.016, 0.012, 14), steel, s * 0.11, 0.272, 0)); // handle mounts
  g.add(mesh(rbox(0.06, 0.04, 0.022, 2, 0.006), steel, 0, 0.15, 0.086)); // clasp
  // contrast edge paint + feet
  const edge = plain(accentFor(key), 0.4);
  g.add(mesh(box(0.39, 0.004, 0.156), edge, 0, 0.147, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(sphere(0.008, 10, 8), steel, sx * 0.16, 0.004, sz * 0.05));
  for(const s of [-1,1]) {
    const rail = mesh(rbox(.038,.235,.011,2,.003),leather(shade(hex,.5)),s*.137,.139,.081);
    g.add(rail);
    for(const y of [.062,.215]) g.add(mesh(rbox(.044,.018,.009,2,.003),steel,s*.137,y,.088));
  }
  g.add(mesh(part('caseInk',()=>new THREE.PlaneGeometry(.105,.047)),new THREE.MeshStandardMaterial({map:artwork('stamp',isLight(key)),alphaTest:.3}),0,.217,.082));
  for (const sign of [-1,1]) {
    const welt = mesh(part('welt',()=>new THREE.TorusGeometry(.064,.002,6,40)),body,sign*.199,.126,0);
    welt.rotation.y=Math.PI/2;
    welt.scale.y=1.5;
    g.add(welt);
  }
  return g;
}

// Sneaker: a last-shaped upper, lofted heel → toe, with stitched overlay panels,
// a real ankle opening, crossed laces and a moulded, stacked sole with toe spring.
const SHOE = { x0: -0.155, x1: 0.16, y0: 0.078 };
const shoeWidth = (u) =>
  Math.max(0.0015, 0.052 * (0.8 + 0.2 * sstep(0, 0.62, u)) *
    Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.7) / 0.3), 2.3))) *
    Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (0.12 - u) / 0.12), 2))));
const shoeTop = (u) => cr([0.15, 0.2, 0.206, 0.19, 0.152, 0.124, 0.108, 0.094, 0.078], u * 8);
/** Toe spring + a little heel rocker: how much the shoe lifts off the ground at x. */
const shoeLift = (x) => 0.85 * Math.pow(Math.max(0, x - 0.045), 2) + 0.5 * Math.pow(Math.max(0, -0.11 - x), 2);
const HALF = Math.PI / 2;
const _su = new THREE.Vector3();
const _sa = new THREE.Vector3();

/** Point on the upper. u: heel → toe, a: 0 (outside edge) … π (inside edge), off: metres out along the normal. */
function shoePoint(u, a, off, out) {
  const raw = (uu, aa, o) => {
    const w = shoeWidth(uu);
    const x = SHOE.x0 + (SHOE.x1 - SHOE.x0) * uu;
    return o.set(x, SHOE.y0 + (shoeTop(uu) - SHOE.y0) * Math.pow(Math.max(Math.sin(aa), 0), 0.72) + shoeLift(x), w * Math.cos(aa) * (1 + 0.1 * Math.sin(aa)));
  };
  raw(u, a, out);
  if (off) {
    raw(Math.min(u + 0.01, 1), a, _su).sub(raw(Math.max(u - 0.01, 0), a, _sa));
    const du = _su.clone();
    raw(u, Math.min(a + 0.02, Math.PI), _su).sub(raw(u, Math.max(a - 0.02, 0), _sa));
    const n = du.cross(_su).normalize();
    // outward = away from the shoe's centreline
    if (n.y * 1 + n.z * out.z < 0) n.negate();
    out.addScaledVector(n, off);
  }
  return out;
}

/** A panel of the upper: a (u, a) rectangle lifted `off` metres, optionally with a hole cut out. */
function shoePatch(key, u0, u1, a0, a1, off, { nu = 36, na = 22, hole } = {}) {
  return cached(key, () => {
    const pos = [];
    const uv = [];
    const idx = [];
    const v = new THREE.Vector3();
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= na; j++) {
        const u = u0 + ((u1 - u0) * i) / nu;
        const a = a0 + ((a1 - a0) * j) / na;
        shoePoint(u, a, off, v);
        pos.push(v.x, v.y, v.z);
        uv.push(u * 0.32, (a / Math.PI) * 0.2);
      }
    }
    const W = na + 1;
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < na; j++) {
        if (hole) {
          const u = u0 + ((u1 - u0) * (i + 0.5)) / nu;
          const a = a0 + ((a1 - a0) * (j + 0.5)) / na;
          if (hole(u, a)) continue;
        }
        const p = i * W + j;
        const q = p + W;
        idx.push(p, q, p + 1, q, q + 1, p + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // outward-facing winding: test a vertex near the top of the patch
    const k = Math.floor(nu * 0.8) * W + Math.round(na / 2);
    const nrm = geo.attributes.normal;
    const p = geo.attributes.position;
    if (nrm.getY(k) + nrm.getZ(k) * Math.sign(p.getZ(k) || 1) * 0.5 < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      geo.setIndex(idx);
      geo.computeVertexNormals();
    }
    return geo;
  });
}

// the ankle opening, in (u, a) space
const OPEN = { u: 0.215, ru: 0.118, ra: 0.82 };
const inOpening = (u, a) => Math.pow((u - OPEN.u) / OPEN.ru, 2) + Math.pow((a - HALF) / OPEN.ra, 2) < 1;

/** Footprint-shaped slab: `grow` widens it past the upper, `depth` is its thickness. */
function soleGeo(grow, depth, bevel) {
  return cached(`sole${grow}|${depth}`, () => {
    const pts = [];
    const N = 48;
    for (let i = 0; i <= N; i++) pts.push(new THREE.Vector2(SHOE.x0 + (SHOE.x1 - SHOE.x0) * (i / N), shoeWidth(i / N) * grow));
    for (let i = N - 1; i > 0; i--) pts.push(new THREE.Vector2(SHOE.x0 + (SHOE.x1 - SHOE.x0) * (i / N), -shoeWidth(i / N) * grow));
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
    geo.rotateX(-Math.PI / 2); // extrusion depth becomes height
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + shoeLift(p.getX(i)));
    geo.computeVertexNormals();
    return geo;
  });
}

/** Thin round bar between two points (laces). */
function rod(a, b, r, mat) {
  const m = new THREE.Mesh(part(`rod${r}`, () => new THREE.CylinderGeometry(r, r, 1, 6)), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.scale.y = a.distanceTo(b);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

function shoe(hex, key) {
  const g = new THREE.Group();
  const neon = isNeon(key);
  // knit base, leather overlays: two materials that catch light differently
  const knit = fabric('jersey', hex, { neon, side: THREE.DoubleSide });
  knit.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb *= 0.16;');
  };
  knit.customProgramCacheKey = () => 'shoe-in';
  const hide = leather(shade(hex, 0.9), { neon, rough: 0.5, coat: 0.3 });
  const hideDark = leather(shade(hex, 0.72), { neon, rough: 0.42, coat: 0.4 });
  hide.side = hideDark.side = THREE.DoubleSide;
  const sole = new THREE.MeshPhysicalMaterial({ color: key === 'white' ? 0xdcdcd4 : 0xf0f0ea, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const tread = plain(0x0b0b0b, 0.85);
  const lace = plain(accentFor(key), 0.7);
  const metal = chrome();

  // --- sole: outsole, sculpted midsole with a groove, welt ---
  g.add(mesh(soleGeo(1.22, 0.014, 0.004), tread, 0, 0.004, 0));
  g.add(mesh(soleGeo(1.23,.019,.004),sole,0,.026,0));
  g.add(mesh(soleGeo(1.235,.002,.0015),tread,0,.047,0));
  g.add(mesh(soleGeo(1.15,.016,.006),sole,0,.054,0));
  const insert=plain(key==='green'?0x303038:accentFor(key),.5);
  for(const side of [-1,1]) {
    const vent=mesh(rbox(.061,.012,.007,2,.003),tread,-.092,.036,side*.057);
    g.add(vent);
    for(let i=0;i<5;i++){
      const blade=mesh(rbox(.005,.009,.002,1,.001),insert,-.112+i*.01,.036,side*.061);
      blade.rotation.z=-.42;
      g.add(blade);
    }
    for(let i=0;i<10;i++){
      const u=.47+.039*i;
      const x=SHOE.x0+u*(SHOE.x1-SHOE.x0);
      const rib=mesh(rbox(.004,.015,.003,1,.001),plain(0x929493,.82),x,.035+shoeLift(x),side*(shoeWidth(u)*1.23+.004));
      rib.rotation.z=-.38;
      g.add(rib);
    }
  }
  g.add(mesh(soleGeo(1.07, 0.006, 0.003), tread, 0, 0.073, 0)); // welt
  g.add(mesh(soleGeo(0.9, 0.002, 0.001), plain(0x080808, 0.95), 0, 0.081, 0)); // insole, seen through the opening
  for (let i = 0; i < 9; i++) {
    const x = -0.13 + i * 0.034;
    g.add(mesh(box(0.013, 0.009, 0.1 * (0.75 + 0.25 * Math.sin((i / 8) * Math.PI))), tread, x, 0.002 + shoeLift(x), 0)); // lugs
  }

  // --- upper: knit body with the ankle opening cut out ---
  g.add(mesh(shoePatch('shoeBody', 0, 1, 0, Math.PI, 0, { nu: 72, na: 36, hole: inOpening }), knit));
  // stitched overlays
  g.add(mesh(shoePatch('shoeToe', 0.8, 0.995, 0, Math.PI, 0.0016, { nu: 14, na: 28 }), hide)); // toe cap
  g.add(mesh(shoePatch('shoeMud', 0.5, 0.82, 0, 0.5, 0.0014, { nu: 14, na: 8 }), hide)); // mudguard, outside
  g.add(mesh(shoePatch('shoeMud2', 0.5, 0.82, Math.PI - 0.5, Math.PI, 0.0014, { nu: 14, na: 8 }), hide));
  g.add(mesh(shoePatch('shoeHeel', 0.005, 0.2, 0, Math.PI, 0.0018, { nu: 12, na: 28, hole: inOpening }), hideDark)); // heel counter
  for (const [a0, a1, k] of [[HALF - 0.62, HALF - 0.3, 'a'], [HALF + 0.3, HALF + 0.62, 'b']]) {
    g.add(mesh(shoePatch('shoeEye' + k, 0.33, 0.8, a0, a1, 0.0018, { nu: 20, na: 5 }), hideDark)); // eyestays
  }
  // Quarter panels, piped edges and a pair of heat-sealed reflective ribbons.
  for(const side of [1,-1]){
    for(const [band,h,thickness,ink] of [['edge',.22,.0012,hideDark],['flash',.48,.0026,lace],['trace',.676,.0008,metal]]) {
      const strip=part('piping'+side+band,()=>{
        const pts=[];
        for(let i=0;i<=26;i++) {
          const t=i/26, u=.16+.55*t;
          const angle=h-.11*Math.sin(t*5.7)+.21*Math.sin(t*Math.PI);
          pts.push(shoePoint(u,side>0?angle:Math.PI-angle,.003,new THREE.Vector3()));
        }
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),32,thickness,6);
      });
      g.add(mesh(strip,ink));
    }
    for(let j=0;j<3;j++){
      const u=.32+j*.032;
      g.add(mesh(shoePatch('rs'+j+side,u,u+.019,side===1?.26:Math.PI-.81,side===1?.81:Math.PI-.26,.0026,{nu:2,na:6}),hideDark));
    }
  }
  // tongue, rising out of the opening
  g.add(mesh(shoePatch('shoeTongue', 0.27, 0.78, HALF - 0.3, HALF + 0.3, -0.0012, { nu: 20, na: 8 }), hide));
  const tip = mesh(rbox(0.048, 0.036, 0.012, 2, 0.003), hideDark);
  shoePoint(0.3, HALF, 0.004, tip.position);
  tip.position.y += 0.006;
  tip.rotation.set(0, Math.PI / 2, 0);
  tip.rotation.z = 0;
  tip.rotateX(-0.5);
  g.add(tip);

  // padded collar following the rim of the opening
  g.add(mesh(part('shoeCollar', () => {
    const pts = [];
    for (let i = 0; i < 40; i++) {
      const ph = (i / 40) * Math.PI * 2;
      pts.push(shoePoint(OPEN.u + Math.cos(ph) * OPEN.ru, HALF + Math.sin(ph) * OPEN.ra, 0.002, new THREE.Vector3()));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 80, 0.0065, 8, true);
  }), hideDark));

  // laces: eyelets on both eyestays, bars across, crossed underneath
  const L = [];
  const R = [];
  for (let i = 0; i < 6; i++) {
    const u = 0.4 + i * 0.07;
    L.push(shoePoint(u, HALF - 0.44, 0.0035, new THREE.Vector3()));
    R.push(shoePoint(u, HALF + 0.44, 0.0035, new THREE.Vector3()));
  }
  const eyelet = part('shoeEyelet', () => new THREE.TorusGeometry(0.0034, 0.0011, 5, 12).rotateX(Math.PI / 2));
  for (let i = 0; i < 6; i++) {
    g.add(mesh(eyelet, metal, L[i].x, L[i].y - 0.002, L[i].z), mesh(eyelet, metal, R[i].x, R[i].y - 0.002, R[i].z));
    g.add(rod(L[i], R[i], 0.0019, lace));
    if (i < 5) g.add(rod(L[i], R[i + 1], 0.0017, lace), rod(R[i], L[i + 1], 0.0017, lace));
  }
  // bow ends falling to either side
  for (const [p, s] of [[L[0], 1], [R[0], -1]]) {
    g.add(rod(p, new THREE.Vector3(p.x - 0.012, p.y - 0.035, p.z + s * 0.018), 0.0017, lace));
  }
  // heel pull tab
  const tab = mesh(part('shoeTab', () => new THREE.TorusGeometry(0.011, 0.0028, 6, 14, Math.PI)), lace);
  shoePoint(0.03, HALF, 0.003, tab.position);
  tab.rotation.y = Math.PI / 2;
  g.add(tab);
  return g;
}

function sneaker(key, hex) {
  const g = new THREE.Group();
  const a = shoe(hex, key);
  a.position.z = 0.075;
  a.rotation.y = 0.12;
  const b = shoe(hex, key);
  b.position.set(-0.03, 0, -0.075);
  b.rotation.y = -0.1;
  g.add(a, b);
  return g;
}

function knit(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('boucle', hex);
  for (let i = 0; i < 3; i++) {
    const fold = mesh(rbox(0.34, 0.062, 0.26, 4, 0.028), mat, (i - 1) * 0.004, 0.031 + i * 0.063, 0);
    fold.rotation.y = (i - 1) * 0.035;
    g.add(fold);
  }
  // ribbed collar showing on the top fold
  const collar = mesh(torus(0.07, 0.012, 8, 24, Math.PI), fabric('boucle', shade(hex, 0.82)), 0, 0.19, -0.06);
  collar.rotation.x = -Math.PI / 2;
  g.add(collar);
  g.add(mesh(box(0.045, 0.02, 0.006), plain(accentFor(key), 0.5), 0.1, 0.157, 0.131));
  return g;
}

function cap(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('denim', hex, { neon: isNeon(key), side: THREE.DoubleSide });
  const crownGeo = part('capCrown', () => scaleUv(new THREE.SphereGeometry(0.1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.63, 0.16));
  const crown = mesh(crownGeo, mat, 0, 0.006, 0);
  crown.scale.set(1, 0.88, 1.08);
  g.add(crown);
  for(let i=0;i<6;i++) {
    const a=2*Math.PI*i/6+Math.PI/6;
    const seam=mesh(part('capStitch',()=>new THREE.TorusGeometry(.1004,.0011,5,30,Math.PI/2)),mat,0,.006,0);
    seam.rotation.y=a;
    seam.scale.set(1+.077*Math.abs(Math.sin(a)),.88,1);
    g.add(seam);
    const hole=mesh(torus(.0035,.0009,5,14),chrome(),.078*Math.sin(a),.062,.084*Math.cos(a));
    hole.rotation.order='YXZ';
    hole.rotation.set(-.6,a,0);
    g.add(hole);
  }
  const capMark=part('capEmbroidery',()=>{
    const panel=new THREE.PlaneGeometry(1,1,24,16);
    const p=panel.attributes.position;
    for(let i=0;i<p.count;i++){
      const a=p.getX(i)*.78,angle=.49+p.getY(i)*.45;
      p.setXYZ(i,.101*Math.cos(angle)*Math.sin(a),.006+.089*Math.sin(angle),.109*Math.cos(angle)*Math.cos(a));
    }
    panel.computeVertexNormals();
    return panel;
  });
  g.add(mesh(capMark,new THREE.MeshStandardMaterial({map:artwork('mark',isLight(key)),alphaTest:.25})));
  // half-disc brim pointing +Z
  const brimGeo = part('capBrim', () => scaleUv(new THREE.CylinderGeometry(0.1, 0.1, 0.006, 64, 1, false, -Math.PI / 2, Math.PI), 0.3, 0.1));
  const brim = mesh(brimGeo, mat, 0, 0.008, 0.07);
  brim.scale.set(0.98, 1, 1.15);
  g.add(brim);
  for(let i=0;i<4;i++){
    const stitch=mesh(part('visor'+i,()=>new THREE.TorusGeometry(.098-i*.004,.00048,4,50,Math.PI)),plain(shade(hex,.6),.96),0,.011,.07);
    stitch.rotation.x=Math.PI/2;
    stitch.scale.set(.98,1.15,1);
    g.add(stitch);
  }
  g.add(mesh(sphere(0.011, 10, 8), mat, 0, 0.094, 0)); // top button
  const band = mesh(torus(0.1, 0.004, 6, 32), fabric('denim', shade(hex, 0.75)), 0, 0.01, 0); // sweatband seam
  band.rotation.x = Math.PI / 2;
  band.scale.set(1, 1.08, 1);
  g.add(band);
  g.add(mesh(box(0.03, 0.014, 0.008), chrome(), 0, 0.03, -0.108)); // steel buckle
  return g;
}

// ---------- public API ------------------------------------------------------

const display = { bag, sneaker, knit, cap };
const accessories = { bag: bagWorn, cap: capWorn, sneaker: sneakerWorn };

export function defaultVariant(id) {
  return display[id] ? 'display' : id === 'puffer' ? 'worn' : 'hang';
}

export function buildItem(productId, colorKey, variant = defaultVariant(productId), detail = false) {
  const product = PRODUCTS[productId];
  const hex = COLORS[colorKey].hex;
  const build = variant==='display' ? display[productId] : accessories[productId];
  const group = build ? build(colorKey,hex) : tailored(productId,colorKey,hex,variant,detail);
  if (variant === 'hang') {
    const narrow = productId === 'dress' || productId === 'trousers';
    group.add(swingTag(narrow ? -.13 : -.237, -.115, detail ? .145 : .101));
  }
  // Collect this item's own materials so hover highlighting can tint them
  // without touching any other item.
  const mats = new Set();
  group.traverse((o) => {
    if (o.isMesh && o.material.emissive) {
      o.material.userData.baseEmissive = o.material.emissive.getHex();
      o.material.userData.baseIntensity = o.material.emissiveIntensity;
      mats.add(o.material);
    }
  });
  group.userData = {
    productId,
    colorKey,
    variant,
    mats: [...mats],
    hoverScale: variant === 'worn' ? 1.025 : 1.06,
    name: product.name,
  };
  return group;
}

/** Abstract dark-chrome mannequin, 1.8m tall, origin at the feet, facing +Z. */
export function buildMannequin() {
  const g = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ color: 0x141414, metalness: 1, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1 });
  const joint = new THREE.MeshStandardMaterial({ color: 0xbcbcbc, metalness: 1, roughness: 0.25 });
  const head = mesh(sphere(0.1, 32, 24), body, 0, 1.7, 0);
  head.scale.set(0.9, 1.2, 1);
  g.add(head);
  g.add(mesh(cyl(0.042, 0.05, 0.14, 20), body, 0, 1.56, 0));
  g.add(mesh(cyl(0.052, 0.052, 0.012, 20), joint, 0, 1.6, 0)); // neck ring
  g.add(mesh(lathe('mannequin', [[0.001, 1.53], [0.045, 1.52], [0.17, 1.46], [0.165, 1.3], [0.125, 1.06], [0.155, 0.9], [0.13, 0.8], [0.001, 0.78]], 0.6, { folds: 0, smooth: false }), body));
  for (const s of [-1, 1]) {
    const arm = mesh(capsule(0.04, 0.58), body, s * 0.225, 1.13, 0);
    arm.rotation.z = s * 0.1;
    g.add(arm);
    g.add(mesh(sphere(0.046, 16, 12), joint, s * 0.196, 1.43, 0)); // shoulder
    g.add(mesh(capsule(0.062, 0.72), body, s * 0.085, 0.44, 0));
  }
  g.add(mesh(cyl(0.26, 0.27, 0.02, 40), joint, 0, 0.01, 0));
  return g;
}

export function disposeItem(group) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.geometry.userData.shared) o.geometry.dispose(); // cached garment geometry stays alive
    o.material.dispose(); // shared textures are kept alive on purpose
  });
}
