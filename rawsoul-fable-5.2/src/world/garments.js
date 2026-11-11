// ---------------------------------------------------------------------------
// Procedural clothing + accessories, v2.
//
// Same public API as before — buildItem(productId, colorKey, variant) — but the
// pieces are now cloth rather than cut-outs: each garment is built from hollow
// tubes of fabric with drape folds, rolled hems and stitched seams, the sneaker
// is lofted over a last, and every fabric is a physical material
// with sheen plus a scanned weave (normal + roughness) at real-world scale.
//
// Variants
//   'hang'    — on a hanger, origin at the neck / waistband (top centre)
//   'worn'    — volumetric, in mannequin space (origin at the feet)
//   'display' — sits on a surface, origin at the bottom centre
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PRODUCTS, COLORS, PALETTE, BRAND } from '../config.js';
import { maps } from '../core/assets.js';
import { wordmarkTexture, hangTagTexture } from '../core/textures.js';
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
    sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.35),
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

/** Shell fabric of the puffer: coated nylon that looks wet under store lights. */
function nylon(hex, neon) {
  const m = new THREE.MeshPhysicalMaterial({
    color: hex, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3,
    ...weave('crepe', 7), normalScale: new THREE.Vector2(0.25, 0.25),
  });
  if (neon) {
    m.emissive.set(hex);
    m.emissiveIntensity = 0.14;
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

// small value noise, used for the creases a garment picks up in wear
const hash2 = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi) + (hash2(xi + 1, yi) - hash2(xi, yi)) * fx;
  const b = hash2(xi, yi + 1) + (hash2(xi + 1, yi + 1) - hash2(xi, yi + 1)) * fx;
  return a + (b - a) * fy;
}
/** Sharp-ridged crease field, periodic around the tube. */
function creases(theta, len, seed) {
  const cx = Math.cos(theta) * 2.2 + seed;
  const sx = Math.sin(theta) * 2.2 - seed;
  let v = 0;
  let amp = 0.6;
  let f = 9;
  for (let o = 0; o < 3; o++) {
    const n = (vnoise(cx * f * 0.35, len * f + o * 7.1) + vnoise(sx * f * 0.35, len * f * 1.1 - o * 3.3)) * 0.5;
    v += amp * (1 - Math.abs(2 * n - 1)); // ridge
    amp *= 0.5;
    f *= 2.1;
  }
  return v - 0.55;
}

/**
 * A tube of cloth. `rings` run along a centreline in the XY plane, each
 * [x, y, halfWidth, halfDepth]; hanging garments are simply very flat tubes.
 * Returns (theta, t, out) → point and leaves the fold depth in `surf.cavity`
 * (0 = bottom of a fold, 1 = crest) for baked occlusion.
 *   folds / k   gravity folds that deepen along the tube and scallop its open end
 *   crush       compression rings (sleeves, stacked trouser legs)
 *   micro       fine wear creases
 *   tension     diagonal pulls from the armholes across the chest
 *   scoop       how far the front of the top opening dips (necklines)
 */
function clothSurface(rings, { folds = 0.012, k = 7, seed = 0, hang = [0.1, 1], crush = 0, e = 0.78, micro = 0.0025, tension = 0, scoop = 0, scoopFlat = false } = {}) {
  const X = rings.map((r) => r[0]);
  const Y = rings.map((r) => r[1]);
  const A = rings.map((r) => r[2]);
  const B = rings.map((r) => r[3]);
  const n = rings.length - 1;
  let length = 0;
  for (let i = 1; i <= n; i++) length += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  const range = folds * 0.85 + micro * 0.5 + tension + 1e-6;
  const surf = (theta, t, out) => {
    const f = t * n;
    const f1 = Math.max(f - 0.02, 0);
    const f2 = Math.min(f + 0.02, n);
    let dx = cr(X, f2) - cr(X, f1);
    let dy = cr(Y, f2) - cr(Y, f1);
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const sc = Math.sign(c) * Math.pow(Math.abs(c), e);
    const ss = Math.sign(s) * Math.pow(Math.abs(s), e);
    const g = hang[0] + (hang[1] - hang[0]) * Math.pow(t, 1.5);
    const w =
      Math.sin(k * theta + seed + 1.4 * Math.sin(3.1 * t + seed)) * 0.6 +
      Math.sin((2 * k + 1) * theta - 2 * t + seed * 1.7) * 0.25 +
      crush * Math.sin(t * 36 + 2 * Math.sin(theta * 2 + seed)) * 0.5;
    const pull = tension * Math.sin(24 * (t * 0.9 + Math.abs(c) * 0.45) + seed) * Math.exp(-Math.pow((t - 0.27) / 0.16, 2)) * c * c;
    const off = folds * g * w + micro * creases(theta, t * length, seed) + pull;
    surf.cavity = Math.min(1, Math.max(0, 0.5 + off / (2 * range)));
    const across = cr(A, f) * sc + off * c * 0.3;
    const dip = scoop * Math.pow(Math.max(0, s), 1.5) * (scoopFlat ? 1 : Math.pow(1 - Math.min(t / 0.14, 1), 2));
    return out.set(cr(X, f) - dy * across, cr(Y, f) + dx * across - dip, cr(B, f) * ss + off * s);
  };
  surf.span = length;
  return surf;
}

