// ---------------------------------------------------------------------------
// Procedural clothing + accessories.
//
// buildItem(productId, colorKey, variant) returns a THREE.Group for one
// product. The same builder feeds the store (racks, shelves, mannequins) and
// the rotate-to-inspect viewer in the product modal.
//
// Variants
//   'hang'    — flat-ish silhouette, origin at the neck / waistband (top centre)
//   'worn'    — volumetric, in mannequin space (origin at the feet)
//   'display' — sits on a surface, origin at the bottom centre
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PRODUCTS, COLORS, PALETTE, BRAND } from '../config.js';
import { getFabricBump, wordmarkTexture } from '../core/textures.js';

// ---------- materials -------------------------------------------------------

const isNeon = (key) => key === 'pink' || key === 'green';
const isLight = (key) => key === 'white' || key === 'bone' || key === 'green';

function fabric(hex, { neon = false, rough = 0.92, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshStandardMaterial({
    color: hex,
    roughness: rough,
    metalness: 0,
    bumpMap: getFabricBump(),
    bumpScale: 0.8,
    side,
  });
  // the toxic colours get a little self-glow so they read as "toxic" in shade
  if (neon) {
    m.emissive.set(hex);
    m.emissiveIntensity = 0.16;
  }
  return m;
}

function shade(hex, f) {
  return new THREE.Color(hex).multiplyScalar(f).getHex();
}

/** Contrast accent for a given garment colour. */
function accentFor(key) {
  if (key === 'black') return PALETTE.green;
  if (key === 'concrete' || key === 'white') return PALETTE.pink;
  return 0x0a0a0a;
}

const chrome = () => new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.16 });

// ---------- geometry helpers ------------------------------------------------

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/**
 * Extruded garment silhouette. `right` lists the outline of the right half
 * from top to bottom; it is mirrored across x = 0.
 */
function silhouette(right, depth, bevel) {
  const pts = right.map(([x, y]) => new THREE.Vector2(x, y));
  const left = right
    .filter(([x]) => x > 1e-4)
    .reverse()
    .map(([x, y]) => new THREE.Vector2(-x, y));
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape([...pts, ...left]), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function lathe(profile, zScale) {
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 32);
  geo.scale(1, 1, zScale);
  return geo;
}

function chestPrint(colorKey, w, y, z) {
  const tex = wordmarkTexture(BRAND.name, isLight(colorKey) ? '#0a0a0a' : '#f2f2ee');
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, roughness: 0.8 });
  const p = mesh(new THREE.PlaneGeometry(w, w / 4), mat, 0, y, z);
  p.userData.noShadow = true;
  return p;
}

// ---------- hanging garments ------------------------------------------------

function hoodie(key, hex) {
  const g = new THREE.Group();
  const D = 0.09;
  const B = 0.035;
  const fz = D / 2 + B;
  const mat = fabric(hex, { neon: isNeon(key) });
  const dark = fabric(shade(hex, 0.8), { neon: isNeon(key) });
  g.add(mesh(silhouette([[0, -0.07], [0.1, -0.01], [0.36, -0.06], [0.61, -0.54], [0.46, -0.6], [0.3, -0.3], [0.32, -0.7]], D, B), mat));
  // hood, slumped behind the neck
  const hood = mesh(new THREE.SphereGeometry(0.17, 20, 14), dark, 0, -0.04, -0.06);
  hood.scale.set(1, 1.05, 0.5);
  g.add(hood);
  g.add(mesh(new RoundedBoxGeometry(0.32, 0.17, 0.02, 2, 0.01), dark, 0, -0.52, fz));
  g.add(mesh(new THREE.BoxGeometry(0.66, 0.05, D + B * 2 + 0.01), dark, 0, -0.71, 0));
  const cord = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.6 });
  for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6), cord, s * 0.05, -0.2, fz + 0.006));
  g.add(chestPrint(key, 0.26, -0.3, fz + 0.004));
  return g;
}

function tee(key, hex) {
  const g = new THREE.Group();
  const D = 0.05;
  const B = 0.022;
  const mat = fabric(hex, { neon: isNeon(key) });
  g.add(mesh(silhouette([[0, -0.06], [0.1, 0], [0.34, -0.06], [0.52, -0.2], [0.45, -0.33], [0.3, -0.25], [0.31, -0.74]], D, B), mat));
  // ribbed collar
  const collar = mesh(new THREE.TorusGeometry(0.1, 0.014, 8, 20, Math.PI), fabric(shade(hex, 0.8)), 0, 0, D / 2 + B - 0.01);
  collar.rotation.z = Math.PI;
  collar.scale.set(1, 0.6, 0.5);
  g.add(collar);
  g.add(chestPrint(key, 0.4, -0.3, D / 2 + B + 0.004));
  return g;
}

function coatHang(key, hex) {
  const g = new THREE.Group();
  const D = 0.1;
  const B = 0.035;
  const fz = D / 2 + B;
  const mat = fabric(hex, { rough: 0.85 });
  const dark = fabric(shade(hex, 0.6), { rough: 0.85 });
  g.add(mesh(silhouette([[0, -0.08], [0.11, -0.01], [0.39, -0.06], [0.58, -0.72], [0.45, -0.76], [0.32, -0.28], [0.41, -1.28]], D, B), mat));
  // lapels + blind button line
  for (const s of [-1, 1]) {
    const lapel = mesh(new THREE.BoxGeometry(0.075, 0.44, 0.014), dark, s * 0.075, -0.27, fz);
    lapel.rotation.z = s * 0.3;
    g.add(lapel);
  }
  g.add(mesh(new THREE.BoxGeometry(0.008, 0.78, 0.006), dark, 0, -0.88, fz));
  const btn = chrome();
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.014, 10, 8), btn, 0.045, -0.56 - i * 0.14, fz));
  return g;
}

function dressHang(key, hex) {
  const g = new THREE.Group();
  const D = 0.06;
  const B = 0.03;
  const mat = fabric(hex, { rough: 0.7 });
  g.add(mesh(silhouette([[0, -0.1], [0.1, 0], [0.19, -0.02], [0.17, -0.26], [0.2, -0.36], [0.17, -0.52], [0.29, -1.32]], D, B), mat));
  // the single live seam
  const seam = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.5, emissive: accentFor(key), emissiveIntensity: 0.25 });
  const s = mesh(new THREE.BoxGeometry(0.008, 1.3, 0.006), seam, 0.11, -0.66, D / 2 + B);
  s.rotation.z = 0.035;
  g.add(s);
  return g;
}

function trousers(key, hex) {
  const g = new THREE.Group();
  const D = 0.07;
  const B = 0.03;
  const fz = D / 2 + B;
  const mat = fabric(hex);
  const dark = fabric(shade(hex, 0.78));
  g.add(mesh(silhouette([[0.21, 0], [0.25, -0.25], [0.31, -1.08], [0.07, -1.08], [0, -0.32]], D, B), mat));
  g.add(mesh(new THREE.BoxGeometry(0.47, 0.05, D + B * 2 + 0.008), dark, 0, -0.01, 0));
  for (const s of [-1, 1]) g.add(mesh(new RoundedBoxGeometry(0.13, 0.18, 0.03, 2, 0.012), dark, s * 0.185, -0.5, fz));
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.02, 0.006), new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.5 }), 0.15, -0.065, fz));
  return g;
}

// ---------- worn garments (mannequin space, origin at feet) -----------------

function puffer(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { neon: isNeon(key), rough: 0.45 });
  mat.bumpScale = 0.2;
  // five stacked baffles
  for (let i = 0; i < 5; i++) {
    const ring = mesh(new THREE.TorusGeometry(i === 4 ? 0.19 : 0.205, 0.078, 14, 32), mat, 0, 1.41 - i * 0.118, 0);
    ring.rotation.x = Math.PI / 2;
    ring.scale.set(1, 0.8, 1);
    g.add(ring);
  }
  // funnel collar
  const collar = mesh(new THREE.TorusGeometry(0.1, 0.058, 12, 24), mat, 0, 1.52, 0);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);
  // segmented sleeves
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const seg = mesh(new THREE.SphereGeometry(0.098, 16, 12), mat, s * (0.295 + t * 0.045), 1.37 - t * 0.4, 0);
      seg.scale.set(1, 1.12, 1);
      g.add(seg);
    }
  }
  const tab = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.5 });
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.022, 0.01), tab, 0.11, 1.3, 0.226));
  return g;
}

function coatWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { rough: 0.85, side: THREE.DoubleSide });
  const dark = fabric(shade(hex, 0.6), { rough: 0.85 });
  g.add(mesh(lathe([[0.075, 1.53], [0.12, 1.5], [0.235, 1.44], [0.25, 1.25], [0.235, 1.02], [0.27, 0.7], [0.31, 0.36]], 0.62), mat));
  for (const s of [-1, 1]) {
    const sleeve = mesh(new THREE.CapsuleGeometry(0.07, 0.56, 6, 14), mat, s * 0.245, 1.13, 0);
    sleeve.rotation.z = s * 0.1;
    g.add(sleeve);
    const lapel = mesh(new THREE.BoxGeometry(0.06, 0.36, 0.014), dark, s * 0.05, 1.3, 0.152);
    lapel.rotation.z = s * 0.24;
    g.add(lapel);
  }
  const btn = chrome();
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.013, 10, 8), btn, 0.035, 1.04 - i * 0.13, 0.152 + i * 0.012));
  return g;
}

function dressWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { rough: 0.7, side: THREE.DoubleSide });
  g.add(mesh(lathe([[0.1, 1.47], [0.19, 1.43], [0.195, 1.3], [0.155, 1.06], [0.19, 0.9], [0.2, 0.6], [0.28, 0.14]], 0.7), mat));
  const seam = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.5, emissive: accentFor(key), emissiveIntensity: 0.25 });
  g.add(mesh(new THREE.BoxGeometry(0.008, 1.25, 0.006), seam, 0.1, 0.8, 0.168));
  return g;
}

/** Open-ended torso shell, hollow so the "invisible wearer" reads in the mirror. */
function torsoShell(mat, profile, zScale) {
  return mesh(lathe(profile, zScale), mat);
}

function sleeves(g, mat, { x, y, radius, length, tilt }) {
  for (const s of [-1, 1]) {
    const sleeve = mesh(new THREE.CapsuleGeometry(radius, length, 6, 14), mat, s * x, y, 0);
    sleeve.rotation.z = s * tilt;
    g.add(sleeve);
  }
}

function teeWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { neon: isNeon(key), side: THREE.DoubleSide });
  g.add(torsoShell(mat, [[0.1, 1.49], [0.2, 1.45], [0.22, 1.3], [0.215, 0.98], [0.22, 0.84]], 0.64));
  sleeves(g, mat, { x: 0.262, y: 1.33, radius: 0.078, length: 0.15, tilt: 0.3 });
  g.add(chestPrint(key, 0.26, 1.27, 0.146));
  return g;
}

function hoodieWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { neon: isNeon(key), side: THREE.DoubleSide });
  const dark = fabric(shade(hex, 0.8), { neon: isNeon(key) });
  g.add(torsoShell(mat, [[0.11, 1.51], [0.225, 1.46], [0.24, 1.3], [0.245, 0.92], [0.225, 0.8]], 0.68));
  sleeves(g, mat, { x: 0.268, y: 1.12, radius: 0.078, length: 0.56, tilt: 0.1 });
  const hood = mesh(new THREE.SphereGeometry(0.15, 20, 14), dark, 0, 1.5, -0.1);
  hood.scale.set(1, 0.9, 0.7);
  g.add(hood);
  g.add(mesh(new RoundedBoxGeometry(0.28, 0.15, 0.02, 2, 0.01), dark, 0, 0.98, 0.168));
  const cord = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.6 });
  for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.18, 6), cord, s * 0.045, 1.36, 0.166));
  g.add(chestPrint(key, 0.2, 1.22, 0.172));
  return g;
}

function knitWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { rough: 1, side: THREE.DoubleSide });
  mat.bumpScale = 2.5;
  g.add(torsoShell(mat, [[0.095, 1.5], [0.205, 1.455], [0.22, 1.3], [0.21, 0.95], [0.2, 0.84]], 0.64));
  sleeves(g, mat, { x: 0.258, y: 1.12, radius: 0.07, length: 0.56, tilt: 0.1 });
  const tab = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.5 });
  g.add(mesh(new THREE.BoxGeometry(0.045, 0.02, 0.006), tab, 0.11, 0.88, 0.136));
  return g;
}

function trousersWorn(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { side: THREE.DoubleSide });
  const dark = fabric(shade(hex, 0.78));
  const hips = mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.2, 28, 1, true), mat, 0, 0.84, 0);
  hips.scale.z = 0.66;
  g.add(hips);
  const band = mesh(new THREE.CylinderGeometry(0.184, 0.184, 0.045, 28, 1, true), dark, 0, 0.93, 0);
  band.scale.z = 0.66;
  band.material.side = THREE.DoubleSide;
  g.add(band);
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.108, 0.125, 0.74, 20, 1, true), mat, s * 0.098, 0.4, 0));
    g.add(mesh(new RoundedBoxGeometry(0.03, 0.17, 0.13, 2, 0.012), dark, s * 0.215, 0.52, 0));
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
  const leather = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.38, metalness: 0.05 });
  if (isNeon(key)) {
    leather.emissive.set(hex);
    leather.emissiveIntensity = 0.14;
  }
  const flap = new THREE.MeshStandardMaterial({ color: shade(hex, 0.82), roughness: 0.34 });
  const steel = chrome();
  g.add(mesh(new RoundedBoxGeometry(0.4, 0.27, 0.15, 3, 0.03), leather, 0, 0.135, 0));
  g.add(mesh(new RoundedBoxGeometry(0.412, 0.13, 0.162, 3, 0.03), flap, 0, 0.21, 0));
  g.add(mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 28, Math.PI), steel, 0, 0.268, 0));
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.04, 0.02), steel, 0, 0.15, 0.085));
  return g;
}