function clothTube(key, rings, o = {}) {
  return cached(key, () => {
    const radial = o.radial ?? 96;
    const rows = o.rows ?? Math.max(12, (rings.length - 1) * 18);
    const surf = clothSurface(rings, o);
    const v = new THREE.Vector3();
    const pos = [];
    const uv = [];
    const col = [];
    const idx = [];
    const girth = Math.max(...rings.map((r) => r[2])) * 4;
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= radial; j++) {
        surf((j / radial) * Math.PI * 2, i / rows, v);
        pos.push(v.x, v.y, v.z);
        uv.push((j / radial) * girth, -(i / rows) * surf.span);
        // baked occlusion: the bottoms of folds sit in shadow
        const c = surf.cavity;
        const ao = 0.7 + 0.3 * c * c * (3 - 2 * c);
        col.push(ao, ao, ao);
      }
    }
    const W = radial + 1;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * W + j;
        const b = a + W;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // make sure "out" is out: the front of the tube (theta = 90°) must face +Z
    const nrm = geo.attributes.normal;
    if (nrm.getZ(Math.floor(rows / 2) * W + Math.round(radial / 4)) < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      geo.setIndex(idx);
      geo.computeVertexNormals();
    }
    // weld the shading across the seam column
    for (let i = 0; i <= rows; i++) {
      const a = i * W;
      const b = a + radial;
      v.set(nrm.getX(a) + nrm.getX(b), nrm.getY(a) + nrm.getY(b), nrm.getZ(a) + nrm.getZ(b)).normalize();
      nrm.setXYZ(a, v.x, v.y, v.z);
      nrm.setXYZ(b, v.x, v.y, v.z);
    }
    geo.userData.surf = surf;
    return geo;
  });
}

/** Rolled edge / line of stitching following one cross-section of a cloth tube. */
function hemRoll(key, tube, t, r = 0.0045) {
  return cached(key, () => {
    const pts = [];
    for (let j = 0; j < 72; j++) pts.push(tube.userData.surf((j / 72) * Math.PI * 2, t, new THREE.Vector3()));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 144, r, 6, true);
  });
}

/** Stitched seam running down a cloth tube at a fixed angle. */
function seamLine(key, tube, theta, t0 = 0.05, t1 = 1, r = 0.0022) {
  return cached(key, () => {
    const pts = [];
    for (let i = 0; i <= 32; i++) pts.push(tube.userData.surf(theta, t0 + ((t1 - t0) * i) / 32, new THREE.Vector3()));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, r, 5, false);
  });
}

/** The same tube on both arms / legs (the left one mirrored), each with a rolled end and a row of stitching. */
function pair(g, key, rings, mat, o = {}, trim = mat) {
  const geo = clothTube(key, rings, o);
  const roll = hemRoll(key + 'r', geo, 1, o.roll ?? 0.004);
  const stitch = o.stitch === false ? null : hemRoll(key + 's', geo, 0.93, 0.0011);
  for (const s of [1, -1]) {
    const parts = [mesh(geo, mat), mesh(roll, trim)];
    if (stitch) parts.push(mesh(stitch, trim));
    for (const p of parts) p.scale.x = s;
    g.add(...parts);
  }
  return geo;
}

function chestPrint(colorKey, w, y, z) {
  const tex = wordmarkTexture(BRAND.name, isLight(colorKey) ? '#0a0a0a' : '#f2f2ee');
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  const p = mesh(part(`print${w}`, () => new THREE.PlaneGeometry(w, w / 4)), mat, 0, y, z);
  p.userData.noShadow = true;
  return p;
}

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

/** Woven size label sewn inside the back of a neck. */
function neckLabel(y, z) {
  return mesh(part('label', () => new THREE.PlaneGeometry(0.05, 0.022)), new THREE.MeshStandardMaterial({ map: wordmarkTexture(BRAND.name, '#f2f2ee'), color: 0xffffff, roughness: 0.6, emissive: 0x111111 }), 0, y, z);
}

/** Flat four-hole button facing +Z. */
function button(mat, x, y, z, r = 0.011) {
  const b = mesh(part(`btn${r}`, () => new THREE.CylinderGeometry(r, r, 0.004, 20).rotateX(Math.PI / 2)), mat, x, y, z);
  return b;
}

// ---------- hanging garments ------------------------------------------------
// Every piece is real, hollow cloth: you can see into the neck, the cuffs and the hem.
// `cloth` materials go on the tubes (baked fold shadow, dark inside); `trim` on everything sewn onto them.

function hoodie(key, hex) {
  const g = new THREE.Group();
  const neon = isNeon(key);
  const mat = fabric('fleece', hex, { neon, tube: true });
  const darkCloth = fabric('fleece', shade(hex, 0.78), { neon, tube: true });
  const trim = fabric('fleece', shade(hex, 0.74), { neon });
  const body = clothTube('hoodieB', [[0, -0.015, 0.1, 0.05], [0, -0.07, 0.35, 0.056], [0, -0.2, 0.33, 0.066], [0, -0.45, 0.32, 0.07], [0, -0.64, 0.326, 0.074]], { folds: 0.022, k: 7, seed: 1.3, tension: 0.006, micro: 0.004, scoop: 0.035 });
  g.add(mesh(body, mat));
  g.add(mesh(hemRoll('hoodieN', body, 0, 0.008), trim));
  // ribbed hem, drawn in
  const rib = clothTube('hoodieRib', [[0, -0.625, 0.32, 0.072], [0, -0.67, 0.3, 0.066], [0, -0.725, 0.296, 0.064]], { folds: 0.0035, k: 46, hang: [1, 1], seed: 2, micro: 0 });
  g.add(mesh(rib, darkCloth), mesh(hemRoll('hoodieRibR', rib, 1, 0.005), trim), mesh(hemRoll('hoodieRibT', rib, 0.04, 0.0025), trim));
  pair(g, 'hoodieS', [[0.262, -0.085, 0.066, 0.034], [0.33, -0.15, 0.106, 0.041], [0.4, -0.25, 0.1, 0.043], [0.5, -0.5, 0.088, 0.04], [0.526, -0.585, 0.07, 0.036]], mat, { folds: 0.013, k: 5, seed: 3, crush: 0.9, hang: [0.35, 1], micro: 0.004, stitch: false }, trim);
  pair(g, 'hoodieC', [[0.522, -0.565, 0.066, 0.034], [0.536, -0.6, 0.058, 0.032], [0.548, -0.648, 0.056, 0.031]], darkCloth, { folds: 0.003, k: 32, hang: [1, 1], micro: 0, stitch: false }, trim);
  for (const th of [0, Math.PI]) g.add(mesh(seamLine('hoodieSeam' + th, body, th, 0.3), trim));
  // armhole seams
  for (const s of [1, -1]) {
    const arm = mesh(part('hoodieArm', () => new THREE.TorusGeometry(0.105, 0.003, 5, 28, Math.PI).rotateZ(-0.35)), trim, s * 0.3, -0.16, 0);
    arm.scale.set(s * 0.45, 1, 0.5);
    g.add(arm);
  }
  // hood, slumped behind the neck, its rim rolled forward over the shoulders
  const hood = mesh(sphere(0.17), trim, 0, -0.15, -0.075);
  hood.scale.set(1.05, 1.25, 0.3);
  g.add(hood);
  const rim = mesh(part('hoodRim', () => new THREE.TorusGeometry(0.115, 0.014, 8, 32, Math.PI * 1.15).rotateZ(-Math.PI * 0.075)), trim, 0, -0.03, 0.02);
  rim.rotation.z = Math.PI;
  rim.scale.set(1, 0.75, 0.55);
  g.add(rim);
  const fz = 0.076;
  const pocket = part('hoodiePocket', () => {
    const sh = new THREE.Shape([[-0.11, 0.085], [0.11, 0.085], [0.165, 0.0], [0.165, -0.085], [-0.165, -0.085], [-0.165, 0.0]].map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3 });
  });
  g.add(mesh(pocket, fabric('fleece', hex, { neon }), 0, -0.51, fz - 0.006)); // kangaroo pocket
  const cord = plain(accentFor(key), 0.6);
  const tip = chrome();
  for (const s of [-1, 1]) {
    g.add(mesh(part('eyelet', () => new THREE.TorusGeometry(0.007, 0.002, 6, 14)), tip, s * 0.05, -0.085, fz - 0.012));
    g.add(mesh(cyl(0.0045, 0.0045, 0.15, 6), cord, s * 0.05, -0.16, fz - 0.008));
    g.add(mesh(cyl(0.006, 0.006, 0.024, 8), tip, s * 0.05, -0.245, fz - 0.008));
  }
  g.add(chestPrint(key, 0.26, -0.36, fz - 0.002));
  g.add(swingTag(0.3, -0.24, fz - 0.01));
  return g;
}