function shoe(hex, key) {
  const g = new THREE.Group();
  const upper = fabric(hex, { neon: isNeon(key), rough: 0.6 });
  const sole = new THREE.MeshStandardMaterial({ color: key === 'white' ? 0xd8d8d2 : 0xf0f0ea, roughness: 0.55 });
  const tread = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.8 });
  const lace = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.5 });
  g.add(mesh(new RoundedBoxGeometry(0.31, 0.03, 0.12, 2, 0.012), tread, 0, 0.015, 0));
  g.add(mesh(new RoundedBoxGeometry(0.3, 0.045, 0.118, 3, 0.02), sole, 0, 0.05, 0));
  g.add(mesh(new RoundedBoxGeometry(0.27, 0.03, 0.11, 3, 0.014), tread, -0.01, 0.082, 0));
  g.add(mesh(new RoundedBoxGeometry(0.2, 0.09, 0.1, 3, 0.035), upper, -0.035, 0.132, 0));
  const toe = mesh(new THREE.SphereGeometry(0.055, 16, 12), upper, 0.085, 0.108, 0);
  toe.scale.set(1.35, 0.7, 0.92);
  g.add(toe);
  g.add(mesh(new RoundedBoxGeometry(0.1, 0.07, 0.096, 3, 0.03), upper, -0.095, 0.185, 0));
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.BoxGeometry(0.012, 0.008, 0.07), lace, 0.045 - i * 0.03, 0.166 + i * 0.006, 0));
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
  const mat = fabric(hex, { rough: 1 });
  mat.bumpScale = 2.5;
  for (let i = 0; i < 3; i++) {
    const fold = mesh(new RoundedBoxGeometry(0.34, 0.062, 0.26, 3, 0.026), mat, (i - 1) * 0.004, 0.031 + i * 0.063, 0);
    fold.rotation.y = (i - 1) * 0.035;
    g.add(fold);
  }
  const tab = new THREE.MeshStandardMaterial({ color: accentFor(key), roughness: 0.5 });
  g.add(mesh(new THREE.BoxGeometry(0.045, 0.02, 0.006), tab, 0.1, 0.157, 0.131));
  return g;
}

function cap(key, hex) {
  const g = new THREE.Group();
  const mat = fabric(hex, { neon: isNeon(key), rough: 0.8, side: THREE.DoubleSide });
  const crown = mesh(new THREE.SphereGeometry(0.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat, 0, 0.006, 0);
  crown.scale.set(1, 0.88, 1.08);
  g.add(crown);
  // half-disc brim pointing +Z
  const brim = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 24, 1, false, -Math.PI / 2, Math.PI), mat, 0, 0.008, 0.07);
  brim.scale.set(0.98, 1, 1.15);
  g.add(brim);
  g.add(mesh(new THREE.SphereGeometry(0.011, 8, 6), mat, 0, 0.094, 0));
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

/** Abstract chrome mannequin, 1.8m tall, origin at the feet, facing +Z. */
export function buildMannequin() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, metalness: 1, roughness: 0.24 });
  const head = mesh(new THREE.SphereGeometry(0.1, 24, 18), body, 0, 1.7, 0);
  head.scale.set(0.9, 1.2, 1);
  g.add(head);
  g.add(mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.14, 14), body, 0, 1.56, 0));
  g.add(mesh(lathe([[0.001, 1.53], [0.045, 1.52], [0.17, 1.46], [0.165, 1.3], [0.125, 1.06], [0.155, 0.9], [0.13, 0.8], [0.001, 0.78]], 0.6), body));
  for (const s of [-1, 1]) {
    const arm = mesh(new THREE.CapsuleGeometry(0.04, 0.58, 6, 12), body, s * 0.225, 1.13, 0);
    arm.rotation.z = s * 0.1;
    g.add(arm);
    g.add(mesh(new THREE.CapsuleGeometry(0.062, 0.72, 6, 12), body, s * 0.085, 0.44, 0));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 32), body, 0, 0.01, 0));
  return g;
}

export function disposeItem(group) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    o.material.dispose(); // shared canvas textures are kept alive on purpose
  });
}