function tee(key, hex) {
  const g = new THREE.Group();
  const neon = isNeon(key);
  const mat = fabric('jersey', hex, { neon, tube: true });
  const ribCloth = fabric('jersey', shade(hex, 0.82), { neon, tube: true });
  const trim = fabric('jersey', shade(hex, 0.8), { neon });
  const body = clothTube('teeB', [[0, -0.012, 0.1, 0.038], [0, -0.06, 0.34, 0.044], [0, -0.2, 0.31, 0.05], [0, -0.5, 0.3, 0.056], [0, -0.74, 0.312, 0.062]], { folds: 0.02, k: 9, seed: 4.1, tension: 0.005, micro: 0.0045, scoop: 0.045 });
  g.add(mesh(body, mat));
  // wide ribbed neck band
  const collar = clothTube('teeCollar', [[0, -0.016, 0.104, 0.04], [0, -0.002, 0.096, 0.036], [0, 0.01, 0.09, 0.033]], { folds: 0.0018, k: 60, hang: [1, 1], micro: 0, scoop: 0.045, scoopFlat: true, rows: 8 });
  g.add(mesh(collar, ribCloth), mesh(hemRoll('teeCollarT', collar, 1, 0.003), trim), mesh(hemRoll('teeCollarB', collar, 0, 0.0018), trim));
  g.add(mesh(hemRoll('teeH', body, 1, 0.004), trim), mesh(hemRoll('teeHs', body, 0.965, 0.0011), trim));
  pair(g, 'teeS', [[0.262, -0.085, 0.07, 0.03], [0.325, -0.12, 0.112, 0.035], [0.39, -0.165, 0.112, 0.036], [0.475, -0.275, 0.108, 0.036]], mat, { folds: 0.008, k: 6, seed: 5, hang: [0.4, 1], micro: 0.003 }, trim);
  for (const th of [0, Math.PI]) g.add(mesh(seamLine('teeSeam' + th, body, th, 0.35), trim));
  g.add(neckLabel(-0.04, -0.03));
  g.add(chestPrint(key, 0.4, -0.3, 0.062));
  g.add(swingTag(0.26, -0.32, 0.05));
  return g;
}

function coatHang(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('wool', hex, { tube: true });
  const trim = fabric('wool', shade(hex, 0.62));
  const body = clothTube('coatB', [[0, -0.02, 0.11, 0.055], [0, -0.07, 0.39, 0.062], [0, -0.3, 0.36, 0.072], [0, -0.75, 0.38, 0.08], [0, -1.28, 0.42, 0.09]], { folds: 0.03, k: 6, seed: 2.2, rows: 96, micro: 0.003, scoop: 0.05 });
  g.add(mesh(body, mat));
  g.add(mesh(hemRoll('coatH', body, 1, 0.006), trim), mesh(hemRoll('coatHs', body, 0.975, 0.0012), trim));
  pair(g, 'coatS', [[0.3, -0.1, 0.07, 0.04], [0.365, -0.18, 0.112, 0.047], [0.44, -0.35, 0.102, 0.048], [0.525, -0.745, 0.086, 0.044]], mat, { folds: 0.012, k: 5, seed: 6, crush: 0.5, hang: [0.3, 1], roll: 0.006, micro: 0.003 }, trim);
  for (const th of [0, Math.PI]) g.add(mesh(seamLine('coatSeam' + th, body, th, 0.25), trim));
  const fz = 0.078;
  // stand collar wrapping the neck, then notch lapels rolling down to the first button
  const collar = clothTube('coatCollar', [[0, -0.03, 0.118, 0.058], [0, 0.005, 0.11, 0.054], [0, 0.035, 0.118, 0.058]], { folds: 0, micro: 0.001, scoop: 0.05, scoopFlat: true, rows: 8 });
  g.add(mesh(collar, fabric('wool', shade(hex, 0.62), { tube: true })), mesh(hemRoll('coatCollarT', collar, 1, 0.004), trim));
  const lapelGeo = part('coatLapel', () => {
    const sh = new THREE.Shape([[0.085, -0.035], [0.135, -0.05], [0.2, -0.13], [0.165, -0.155], [0.185, -0.215], [0.012, -0.52], [0.004, -0.5]].map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.005, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
    // let the lapel roll: it lifts off the chest towards its outer edge
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.max(0, p.getX(i) - 0.03) * 0.09);
    geo.computeVertexNormals();
    return scaleUv(geo, 1, 1);
  });
  for (const s of [1, -1]) {
    const lapel = mesh(lapelGeo, trim, 0, 0, fz - 0.014);
    lapel.scale.x = s;
    g.add(lapel);
    const flap = mesh(rbox(0.15, 0.05, 0.012, 2, 0.005), trim, s * 0.24, -0.87, fz + 0.006); // pocket flap
    g.add(flap);
  }
  g.add(mesh(box(0.004, 0.76, 0.004), trim, 0.008, -0.9, fz + 0.012)); // front edge
  const horn = plain(0x15130f, 0.35);
  for (let i = 0; i < 3; i++) g.add(button(horn, 0.05, -0.56 - i * 0.15, fz + 0.012, 0.013));
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) g.add(button(horn, s * (0.5 + i * 0.006), -0.69 + i * 0.024, 0.05, 0.007)); // cuff buttons
  g.add(swingTag(0.3, -0.5, fz));
  return g;
}

function dressHang(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('crepe', hex, { tube: true });
  const trim = fabric('crepe', shade(hex, 0.85));
  const body = clothTube('dressB', [[0, 0, 0.1, 0.03], [0, -0.045, 0.19, 0.04], [0, -0.26, 0.17, 0.058], [0, -0.4, 0.15, 0.054], [0, -0.56, 0.18, 0.06], [0, -1.0, 0.24, 0.076], [0, -1.32, 0.29, 0.088]], { folds: 0.034, k: 9, seed: 0.6, rows: 110, micro: 0.002, scoop: 0.06 });
  g.add(mesh(body, mat));
  g.add(mesh(hemRoll('dressN', body, 0, 0.004), trim), mesh(hemRoll('dressH', body, 1, 0.003), trim), mesh(hemRoll('dressHs', body, 0.982, 0.001), trim));
  // darts at the waist
  for (const th of [1.2, Math.PI - 1.2]) g.add(mesh(seamLine('dressDart' + th, body, th, 0.18, 0.42, 0.0014), trim));
  // the single live seam, following the cloth
  const seam = plain(accentFor(key), 0.5, { emissive: accentFor(key), emissiveIntensity: 0.25 });
  g.add(mesh(seamLine('dressSeam', body, 1.05, 0.03, 1, 0.0035), seam));
  g.add(swingTag(-0.12, -0.3, 0.06));
  return g;
}

function trousers(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('denim', hex, { tube: true });
  const trim = fabric('denim', shade(hex, 0.78));
  const seat = clothTube('trouserSeat', [[0, 0, 0.21, 0.05], [0, -0.1, 0.228, 0.056], [0, -0.3, 0.262, 0.056]], { folds: 0.006, k: 8, seed: 3.3, hang: [0.3, 1], micro: 0.004 });
  g.add(mesh(seat, mat));
  const leg = pair(g, 'trouserLeg', [[0.118, -0.25, 0.135, 0.05], [0.15, -0.7, 0.128, 0.05], [0.19, -1.08, 0.118, 0.048]], mat, { folds: 0.014, k: 5, seed: 7, crush: 0.35, hang: [0.3, 1], rows: 70, roll: 0.006, micro: 0.004 }, trim);
  // pressed crease down each leg + outseam
  for (const s of [1, -1]) {
    for (const [th, r] of [[Math.PI / 2, 0.0018], [0, 0.0026]]) {
      const m = mesh(seamLine('trouserLine' + th, leg, th, 0.02, 1, r), trim);
      m.scale.x = s;
      g.add(m);
    }
  }
  const fz = 0.056;
  g.add(mesh(rbox(0.43, 0.055, 0.115, 2, 0.012), trim, 0, -0.01, 0)); // waistband
  for (const s of [-1, 1]) {
    g.add(mesh(rbox(0.13, 0.18, 0.03, 3, 0.013), trim, s * 0.185, -0.5, fz)); // bellows pocket
    g.add(mesh(rbox(0.135, 0.05, 0.036, 2, 0.012), trim, s * 0.185, -0.425, fz)); // its flap
    g.add(button(chrome(), s * 0.185, -0.43, fz + 0.02, 0.006));
    g.add(mesh(box(0.014, 0.07, 0.122), trim, s * 0.12, -0.012, 0)); // belt loop
  }
  g.add(mesh(box(0.005, 0.26, 0.005), trim, 0.012, -0.16, fz + 0.002)); // fly
  g.add(mesh(box(0.05, 0.02, 0.006), plain(accentFor(key), 0.5), 0.15, -0.065, fz + 0.004));
  g.add(button(chrome(), 0, -0.012, 0.06, 0.009));
  g.add(swingTag(-0.2, -0.02, fz));
  return g;
}

// ---------- worn garments (mannequin space, origin at feet) -----------------

function puffer(key, hex) {
  const g = new THREE.Group();
  const mat = nylon(hex, isNeon(key));
  // five stacked baffles
  for (let i = 0; i < 5; i++) {
    const ring = mesh(torus(i === 4 ? 0.19 : 0.205, 0.078, 18, 44), mat, 0, 1.41 - i * 0.118, 0);
    ring.rotation.x = Math.PI / 2;
    ring.scale.set(1, 0.8, 1);
    g.add(ring);
  }
  // funnel collar
  const collar = mesh(torus(0.1, 0.058, 14, 28), mat, 0, 1.52, 0);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);
  // segmented sleeves
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const seg = mesh(sphere(0.098, 20, 14), mat, s * (0.295 + t * 0.045), 1.37 - t * 0.4, 0);
      seg.scale.set(1, 1.12, 1);
      g.add(seg);
    }
    g.add(mesh(cyl(0.07, 0.066, 0.05, 20), plain(0x0a0a0a, 0.9), s * 0.345, 0.905, 0)); // storm cuff
  }
  g.add(mesh(box(0.014, 0.6, 0.012), plain(0x0a0a0a, 0.4, { metalness: 0.6 }), 0, 1.2, 0.222)); // zip
  g.add(mesh(box(0.05, 0.022, 0.01), plain(accentFor(key), 0.5), 0.11, 1.3, 0.226));
  return g;
}

function coatWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('wool', hex, { side: THREE.DoubleSide });
  const dark = fabric('wool', shade(hex, 0.6));
  g.add(mesh(lathe('coatW', [[0.075, 1.53], [0.12, 1.5], [0.235, 1.44], [0.25, 1.25], [0.235, 1.02], [0.27, 0.7], [0.31, 0.36]], 0.62, { folds: 0.012, seed: 1 }), mat));
  for (const s of [-1, 1]) {
    const sleeve = mesh(capsule(0.07, 0.56), mat, s * 0.245, 1.13, 0);
    sleeve.rotation.z = s * 0.1;
    g.add(sleeve);
    const lapel = mesh(rbox(0.06, 0.36, 0.016, 2, 0.007), dark, s * 0.05, 1.3, 0.154);
    lapel.rotation.z = s * 0.24;
    g.add(lapel);
  }
  const btn = chrome();
  for (let i = 0; i < 3; i++) g.add(mesh(sphere(0.013, 12, 8), btn, 0.035, 1.04 - i * 0.13, 0.156 + i * 0.013));
  return g;
}

function dressWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('crepe', hex, { side: THREE.DoubleSide });
  g.add(mesh(lathe('dressW', [[0.1, 1.47], [0.19, 1.43], [0.195, 1.3], [0.155, 1.06], [0.19, 0.9], [0.2, 0.6], [0.28, 0.14]], 0.7, { folds: 0.014, seed: 2 }), mat));
  const seam = plain(accentFor(key), 0.5, { emissive: accentFor(key), emissiveIntensity: 0.25 });
  g.add(mesh(box(0.008, 1.25, 0.006), seam, 0.1, 0.8, 0.172));
  return g;
}

function sleeves(g, mat, { x, y, radius, length, tilt }) {
  const h = length / 2 + radius;
  const dx = Math.sin(tilt) * h;
  // shoulder → elbow → cuff, slightly bent, open at the wrist
  pair(g, `slv${x}|${y}|${radius}|${length}`, [
    [x - dx, y + h, radius * 0.95, radius * 0.95],
    [x - dx * 0.2, y + h * 0.35, radius * 1.04, radius * 1.02],
    [x + dx * 0.7, y - h * 0.45, radius * 0.96, radius * 0.94],
    [x + dx, y - h, radius * 0.86, radius * 0.84],
  ], mat, { folds: radius * 0.13, k: 5, seed: x * 9, crush: length > 0.3 ? 0.9 : 0.3, hang: [0.5, 1], e: 1, radial: 32 });
}

function teeWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('jersey', hex, { neon: isNeon(key), side: THREE.DoubleSide });
  g.add(mesh(lathe('teeW', [[0.1, 1.49], [0.2, 1.45], [0.22, 1.3], [0.215, 0.98], [0.22, 0.84]], 0.64, { folds: 0.006, seed: 3 }), mat));
  sleeves(g, mat, { x: 0.262, y: 1.33, radius: 0.078, length: 0.15, tilt: 0.3 });
  g.add(chestPrint(key, 0.26, 1.27, 0.15));
  return g;
}

function hoodieWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('fleece', hex, { neon: isNeon(key), side: THREE.DoubleSide });
  const dark = fabric('fleece', shade(hex, 0.8), { neon: isNeon(key) });
  g.add(mesh(lathe('hoodieW', [[0.11, 1.51], [0.225, 1.46], [0.24, 1.3], [0.245, 0.92], [0.225, 0.8]], 0.68, { folds: 0.008, seed: 4 }), mat));
  sleeves(g, mat, { x: 0.268, y: 1.12, radius: 0.078, length: 0.56, tilt: 0.1 });
  const hood = mesh(sphere(0.15), dark, 0, 1.5, -0.1);
  hood.scale.set(1, 0.9, 0.7);
  g.add(hood);
  g.add(mesh(rbox(0.28, 0.15, 0.02, 2, 0.01), dark, 0, 0.98, 0.172));
  const cord = plain(accentFor(key), 0.6);
  for (const s of [-1, 1]) g.add(mesh(cyl(0.006, 0.006, 0.18, 6), cord, s * 0.045, 1.36, 0.17));
  g.add(chestPrint(key, 0.2, 1.22, 0.178));
  return g;
}

function knitWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('boucle', hex, { side: THREE.DoubleSide });
  g.add(mesh(lathe('knitW', [[0.095, 1.5], [0.205, 1.455], [0.22, 1.3], [0.21, 0.95], [0.2, 0.84]], 0.64, { folds: 0.006, seed: 5 }), mat));
  sleeves(g, mat, { x: 0.258, y: 1.12, radius: 0.07, length: 0.56, tilt: 0.1 });
  g.add(mesh(box(0.045, 0.02, 0.006), plain(accentFor(key), 0.5), 0.11, 0.88, 0.14));
  return g;
}

function trousersWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric('denim', hex, { side: THREE.DoubleSide });
  const dark = fabric('denim', shade(hex, 0.78), { side: THREE.DoubleSide });
  const hips = mesh(cyl(0.18, 0.2, 0.2, 32, true), mat, 0, 0.84, 0);
  hips.scale.z = 0.66;
  g.add(hips);
  const band = mesh(cyl(0.184, 0.184, 0.045, 32, true), dark, 0, 0.93, 0);
  band.scale.z = 0.66;
  g.add(band);
  for (const s of [-1, 1]) {
    g.add(mesh(cyl(0.108, 0.125, 0.74, 24, true), mat, s * 0.098, 0.4, 0));
    g.add(mesh(rbox(0.03, 0.17, 0.13, 2, 0.012), dark, s * 0.215, 0.52, 0));
  }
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
  g.add(mesh(soleGeo(1.17, 0.036, 0.009), sole, 0, 0.027, 0));
  g.add(mesh(soleGeo(1.2, 0.002, 0.0015), tread, 0, 0.046, 0)); // groove line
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
  for (const [a0, a1, k] of [[0.42, 0.62, 'a'], [Math.PI - 0.62, Math.PI - 0.42, 'b']]) {
    g.add(mesh(shoePatch('shoeFlash' + k, 0.22, 0.6, a0, a1, 0.0022, { nu: 16, na: 3 }), plain(accentFor(key), 0.45))); // side flash
  }
  // tongue, rising out of the opening
  g.add(mesh(shoePatch('shoeTongue', 0.27, 0.78, HALF - 0.3, HALF + 0.3, -0.0012, { nu: 20, na: 8 }), hide));
  const tip = mesh(rbox(0.04, 0.05, 0.008, 2, 0.003), hideDark);
  shoePoint(0.3, HALF, 0.004, tip.position);
  tip.position.y += 0.012;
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
  // half-disc brim pointing +Z
  const brimGeo = part('capBrim', () => scaleUv(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 32, 1, false, -Math.PI / 2, Math.PI), 0.3, 0.1));
  const brim = mesh(brimGeo, mat, 0, 0.008, 0.07);
  brim.scale.set(0.98, 1, 1.15);
  g.add(brim);
  g.add(mesh(sphere(0.011, 10, 8), mat, 0, 0.094, 0)); // top button
  const band = mesh(torus(0.1, 0.004, 6, 32), fabric('denim', shade(hex, 0.75)), 0, 0.01, 0); // sweatband seam
  band.rotation.x = Math.PI / 2;
  band.scale.set(1, 1.08, 1);
  g.add(band);
  g.add(mesh(box(0.03, 0.014, 0.008), chrome(), 0, 0.03, -0.108)); // steel buckle
  return g;
}

// ---------- public API ------------------------------------------------------

const BUILDERS = {
  hang: { hoodie, tee, coat: coatHang, dress: dressHang, trousers },
  worn: {
    puffer, coat: coatWorn, dress: dressWorn, tee: teeWorn, hoodie: hoodieWorn, knit: knitWorn,
    trousers: trousersWorn, sneaker: sneakerWorn, cap: capWorn, bag: bagWorn,
  },
  display: { bag, sneaker, knit, cap },
};

/** Which variant a product falls back to when shown on its own. */
export function defaultVariant(productId) {
  for (const v of ['hang', 'display', 'worn']) if (BUILDERS[v][productId]) return v;
  return 'display';
}

export function buildItem(productId, colorKey, variant = defaultVariant(productId)) {
  const product = PRODUCTS[productId];
  const build = BUILDERS[variant]?.[productId] ?? BUILDERS[defaultVariant(productId)][productId];
  const group = build(colorKey, COLORS[colorKey].hex);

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
