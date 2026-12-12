// ---------------------------------------------------------------------------
// The boutique, v2: same brutalist store and floor plan, now after dark in a
// wet neon city. Scanned concrete and steel, exposed services on the ceiling,
// LED walls and tickers, a rain-streaked skylight, haze in every light shaft.
//
// buildBoutique() returns everything the other systems need:
//   colliders — XZ boxes for the player controller
//   items     — interactive groups (products, links, secrets)
//   blockers  — large meshes that should occlude item picking
//   doors     — the two entrance leaves, animated by the intro
//   street    — everything outside the doors (dropped once they shut)
//   update(t) — per-frame animation
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROOM, PALETTE, BRAND, PRODUCTS, formatPrice } from '../config.js';
import { maps } from '../core/assets.js';
import {
  signTexture, banknoteTexture, wallpaperTexture, ceilingTileTexture, tickerTexture, dataScreenTexture,
  priceTagTexture, stencilTexture, hazardTexture, grimeTexture, glowTexture,
} from '../core/textures.js';
import { buildItem, buildMannequin } from './garments.js';
import {
  createMaterials, boxGeo, planeGeo, scaleUv, neon, screenMaterial, beamMaterial, holoMaterial,
  rainGlassMaterial, createRain, FX_TIME,
} from './materials.js';
import { fittingLights, installation } from './installation.js';
import { gallery } from './gallery.js';
import { detailStreet } from './forecourt.js';
import { guardMirror } from './reflect.js';

const { halfW: W, halfD: D, height: H, wallT: T, doorLeaf, doorH } = ROOM;

// One knob for the overall brightness of the store's spotlights.
const LIGHT_GAIN = 0.72;

export function buildBoutique(scene, { font, q, wet }) {
  const root = new THREE.Group();
  scene.add(root);
  const street = new THREE.Group(); // only ever seen through the open doors
  root.add(street);

  const colliders = [];
  const items = [];
  const blockers = [];
  const hangerMatrices = [];
  const mirrors = []; // Reflectors; the try-on avatar is made visible to their cameras
  const tickers = []; // per-frame callbacks

  const M = createMaterials();
  const { neonPink, neonGreen } = M;

  // ---- helpers -------------------------------------------------------------
  function box(w, h, d, mat, x, y, z, { blocker = false, parent = root } = {}) {
    const m = new THREE.Mesh(boxGeo(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    if (blocker) blockers.push(m);
    return m;
  }
  function glow(w, h, d, mat, x, y, z, parent = root) {
    const m = box(w, h, d, mat, x, y, z, { parent });
    m.userData.noShadow = true;
    return m;
  }
  /** Pipe / rod along one axis. */
  function pipe(axis, len, r, mat, x, y, z, parent = root) {
    const g = scaleUv(new THREE.CylinderGeometry(r, r, len, 14), r * 6.3, len);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  /** Sagging cable between two points. */
  function cable(a, b, drop = 0.3, r = 0.012, parent = root) {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * drop, a[2] + (b[2] - a[2]) * t));
    }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 6), M.cable);
    m.userData.noShadow = true;
    parent.add(m);
    return m;
  }
  /** Fake light spill: an additive gradient card. 'linear' is brightest along its bottom edge. */
  function wash(w, h, hex, opacity, x, y, z, rot = [0, 0, 0], kind = 'linear', parent = root) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: glowTexture(kind), color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    m.position.set(x, y, z);
    m.rotation.set(...rot);
    m.userData.noShadow = true;
    m.renderOrder = 1;
    parent.add(m);
    return m;
  }
  /** Flat image stuck to a surface (paint, stains, posters). */
  function decal(w, h, tex, x, y, z, rot, { opacity = 1, parent = root, color = 0xffffff, lit = false } = {}) {
    const Mat = lit ? THREE.MeshStandardMaterial : THREE.MeshBasicMaterial;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new Mat({ map: tex, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, ...(lit ? { roughness: 0.7 } : {}) }),
    );
    m.position.set(x, y, z);
    m.rotation.set(...rot);
    m.userData.noShadow = true;
    parent.add(m);
    return m;
  }
  /** Emissive LED panel in a steel housing. `rotY` turns its face. */
  function screen(w, h, mat, x, y, z, rotY = 0, parent = root) {
    const g = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    face.position.z = 0.031;
    face.userData.noShadow = true;
    g.add(face);
    box(w + 0.08, h + 0.08, 0.06, M.steel, 0, 0, 0, { parent: g });
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    return g;
  }
  const collide = (minX, maxX, minZ, maxZ) => colliders.push({ minX, maxX, minZ, maxZ });

  function place(productId, colorKey, variant, x, y, z, rotY = 0) {
    const item = buildItem(productId, colorKey, variant);
    item.position.set(x, y, z);
    item.rotation.y = rotY;
    item.userData.baseScale = 1;
    root.add(item);
    items.push(item);
    return item;
  }

  // =========================================================================
  // 1. Shell
  // =========================================================================
  // Polished concrete, damp where the rain has been walked in. Samples the planar reflection.
  const floorMat = wet.patch(
    new THREE.MeshStandardMaterial({ ...maps('floor', 1 / 4.2), color: 0x73736f, roughness: 0.62, metalness: 0, envMapIntensity: 0.3 }),
    0.26,
  );
  const floor = new THREE.Mesh(planeGeo(W * 2, D * 2 + T * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.userData.receiveOnly = true;
  root.add(floor);
  wet.hidden.push(floor);

  // Ceiling: corrugated steel deck with an opening for the skylight.
  const SKY = { x0: -1.6, x1: 1.6, z0: -0.5, z1: 2.3 };
  {
    const piece = (x0, x1, z0, z1) => {
      const m = new THREE.Mesh(planeGeo(x1 - x0, z1 - z0), M.deck);
      m.rotation.x = Math.PI / 2;
      m.position.set((x0 + x1) / 2, H, (z0 + z1) / 2);
      m.userData.noShadow = true;
      root.add(m);
    };
    piece(-W, W, -D, SKY.z0);
    piece(-W, W, SKY.z1, D);
    piece(-W, SKY.x0, SKY.z0, SKY.z1);
    piece(SKY.x1, W, SKY.z0, SKY.z1);
  }

  box(W * 2 + T * 2, H, T, M.concrete, 0, H / 2, -D - T / 2, { blocker: true }); // back
  // Left wall, with an opening hidden exactly behind the entrance mirror (see "the yellow room").
  const GAP = { z0: 5.8, z1: 7.8, y0: 0.1, y1: 3.1 };
  {
    const x = -W - T / 2;
    const a = GAP.z0 + D; // back section
    const b = D - GAP.z1; // front section
    box(T, H, a, M.concrete, x, H / 2, -D + a / 2, { blocker: true });
    box(T, H, b, M.concrete, x, H / 2, GAP.z1 + b / 2, { blocker: true });
    box(T, H - GAP.y1, GAP.z1 - GAP.z0, M.concrete, x, GAP.y1 + (H - GAP.y1) / 2, 6.8, { blocker: true });
    box(T, GAP.y0, GAP.z1 - GAP.z0, M.concrete, x, GAP.y0 / 2, 6.8);
  }
  box(T, H, D * 2, M.concrete, W + T / 2, H / 2, 0, { blocker: true }); // right
  collide(-W - T, -W, -D - 2, GAP.z0); // left wall, either side of the mirror opening
  collide(-W - T, -W, GAP.z1, D + 2);
  collide(W, W + 2, -D - 2, D + 2);
  collide(-W - 2, W + 2, -D - 2, -D);
  collide(-W - 2, W + 2, D, D + 2); // front wall + (closed) doors

  // inside face of the front wall
  const FW = 44;
  const FH = 14;
  const fz = D + T / 2;
  const sideW = FW / 2 - doorLeaf;
  for (const s of [-1, 1]) box(sideW, FH, T, M.concreteFacade, s * (doorLeaf + sideW / 2), FH / 2, fz, { blocker: true });
  box(doorLeaf * 2, FH - doorH, T, M.concreteFacade, 0, doorH + (FH - doorH) / 2, fz, { blocker: true });

  // years of water running down the walls
  {
    const g1 = grimeTexture(1);
    const g2 = grimeTexture(2);
    decal(7, 3.2, g1, -4, H - 1.6, -D + 0.012, [0, 0, 0], { opacity: 0.85 });
    decal(7, 3.2, g2, 4.5, H - 1.6, -D + 0.012, [0, 0, 0], { opacity: 0.85 });
    decal(9, 3.4, g2, -W + 0.012, H - 1.7, -3, [0, Math.PI / 2, 0], { opacity: 0.8 });
    decal(6, 3.0, g1, -W + 0.012, H - 1.5, 2.6, [0, Math.PI / 2, 0], { opacity: 0.8 });
    decal(9, 3.4, g1, W - 0.012, H - 1.7, -4, [0, -Math.PI / 2, 0], { opacity: 0.8 });
    decal(8, 3.2, g2, W - 0.012, H - 1.6, 5, [0, -Math.PI / 2, 0], { opacity: 0.8 });
    decal(6, 3.0, g1, -4.5, H - 1.5, D - 0.012, [0, Math.PI, 0], { opacity: 0.8 });
    decal(6, 3.0, g2, 4.5, H - 1.5, D - 0.012, [0, Math.PI, 0], { opacity: 0.8 });
  }

  // Deep expansion joints and tie plates pick up grazing light along each rail.
  for (const s of [-1,1]) {
    const reveal = [];
    for (let z = -8.55; z < 10.7; z += 2.45) {
      if (s < 0 && z > 5.6 && z < 8) continue;
      reveal.push(boxGeo(.02,H,.014).translate(s*7.996,H/2,z));
      for(const y of [.28,2.38,4.52]) {
        reveal.push(new THREE.CylinderGeometry(.026,.026,.015,8).rotateZ(Math.PI/2).translate(s*7.998,y,z+.08));
      }
    }
    const seams = new THREE.Mesh(mergeGeometries(reveal),M.steel);
    root.add(seams);
    const bounce = new THREE.PointLight(0x9ac4ff, 6, 6, 1.8);
    bounce.position.set(s*4.5,3.3,1.5);
    root.add(bounce);
  }

  // floor paint: hazard strip at the threshold + a worn store stencil
  {
    const hz = hazardTexture();
    hz.repeat.set(5, 1);
    decal(doorLeaf * 2 + 0.6, 0.24, hz, 0, 0.004, D - 0.2, [-Math.PI / 2, 0, 0], { opacity: 0.8, lit: true });
    const st = stencilTexture([
      { text: 'RAWSOUL', size: 150, x: 20, y: 96, maxW: 680 },
      { text: 'STORE 001 — SS26', size: 46, x: 24, y: 208, mono: true },
      { rect: [730, 30, 270, 36] }, { rect: [730, 90, 270, 12] }, { rect: [730, 120, 270, 12] },
      { text: '↑', size: 130, x: 830, y: 196 },
    ]);
    decal(3.4, 0.85, st, 0, 0.004, 6.6, [-Math.PI / 2, 0, 0], { opacity: 0.5, lit: true });
  }

  // =========================================================================
  // 2. Entrance doors — hinged on the outer edge, opening outwards (+Z)
  // =========================================================================
  const lintel = glow(doorLeaf * 2 + 0.3, 0.035, 0.035, neonGreen, 0, doorH + 0.12, D + T + 0.02);
  const doorEdge = neonPink.clone();
  const doorTop = neonGreen.clone();
  lintel.material = doorTop;
  for (const s of [-1, 1]) box(0.1, doorH + 0.1, 0.12, M.steel, s * (doorLeaf + 0.05), doorH / 2, D + T);

  function doorLeafGroup(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * doorLeaf, 0, D + T - 0.06);
    const cx = (-side * doorLeaf) / 2;
    const panel = box(doorLeaf - 0.01, doorH, 0.09, M.plateDark, cx, doorH / 2, 0, { parent: pivot });
    panel.userData.dynamic = true;
    for (const z of [-0.048, 0.048]) {
      box(doorLeaf - 0.06, 0.32, 0.008, M.brushed, cx, 0.2, z, { parent: pivot }); // kick plate
      box(doorLeaf - 0.3, 0.012, 0.006, M.steel, cx, 2.2, z, { parent: pivot }); // pressed seams
      box(doorLeaf - 0.3, 0.012, 0.006, M.steel, cx, 1.0, z, { parent: pivot });
    }
    for (const z of [-0.085, 0.085]) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 12), M.chrome);
      h.position.set(-side * (doorLeaf - 0.14), 1.35, z);
      pivot.add(h);
      for (const y of [0.78, 1.92]) pipe('z', 0.05, 0.012, M.chrome, -side * (doorLeaf - 0.14), y, z * 0.75, pivot);
    }
    glow(0.02, doorH - 0.5, 0.01, doorEdge, -side * (doorLeaf - 0.035), doorH / 2, 0.05, pivot);
    glow(0.02, doorH - 0.5, 0.01, doorEdge, -side * (doorLeaf - 0.035), doorH / 2, -0.05, pivot);
    root.add(pivot);
    return pivot;
  }
  const doors = { left: doorLeafGroup(-1), right: doorLeafGroup(1), open: 0 };
  /** 0 = closed, 1 = fully open. */
  doors.set = (t) => {
    doors.open = t;
    doors.left.rotation.y = -t * 1.85;
    doors.right.rotation.y = t * 1.85;
  };

  let entered = false;
  tickers.push(() => {
    if (doors.open > .6) entered = true;
    const gain = entered ? 1 : .054 + doors.open;
    doorEdge.color.copy(neonPink.color).multiplyScalar(gain);
    doorTop.color.copy(neonGreen.color).multiplyScalar(gain);
  });

  // above the door, inside: exit sign + a camera that has seen everything
  {
    const tex = signTexture({ w: 256, h: 96, bg: '#041a00', lines: [{ text: 'EXIT', size: 76, x: 128, y: 74, align: 'center', color: '#a6ff00' }] });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.23), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5), toneMapped: false }));
    sign.position.set(0, doorH + 0.42, D - 0.07);
    sign.rotation.y = Math.PI;
    sign.userData.noShadow = true;
    root.add(sign);
    box(0.68, 0.29, 0.06, M.steel, 0, doorH + 0.42, D - 0.035);
    wash(1.6, 0.9, PALETTE.green, 0.1, 0, doorH + 0.42, D - 0.11, [0, Math.PI, 0], 'radial');

    const cam = new THREE.Group();
    box(0.12, 0.1, 0.26, M.matteBlack, 0, 0, 0, { parent: cam });
    pipe('z', 0.06, 0.035, M.glassDark, 0, 0, 0.15, cam);
    const led = glow(0.014, 0.014, 0.01, neon(0xff2010, 2.6), 0.04, 0.03, 0.132, cam);
    cam.position.set(W - 0.5, H - 0.55, D - 0.5);
    cam.lookAt(0, 1.2, 2);
    root.add(cam);
    pipe('y', 0.5, 0.012, M.steel, W - 0.5, H - 0.27, D - 0.5);
    tickers.push((t) => (led.visible = t % 1.6 < 0.8));
  }

  // During the street shot the solid facade and entrance are all we need.
  // Cache these nodes before the rest of the fixtures are built.
  const entrance = new Set([street, doors.left, doors.right, ...root.children.filter(o => o.position.z >= D)]);

  // =========================================================================
  // 3. Lighting
  // =========================================================================
  // Most of the fill comes from a reflection probe captured in main.js; this just lifts pure black.
  scene.add(new THREE.HemisphereLight(0x9fb4d4, 0x2a2335, 0.76));

  const warmBeam = beamMaterial(PALETTE.warmLight, 0.076);
  const canMatrices = [];
  const up = new THREE.Vector3(0, 1, 0);

  function spot(px, pz, tx, ty, tz, { intensity = 90, angle = 0.5, shadow = false, color = PALETTE.warmLight } = {}) {
    const light = new THREE.SpotLight(color, intensity * LIGHT_GAIN, 14, angle, 0.7, 2);
    light.position.set(px, H - 0.32, pz);
    light.target.position.set(tx, ty, tz);
    if (shadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(q.shadow, q.shadow);
      light.shadow.camera.near = 0.5;
      light.shadow.camera.far = 9;
      light.shadow.bias = -0.0012;
      light.shadow.normalBias = 0.03;
      light.shadow.radius = 3;
    }
    root.add(light, light.target);

    // fixture can + haze shaft, both aligned with the light
    const dir = new THREE.Vector3(tx, ty, tz).sub(light.position);
    const len = dir.length() * 1.12;
    dir.normalize();
    const qn = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().negate());
    canMatrices.push(new THREE.Matrix4().compose(light.position.clone().addScaledVector(dir, -0.02), qn, new THREE.Vector3(1, 1, 1)));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, Math.tan(angle) * len * 0.5, len, 28, 1, true), warmBeam);
    beam.position.copy(light.position).addScaledVector(dir, len / 2);
    beam.quaternion.copy(qn);
    beam.userData.noShadow = true;
    beam.renderOrder = 2;
    root.add(beam);
    // drop rod from the deck
    pipe('y', 0.3, 0.012, M.steel, px, H - 0.15, pz);
    return light;
  }

  spot(0, -1.9, 0, 1.1, -4.2, { intensity: 106, angle: 0.62, shadow: true }); // mannequins
  spot(0, 4.4, 0, 0.8, 3, { intensity: 92, angle: 0.5, shadow: true }); // centre table
  spot(-5.0, 0.6, -7.3, 1.2, 0.2, { intensity: 84, angle: 0.8 }); // left rack
  spot(-5.0, -4.6, -7.3, 1.2, -5.0, { intensity: 84, angle: 0.8 });
  spot(5.0, -4.0, 7.3, 1.2, -4.2, { intensity: 94, angle: 0.85 }); // right rack
  spot(5.0, 4.0, 7.6, 1.1, 4.0, { intensity: 84, angle: 0.85 }); // shelving
  if (q.name !== 'low') {
    spot(-3.4, 0.5, -3.4, 1.0, -0.3, { intensity: 75, angle: 0.32, shadow: true }); // pedestals
    spot(3.4, 0.5, 3.4, 1.0, -0.3, { intensity: 75, angle: 0.32, shadow: true });
  }
  spot(3.6, -7.4, 3.6, 1.0, -9.3, { intensity: 85, angle: 0.6 }); // counter

  // coloured spill from the neon and the LED wall
  const pinkSpill = new THREE.PointLight(PALETTE.pink, 14, 9, 1.8);
  pinkSpill.position.set(0, 3.3, -9.8);
  const greenSpill = new THREE.PointLight(PALETTE.green, 10, 7, 1.8);
  greenSpill.position.set(6.6, 1.4, 4);
  const wallSpill = new THREE.PointLight(PALETTE.pink, 9, 6.5, 1.7);
  wallSpill.position.set(0, 1.9, -4.75);
  root.add(pinkSpill, greenSpill, wallSpill);

  // ---- skylight: cold city light and rain, straight down onto the aisle ------
  {
    const cx = (SKY.x0 + SKY.x1) / 2;
    const cz = (SKY.z0 + SKY.z1) / 2;
    const w = SKY.x1 - SKY.x0;
    const d = SKY.z1 - SKY.z0;
    const WELL = 0.9;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, d), rainGlassMaterial());
    glass.rotation.x = Math.PI / 2;
    glass.position.set(cx, H + WELL, cz);
    glass.userData.noShadow = true;
    root.add(glass);
    // the well + mullions
    box(0.14, WELL + 0.2, d + 0.28, M.steel, SKY.x0 - 0.07, H + WELL / 2 - 0.1, cz);
    box(0.14, WELL + 0.2, d + 0.28, M.steel, SKY.x1 + 0.07, H + WELL / 2 - 0.1, cz);
    box(w, WELL + 0.2, 0.14, M.steel, cx, H + WELL / 2 - 0.1, SKY.z0 - 0.07);
    box(w, WELL + 0.2, 0.14, M.steel, cx, H + WELL / 2 - 0.1, SKY.z1 + 0.07);
    for (const x of [-0.55, 0.55]) box(0.05, 0.08, d, M.steel, cx + x, H + WELL - 0.05, cz).userData.noShadow = true;
    box(w, 0.08, 0.05, M.steel, cx, H + WELL - 0.05, cz).userData.noShadow = true;

    const sky = new THREE.SpotLight(0x9cc4ff, 95 * LIGHT_GAIN, 12, 0.36, 0.9, 1.6);
    sky.position.set(cx, H + 1.6, cz);
    sky.target.position.set(cx + 0.3, 0, cz + 0.2);
    root.add(sky, sky.target);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.1, H + 0.6, 32, 1, true), beamMaterial(0x8fbfff, 0.085));
    shaft.position.set(cx + 0.12, (H + 0.6) / 2, cz + 0.08);
    shaft.userData.noShadow = true;
    shaft.renderOrder = 2;
    root.add(shaft);
  }

  // ---- ceiling services ------------------------------------------------------
  let flickerMat;
  {
    // steel beams across the span
    for (const z of [-8.8, -4.4, 0, 4.4, 8.8]) {
      if (z > SKY.z0 - 0.3 && z < SKY.z1 + 0.3) {
        box(W + SKY.x0 - 0.14, 0.3, 0.16, M.steel, (-W + SKY.x0 - 0.14) / 2, H - 0.15, z);
        box(W - SKY.x1 - 0.14, 0.3, 0.16, M.steel, (W + SKY.x1 + 0.14) / 2, H - 0.15, z);
      } else box(W * 2, 0.3, 0.16, M.steel, 0, H - 0.15, z);
      box(W * 2, 0.02, 0.3, M.steel, 0, H - 0.31, z).visible = !(z > SKY.z0 - 0.3 && z < SKY.z1 + 0.3);
    }
    // main air duct with flanges and outlets
    const DX = -6.15;
    const DY = H - 0.62;
    pipe('z', D * 2 - 0.4, 0.3, M.galvanised, DX, DY, 0);
    for (let z = -D + 1; z < D; z += 2.2) {
      pipe('z', 0.05, 0.325, M.galvanised, DX, DY, z);
      pipe('y', 0.36, 0.008, M.steel, DX - 0.2, H - 0.18, z);
      pipe('y', 0.36, 0.008, M.steel, DX + 0.2, H - 0.18, z);
    }
    for (const z of [-7.5, -2.5, 3.5, 8.5]) {
      box(0.5, 0.16, 0.34, M.galvanised, DX + 0.2, DY - 0.34, z);
      for (let i = 0; i < 5; i++) box(0.44, 0.008, 0.02, M.matteBlack, DX + 0.2, DY - 0.425, z - 0.12 + i * 0.06).userData.noShadow = true;
    }
    // cable tray along the right side, loaded with runs
    const TX = 6.2;
    const TY = H - 0.5;
    for (const s of [-1, 1]) box(0.03, 0.07, D * 2 - 0.6, M.galvanised, TX + s * 0.2, TY, 0);
    for (let z = -D + 0.6; z < D; z += 0.5) box(0.4, 0.015, 0.03, M.galvanised, TX, TY - 0.03, z).userData.noShadow = true;
    for (let z = -D + 1.3; z < D; z += 2.6) for (const s of [-1, 1]) pipe('y', 0.5, 0.008, M.steel, TX + s * 0.21, H - 0.25, z);
    for (const [dx, r] of [[-0.12, 0.022], [-0.06, 0.016], [0.0, 0.026], [0.08, 0.018], [0.13, 0.014]]) pipe('z', D * 2 - 0.7, r, M.cable, TX + dx, TY + r - 0.02, 0).userData.noShadow = true;
    // drops from the tray to the things it feeds
    cable([TX - 0.1, TY, 4], [W - 0.05, 2.4, 4], 0.5);
    cable([TX, TY, -3.5], [W - 0.04, 4.25, -3.5], 0.25);
    cable([TX - 0.1, TY, -9.6], [2.6, 4.25, -D + 0.08], 0.45, 0.014);
    cable([-1.2, 4.9, -D + 0.3], [-2.4, 4.15, -D + 0.07], 0.3);
    cable([1.6, H - 0.33, -4.4], [1.7, 3.42, -5.33], 0.35);
    cable([-1.6, H - 0.33, -4.4], [-1.75, 3.42, -5.33], 0.5, 0.016);
    // sprinkler main
    pipe('z', D * 2 - 0.4, 0.028, new THREE.MeshStandardMaterial({ color: 0x5c0c0c, roughness: 0.5, metalness: 0.4 }), 1.9, H - 0.42, 0);
    for (let z = -D + 1.5; z < D; z += 3) {
      pipe('y', 0.1, 0.012, M.brushed, 1.9, H - 0.49, z);
      pipe('y', 0.012, 0.03, M.brushed, 1.9, H - 0.545, z);
    }
    // conduits on the walls
    for (const y of [3.82, 3.9]) pipe('z', D * 2 - 0.2, 0.018, M.galvanised, W - 0.03, y, 0);
    for (let z = -D + 1; z < D; z += 2.4) box(0.03, 0.14, 0.05, M.galvanised, W - 0.02, 3.86, z);
    pipe('z', 13, 0.02, M.galvanised, -W + 0.03, 4.2, -4.3);
    box(0.08, 0.2, 0.16, M.galvanised, -W + 0.04, 4.2, 2.3);
    pipe('y', H, 0.035, M.galvanised, -W + 0.06, H / 2, D - 0.3);
    pipe('y', H, 0.05, M.galvanised, W - 0.08, H / 2, -D + 0.3);

    // linear tubes: cold, low, and one that has seen better days
    flickerMat = neon(0xcfe2ff, 1.0);
    const tubeMat = neon(0xcfe2ff, 1.0);
    [[-3.2, -5.5, tubeMat], [3.2, -5.5, tubeMat], [-3.2, 6.6, flickerMat], [3.2, 6.6, tubeMat]].forEach(([x, z, mat]) => {
      glow(0.05, 0.03, 4.4, mat, x, H - 0.36, z);
      box(0.14, 0.05, 4.6, M.matteBlack, x, H - 0.33, z).userData.noShadow = true;
      for (const dz of [-1.8, 1.8]) pipe('y', 0.32, 0.006, M.steel, x, H - 0.16, z + dz);
    });
  }

  // =========================================================================
  // 4. Fixtures + stock
  // =========================================================================

  // ---- hanging rails -------------------------------------------------------
  const RAIL_Y = 1.96;
  function rail(x, z0, z1) {
    const len = z1 - z0;
    pipe('z', len, 0.018, M.chrome, x, RAIL_Y, (z0 + z1) / 2);
    for (let z = z0 + 0.15; z <= z1 - 0.1; z += (len - 0.3) / 3) {
      pipe('y', H - RAIL_Y, 0.008, M.steel, x, RAIL_Y + (H - RAIL_Y) / 2, z);
      pipe('y', 0.05, 0.022, M.chrome, x, RAIL_Y + 0.03, z);
    }
  }
  function hang(productId, colorKey, x, z, rotY) {
    const item = place(productId, colorKey, 'hang', x, RAIL_Y - 0.14, z, rotY);
    hangerMatrices.push(new THREE.Matrix4().compose(item.position, item.quaternion, new THREE.Vector3(1, 1, 1)));
  }

  // left wall: jersey + fleece
  rail(-7.15, -7.2, 3.2);
  const leftStock = [
    ['hoodie', 'black'], ['hoodie', 'bone'], ['hoodie', 'pink'], ['tee', 'white'], ['tee', 'black'],
    ['tee', 'green'], ['trousers', 'black'], ['hoodie', 'black'], ['tee', 'white'], ['trousers', 'bone'],
    ['hoodie', 'pink'], ['tee', 'black'], ['hoodie', 'bone'],
  ];
  leftStock.forEach(([id, c], i) => hang(id, c, -7.15, 2.8 - i * 0.8, 0.62));
  glow(0.03, 0.03, 10.4, neonPink, -7.96, 0.06, -2);
  wash(10.4, 1.5, PALETTE.pink, 0.2, -W + 0.014, 0.82, -2, [0, Math.PI / 2, 0]);
  wash(10.4, 0.8, PALETTE.pink, 0.13, -7.55, 0.006, -2, [-Math.PI / 2, 0, -Math.PI / 2]);
  collide(-W, -6.55, -7.5, 3.5);
  // LED ticker above the rail
  {
    const mat = screenMaterial(tickerTexture('RAWSOUL  //  SS26  //  NO GOLD. NO GODS.  //  STORE 001  //  ', '#ff1fa0'), { scroll: [0.035, 0], gain: 1.25, grid: [760, 28], rep: [1.45, 1] });
    screen(9.6, 0.4, mat, -W + 0.035, 2.95, -2, Math.PI / 2);
    wash(9.6, 1.1, PALETTE.pink, 0.1, -W + 0.016, 2.2, -2, [0, Math.PI / 2, Math.PI]);
  }

  // right wall: tailoring
  rail(7.15, -7.8, -0.4);
  const rightStock = [
    ['coat', 'black'], ['coat', 'concrete'], ['dress', 'black'], ['dress', 'white'],
    ['coat', 'black'], ['trousers', 'black'], ['dress', 'black'], ['coat', 'concrete'], ['trousers', 'bone'],
  ];
  rightStock.forEach(([id, c], i) => hang(id, c, 7.15, -0.9 - i * 0.82, -0.62));
  glow(0.03, 0.03, 7.6, neonGreen, 7.96, 0.06, -4.1);
  wash(7.6, 1.3, PALETTE.green, 0.1, W - 0.014, 0.72, -4.1, [0, -Math.PI / 2, 0]);
  collide(6.55, W, -8.1, -0.1);
  // portrait data screens above the tailoring
  [-2.0, -4.1, -6.2].forEach((z, i) => {
    const mat = screenMaterial(dataScreenTexture({ accent: i === 1 ? '#ff1fa0' : '#a6ff00', title: ['SS26', '001', 'RAW'][i], seed: i + 2 }), {
      scroll: [0, i === 1 ? -0.012 : 0.016], gain: 0.9, grid: [110, 220],
    });
    screen(0.95, 1.9, mat, W - 0.035, 3.3, z, -Math.PI / 2);
  });

  // ---- hangers: one instanced mesh for all of them -------------------------
  {
    const hook = new THREE.TorusGeometry(0.035, 0.005, 6, 16, Math.PI * 1.45);
    hook.rotateZ(-Math.PI * 0.22);
    hook.translate(0, 0.105, 0);
    const stem = new THREE.CylinderGeometry(0.005, 0.005, 0.07, 6);
    stem.translate(0, 0.035, 0);
    const bar = new THREE.BoxGeometry(0.44, 0.016, 0.02);
    const geo = mergeGeometries([hook, stem, bar]);
    const hangers = new THREE.InstancedMesh(geo, M.chrome, hangerMatrices.length);
    hangerMatrices.forEach((m, i) => hangers.setMatrixAt(i, m));
    root.add(hangers);
  }

  // ---- shelving on the right wall ------------------------------------------
  {
    const z0 = 1.4;
    const z1 = 6.6;
    const cx = 7.72;
    const levels = [0.5, 1.12, 1.74];
    const boards = new THREE.InstancedMesh(boxGeo(0.52, 0.04, z1 - z0), M.plateDark, levels.length);
    levels.forEach((y, i) => boards.setMatrixAt(i, new THREE.Matrix4().makeTranslation(cx, y, (z0 + z1) / 2)));
    root.add(boards);
    blockers.push(boards);
    const ups = [];
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 4) ups.push(z);
    const uprights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 2.3, 0.04), M.steel, ups.length);
    ups.forEach((z, i) => uprights.setMatrixAt(i, new THREE.Matrix4().makeTranslation(7.48, 1.15, z)));
    root.add(uprights);
    for (const l of [1, 2]) {
      glow(0.02, 0.012, z1 - z0, neonGreen, 7.94, levels[l] - 0.035, (z0 + z1) / 2);
      wash(z1 - z0, 0.5, PALETTE.green, 0.16, W - 0.014, levels[l] - 0.3, (z0 + z1) / 2, [0, -Math.PI / 2, Math.PI]);
    }

    const face = -Math.PI / 2; // front of the item towards the aisle (-X)
    const top = (l) => levels[l] + 0.02;
    const stock = [
      ['sneaker', 'white', 0, 2.0], ['sneaker', 'black', 0, 3.2], ['sneaker', 'green', 0, 4.4], ['sneaker', 'white', 0, 5.7],
      ['bag', 'black', 1, 2.1], ['knit', 'bone', 1, 3.25], ['bag', 'pink', 1, 4.5], ['knit', 'black', 1, 5.75],
      ['cap', 'black', 2, 2.0], ['knit', 'concrete', 2, 3.2], ['cap', 'pink', 2, 4.4], ['bag', 'green', 2, 5.7],
    ];
    const tagTex = {};
    for (const [id, color, level, z] of stock) {
      place(id, color, 'display', cx, top(level), z, face);
      // e-ink label clipped to the shelf edge
      tagTex[id] ??= priceTagTexture(PRODUCTS[id].name, formatPrice(PRODUCTS[id].price));
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.045), new THREE.MeshStandardMaterial({ map: tagTex[id], roughness: 0.5, emissive: 0xffffff, emissiveMap: tagTex[id], emissiveIntensity: 0.12 }));
      tag.position.set(cx - 0.262, levels[level] - 0.036, z + 0.24);
      tag.rotation.y = -Math.PI / 2;
      tag.userData.noShadow = true;
      root.add(tag);
    }
    collide(7.35, W, z0 - 0.1, z1 + 0.1);
  }

  // Soft contact under the stock on these non-shadow-casting shelves.
  const shade = new THREE.MeshBasicMaterial({map: glowTexture('radial'),color:0xffffff,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor,
    transparent:true, depthWrite:false});
  for (const o of items) {
    if (o.userData.variant !== 'display') continue;
    const spot = new THREE.Mesh(new THREE.PlaneGeometry(.5,.71), shade);
    spot.position.copy(o.position);
    spot.position.y += .002;
    spot.rotation.x = -Math.PI/2;
    root.add(spot);
  }

  // ---- centre table --------------------------------------------------------
  gallery({root,M,box,glow,pipe,wash,decal,blockers});
  place('knit', 'black', 'display', -0.9, 0.772, 3.1, 0.12);
  place('knit', 'bone', 'display', -0.45, 0.772, 2.85, -0.08);
  place('bag', 'pink', 'display', 0.15, 0.772, 3.0, -0.2);
  place('sneaker', 'green', 'display', 0.72, 0.772, 3.15, -1.2);
  place('cap', 'white', 'display', 1.05, 0.772, 2.75, 0.5);
  collide(-1.3, 1.3, 2.4, 3.6);

  place('bag', 'green', 'display', -3.4, 1.006, -0.3, 0.45);
  place('sneaker', 'white', 'display', 3.4, 1.006, -0.3, -1.0);
  collide(-3.7, -3.1, -0.6, 0);
  collide(3.1, 3.7, -0.6, 0);

  // ---- mannequin podium + LED wall on the backdrop slab ----------------------
  [
    ['coat', 'black', -1.45, 0.18],
    ['puffer', 'green', 0, 0],
    ['dress', 'white', 1.45, -0.18],
  ].forEach(([id, c, x, r]) => {
    const m = buildMannequin();
    m.position.set(x, 0.3, -4.2);
    m.rotation.y = r;
    root.add(m);
    place(id, c, 'worn', x, 0.3, -4.2, r);
  });
  collide(-2.4, 2.4, -5.6, -3.3);

  // ---- back wall: neon wordmark, link buttons, counter ------------------------
  {
    const geo = new TextGeometry(BRAND.name, { font, size: 0.78, depth: 0.05, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
    geo.center();
    const sign = new THREE.Mesh(geo, neonPink);
    sign.position.set(0, 3.75, -D + 0.14);
    sign.userData.noShadow = true;
    root.add(sign);
    // raceway behind the letters + standoffs
    box(5.2, 0.12, 0.06, M.steel, 0, 3.75, -D + 0.05);
    for (let x = -2.4; x <= 2.41; x += 0.8) pipe('z', 0.1, 0.012, M.chrome, x, 3.75, -D + 0.09);
    wash(9, 4.4, PALETTE.pink, 0.34, 0, 3.75, -D + 0.02, [0, 0, 0], 'radial');
  }
  // link buttons under the sign: picked like products, but they open a URL
  BRAND.links.forEach((link, i) => {
    const BW = 1.25;
    const BH = 0.26;
    const btn = new THREE.Group();
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.4, metalness: 0.6 });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(BW, BH, 0.06), plateMat);
    const tex = signTexture({
      w: 1024, h: 212, bg: '#060606',
      lines: [{ text: link.label + '  ↗', size: 78, x: 512, y: 133, align: 'center', maxW: 940 }],
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(BW - 0.02, BH - 0.02), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.25, 1.25, 1.25) }));
    face.position.z = 0.032;
    face.userData.noShadow = true;
    const line = new THREE.Mesh(new THREE.BoxGeometry(BW, 0.012, 0.012), i ? neonPink : neonGreen);
    line.position.set(0, -BH / 2 - 0.012, 0.03);
    line.userData.noShadow = true;
    btn.add(plate, face, line);
    btn.position.set((i - (BRAND.links.length - 1) / 2) * (BW + 0.12), 2.95, -D + 0.03);
    plateMat.userData.baseEmissive = 0x000000;
    plateMat.userData.baseIntensity = 1;
    btn.userData = { link, mats: [plateMat], hoverScale: 1.04 };
    root.add(btn);
    items.push(btn);
  });

  // counter: concrete block, black glass top, terminal and a hologram of the mark
  let holo;
  box(3.0, 1.05, 0.8, M.concreteDark, 3.6, 0.525, -9.3, { blocker: true });
  box(3.1, 0.05, 0.9, M.gloss, 3.6, 1.075, -9.3);
  glow(3.0, 0.012, 0.012, neonGreen, 3.6, 0.03, -8.892);
  place('cap', 'black', 'display', 3.0, 1.1, -9.25, 0.3);
  place('knit', 'bone', 'display', 4.3, 1.1, -9.3, -0.15);
  {
    // terminal
    const t = new THREE.Group();
    box(0.34, 0.24, 0.02, M.steel, 0, 0.17, 0, { parent: t });
    const mat = screenMaterial(dataScreenTexture({ accent: '#a6ff00', title: 'PAY', seed: 9 }), { scroll: [0, 0.03], gain: 0.8, grid: [80, 56], rep: [1, 0.36] });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.21), mat);
    scr.position.set(0, 0.17, 0.011);
    scr.userData.noShadow = true;
    t.add(scr);
    pipe('y', 0.06, 0.02, M.steel, 0, 0.03, -0.02, t);
    pipe('y', 0.012, 0.07, M.steel, 0, 0.006, -0.02, t);
    t.position.set(2.42, 1.1, -9.36);
    t.rotation.set(-0.2, 0.25, 0);
    root.add(t);
    // hologram puck
    pipe('y', 0.03, 0.09, M.steel, 3.65, 1.115, -9.42);
    pipe('y', 0.006, 0.07, neon(PALETTE.green, 1.6), 3.65, 1.131, -9.42).userData.noShadow = true;
    const ring = new THREE.TorusGeometry(0.11, 0.025, 10, 40);
    const slab = new THREE.BoxGeometry(0.042, 0.39, 0.042);
    slab.rotateZ(-0.62);
    holo = new THREE.Mesh(mergeGeometries([ring, slab]), holoMaterial(PALETTE.green));
    holo.position.set(3.65, 1.46, -9.42);
    holo.userData.noShadow = true;
    root.add(holo);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.05, 0.42, 20, 1, true), beamMaterial(PALETTE.green, 0.22));
    cone.rotation.x = Math.PI; // wide end up
    cone.position.set(3.65, 1.34, -9.42);
    cone.userData.noShadow = true;
    root.add(cone);
  }
  collide(2.0, 5.2, -9.8, -8.8);

  // ---- the take: a pallet of banded cash behind the counter ----------------
  {
    const X = 4.35;
    const Z = -10.7;
    const BW = 0.165; // one bundle
    const BH = 0.05;
    const BD = 0.072;
    const NX = 4;
    const NZ = 6;
    const NY = 8; // low enough to stay out of sight behind the counter
    box(NX * BW + 0.12, 0.1, NZ * BD + 0.12, M.matteBlack, X, 0.05, Z, { blocker: true }); // pallet

    const edge = new THREE.MeshStandardMaterial({ color: 0xcfd8c4, roughness: 0.9 });
    const face = new THREE.MeshStandardMaterial({ map: banknoteTexture(), roughness: 0.8 });
    const geo = new THREE.BoxGeometry(BW * 0.97, BH * 0.94, BD * 0.95);
    const loose = 14;
    // only the visible shell of the block is instanced, plus a loose heap on top
    const spots = [];
    for (let y = 0; y < NY; y++)
      for (let x = 0; x < NX; x++)
        for (let z = 0; z < NZ; z++)
          if (y === NY - 1 || x === 0 || x === NX - 1 || z === NZ - 1) spots.push([x, y, z]);
    const cash = new THREE.InstancedMesh(geo, [edge, edge, face, face, edge, edge], spots.length + loose);
    const m = new THREE.Matrix4();
    const qn = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    spots.forEach(([x, y, z], i) => {
      e.set(0, (Math.random() - 0.5) * 0.05, 0);
      p.set((x - (NX - 1) / 2) * BW + (Math.random() - 0.5) * 0.006, 0.1 + BH / 2 + y * BH, (z - (NZ - 1) / 2) * BD + (Math.random() - 0.5) * 0.006);
      cash.setMatrixAt(i, m.compose(p, qn.setFromEuler(e), one));
    });
    const top = 0.1 + NY * BH;
    for (let i = 0; i < loose; i++) {
      e.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI, (Math.random() - 0.5) * 0.5);
      const r = Math.random() * 0.2;
      const a = Math.random() * Math.PI * 2;
      p.set(Math.cos(a) * r * 1.3, top + 0.03 + (0.2 - r) * 0.5 * Math.random(), Math.sin(a) * r * 0.8);
      cash.setMatrixAt(spots.length + i, m.compose(p, qn.setFromEuler(e), one));
    }
    const stack = new THREE.Group();
    stack.add(cash);
    stack.position.set(X, 0, Z);
    for (const mat of [edge, face]) {
      mat.userData.baseEmissive = 0x000000;
      mat.userData.baseIntensity = 1;
    }
    stack.userData = { action: 'steal', tooltip: 'STEAL THE MONEY?', mats: [edge, face], hoverScale: 1.03, glow: 0.55 };
    root.add(stack);
    items.push(stack);
    collide(X - NX * BW / 2 - 0.08, X + NX * BW / 2 + 0.08, Z - 0.5, Z + NZ * BD / 2 + 0.08);
  }

  fittingLights({box,glow,pipe,decal,wash,M});
  // ---- fitting rooms (back-left) -------------------------------------------
  // Front partition, built around a real doorway (x -7.375 … -6.425) into the left cubicle.
  const DOOR_X0 = -7.375;
  const DOOR_W = 0.95;
  const DOOR_H = 2.3;
  const FRONT_Z = -9.15;
  box(W + DOOR_X0, 3.0, 0.15, M.plateDark, (-W + DOOR_X0) / 2, 1.5, FRONT_Z, { blocker: true }); // left of the door
  box(2.925, 3.0, 0.15, M.plateDark, -4.9625, 1.5, FRONT_Z, { blocker: true }); // right of the door
  box(DOOR_W, 3.0 - DOOR_H, 0.15, M.plateDark, DOOR_X0 + DOOR_W / 2, DOOR_H + (3.0 - DOOR_H) / 2, FRONT_Z, { blocker: true }); // lintel
  box(0.15, 3.0, 1.85, M.plateDark, -3.5, 1.5, -10.07, { blocker: true });
  box(0.12, 3.0, 1.85, M.plateDark, -5.9, 1.5, -10.07, { blocker: true }); // cubicle side wall
  box(4.6, 0.05, 0.2, M.steel, -5.75, 3.02, FRONT_Z); // cap rail

  // The cubicle door: hinged on its left edge, swings inwards. Click to open / close.
  const fitting = (() => {
    const pivot = new THREE.Group();
    pivot.position.set(DOOR_X0, 0, FRONT_Z);
    const mat = new THREE.MeshStandardMaterial({ ...maps('plate', 1 / 1.2, 1 / 1.2, { metal: true }), color: 0x77797c, roughness: 0.7, metalness: 1 }); // brushed steel
    mat.userData.baseEmissive = 0x000000;
    mat.userData.baseIntensity = 1;
    box(DOOR_W - 0.02, DOOR_H, 0.05, mat, DOOR_W / 2, DOOR_H / 2, 0, { parent: pivot });
    for (const z of [-0.045, 0.045]) box(0.03, 0.3, 0.04, M.steel, DOOR_W - 0.12, 1.1, z, { parent: pivot });
    glow(0.05, 0.012, 0.006, neonGreen, DOOR_W - 0.12, 1.34, 0.03, pivot); // "vacant" light
    root.add(pivot);
    items.push(pivot);

    // solid while the door is shut; parked far away while it is open
    const collider = { minX: DOOR_X0, maxX: DOOR_X0 + DOOR_W, minZ: -9.25, maxZ: -9.0 };
    colliders.push(collider);
    const state = { open: false, angle: 0 };
    pivot.userData = { action: 'door', tooltip: 'OPEN FITTING ROOM', mats: [mat], hoverScale: 1, glow: 0.12 };

    return {
      /** @param pos player position; returns false if the door cannot move right now */
      toggle(pos) {
        // never shut the door on someone standing in the doorway
        const inDoorway = pos.x > DOOR_X0 - 0.4 && pos.x < DOOR_X0 + DOOR_W + 0.4 && pos.z > -9.75 && pos.z < -8.55;
        if (state.open && inDoorway) return false;
        state.open = !state.open;
        collider.minZ = state.open ? 999 : -9.25;
        collider.maxZ = state.open ? 999 : -9.0;
        pivot.userData.tooltip = state.open ? 'CLOSE THE DOOR' : 'OPEN FITTING ROOM';
        return true;
      },
      update(dt) {
        const target = state.open ? 1.5 : 0;
        state.angle += (target - state.angle) * Math.min(1, dt * 6);
        pivot.rotation.y = state.angle;
      },
    };
  })();

  const mirrorOpts = (w, h) => ({
    textureWidth: Math.round((q.mirror * w) / Math.max(w, h)),
    textureHeight: Math.round((q.mirror * h) / Math.max(w, h)),
    color: 0xc4c4c4,
    clipBias: 0.003,
    multisample: q.msaa ? 4 : 0,
  });
  function mirror(w, h, x, y, z, rotY = 0) {
    // The light bar above the glass casts a soft key onto the outfit.
    if (z > -10) {
      const key = new THREE.PointLight(0xe4efff, 4.7, 4.4, 1.8);
      key.position.set(x+.38*Math.sin(rotY),y+h/2-.16,z+.38*Math.cos(rotY));
      root.add(key);
    }
    const m = guardMirror(new Reflector(new THREE.PlaneGeometry(w, h), mirrorOpts(w, h)));
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.userData.noShadow = true;
    root.add(m);
    mirrors.push(m);
    return m;
  }

  // inside the cubicle: mirror on the back wall, bench, hooks, its own light
  {
    mirror(1.3, 2.3, -7.05, 1.2, -D + 0.04);
    box(1.4, 2.4, 0.03, M.steel, -7.05, 1.2, -D + 0.015);
    for (const s of [-1, 1]) glow(0.02, 2.3, 0.02, M.neonWhite, -7.05 + s * 0.68, 1.2, -D + 0.045); // vanity strips
    box(0.4, 0.4, 0.9, M.concreteDark, -6.16, 0.2, -10.5, { blocker: true }); // bench
    box(0.42, 0.05, 0.92, M.leather, -6.16, 0.425, -10.5);
    collide(-6.36, -5.9, -D, -10.0);

    // a small gift on the bench: picked like a product, opens a link
    {
      const gift = new THREE.Group();
      const S = 0.2;
      const paper = new THREE.MeshPhysicalMaterial({ color: 0x0c0c0c, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
      const ribbon = new THREE.MeshStandardMaterial({ color: PALETTE.pink, roughness: 0.4, emissive: PALETTE.pink, emissiveIntensity: 0.35 });
      const part = (w, h, d, mat, x, y, z) => box(w, h, d, mat, x, y, z, { parent: gift });
      part(S, S * 0.72, S, paper, 0, S * 0.36, 0); // box
      part(S * 1.06, S * 0.2, S * 1.06, paper, 0, S * 0.8, 0); // lid
      part(S * 1.08, S * 0.905, S * 0.16, ribbon, 0, S * 0.455, 0); // ribbon, both ways
      part(S * 0.16, S * 0.905, S * 1.08, ribbon, 0, S * 0.455, 0);
      for (const s of [-1, 1]) {
        const loop = new THREE.Mesh(new THREE.TorusGeometry(S * 0.17, S * 0.05, 8, 18), ribbon);
        loop.position.set(s * S * 0.17, S * 0.99, 0);
        loop.rotation.set(0, 0, s * 0.5);
        gift.add(loop);
      }
      gift.position.set(-6.16, 0.45, -10.45);
      gift.rotation.y = 0.35;
      for (const m of [paper, ribbon]) {
        m.userData.baseEmissive = m.emissive.getHex();
        m.userData.baseIntensity = m.emissiveIntensity;
      }
      gift.userData = { link: BRAND.gift, once: true, mats: [paper, ribbon], hoverScale: 1.12 }; // taken after one click
      root.add(gift);
      items.push(gift);
    }
    for (const z of [-9.7, -10.0]) pipe('x', 0.12, 0.012, M.chrome, -W + 0.06, 1.75, z);
    glow(0.02, 0.02, 1.7, neonGreen, -5.975, 2.85, -10.07);
    const lamp = new THREE.PointLight(PALETTE.warmLight, 2.2, 4.5, 1.8);
    lamp.position.set(-6.6, 2.8, -10.35);
    root.add(lamp);
  }
  glow(0.95, 0.025, 0.025, neonPink, -6.9, 2.4, -9.06);
  glow(1.2, 0.025, 0.025, neonPink, -4.75, 2.52, -9.06);
  mirror(1.2, 2.4, -4.75, 1.25, -9.06); // full-length try-on mirror next to the cubicle
  for (const x of [-5.37, -4.13]) box(0.04, 2.48, 0.04, M.steel, x, 1.25, -9.06);
  {
    const tex = signTexture({
      w: 512, h: 128, bg: '#050505',
      lines: [{ text: 'FITTING', size: 78, x: 256, y: 92, align: 'center' }],
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.375), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.2, 1.2, 1.2) }));
    sign.position.set(-5.82, 2.72, -9.07);
    sign.userData.noShadow = true;
    root.add(sign);
  }
  collide(-W, DOOR_X0, -9.25, -9.0); // front partition, left of the door
  collide(DOOR_X0 + DOOR_W, -3.4, -9.25, -9.0); // front partition, right of the door
  collide(-5.96, -3.4, -D, -9.0); // everything beside the cubicle stays solid

  // ---- mirror (left wall, near the entrance) -------------------------------
  {
    mirror(2.0, 3.0, -W + 0.05, 1.6, 6.8, Math.PI / 2);
    // frame only — there is no wall behind the glass
    for (const z of [5.77, 7.83]) box(0.05, 3.12, 0.06, M.steel, -W + 0.02, 1.6, z);
    for (const y of [0.07, 3.13]) box(0.05, 0.06, 2.12, M.steel, -W + 0.02, y, 6.8);
    glow(0.02, 0.02, 2.0, M.neonCold, -W + 0.06, 3.19, 6.8);
  }

  // ---- the yellow room: behind the entrance mirror ---------------------------
  // A square, humming, wallpapered nowhere. Walk into the mirror to get there.
  const yellowRoom = { minX: -W - T - 8, maxX: -W - T, minZ: 2.8, maxZ: 10.8 };
  let party; // the red button's doing — assigned below
  {
    const R = yellowRoom;
    const SIZE = R.maxX - R.minX;
    const RH = GAP.y1;
    const cx = (R.minX + R.maxX) / 2;
    const cz = (R.minZ + R.maxZ) / 2;
    // Evenly lit, as if by the ceiling panels: the surfaces carry most of their own glow,
    // and two real lamps give the relief something to catch.
    const roomMats = []; // dimmed when the lights go out
    const lit = (map, glowAmt, extra = {}) => {
      const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: glowAmt, roughness: 0.95, envMapIntensity: 0, ...extra });
      roomMats.push({ mat, glow: glowAmt });
      return mat;
    };
    const plane = (w, h, mat, x, y, z, rx, ry) => {
      const m = new THREE.Mesh(planeGeo(w, h), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      m.userData.noShadow = true;
      root.add(m);
      return m;
    };
    const paperTex = wallpaperTexture();
    const paperBump = maps('wallpaper', 0.8, 0.8, { diff: false });
    const paper = lit(paperTex, 0.34, { normalMap: paperBump.normalMap, roughnessMap: paperBump.roughnessMap });
    plane(SIZE, RH, paper, R.minX, RH / 2, cz, 0, Math.PI / 2); // far wall
    plane(SIZE, RH, paper, cx, RH / 2, R.minZ, 0, 0);
    plane(SIZE, RH, paper, cx, RH / 2, R.maxZ, 0, Math.PI);
    // wall shared with the boutique, either side of the opening
    const wa = GAP.z0 - R.minZ;
    const wb = R.maxZ - GAP.z1;
    plane(wa, RH, paper, R.maxX - 0.005, RH / 2, R.minZ + wa / 2, 0, -Math.PI / 2);
    plane(wb, RH, paper, R.maxX - 0.005, RH / 2, GAP.z1 + wb / 2, 0, -Math.PI / 2);
    plane(GAP.z1 - GAP.z0, GAP.y0, paper, R.maxX - 0.005, GAP.y0 / 2, 6.8, 0, -Math.PI / 2);
    // damp carpet: the scan, pushed towards the same sick yellow
    const carpet = maps('carpet', 1 / 1.6);
    const carpetMat = new THREE.MeshStandardMaterial({ ...carpet, color: 0xead975, emissive: 0x9a8742, emissiveMap: carpet.map, emissiveIntensity: 0.94, roughness: 1, envMapIntensity: 0 });
    roomMats.push({ mat: carpetMat, glow: 0.94 });
    plane(SIZE, SIZE, carpetMat, cx, 0.001, cz, -Math.PI / 2, 0);
    const tiles = ceilingTileTexture();
    tiles.repeat.set(1 / 0.6, 1 / 0.6);
    plane(SIZE, SIZE, lit(tiles, 0.42), cx, RH, cz, Math.PI / 2, 0);
    // skirting board
    const skirt = new THREE.MeshStandardMaterial({ color: 0x8d7a2e, roughness: 0.6, emissive: 0x8d7a2e, emissiveIntensity: 0.2, envMapIntensity: 0 });
    roomMats.push({ mat: skirt, glow: 0.2 });
    box(0.02, 0.09, SIZE, skirt, R.minX + 0.01, 0.045, cz);
    box(SIZE, 0.09, 0.02, skirt, cx, 0.045, R.minZ + 0.01);
    box(SIZE, 0.09, 0.02, skirt, cx, 0.045, R.maxZ - 0.01);
    // fluorescent panels
    const panel = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.6, 1.15), toneMapped: false, fog: false });
    for (const x of [-2.4, 0, 2.4]) for (const z of [-2.4, 0, 2.4]) plane(1.2, 0.6, panel, cx + x, RH - 0.01, cz + z, Math.PI / 2, 0);

    collide(R.minX - 1, R.minX, R.minZ - 1, R.maxZ + 1);
    collide(R.minX - 1, R.maxX, R.minZ - 1, R.minZ);
    collide(R.minX - 1, R.maxX, R.maxZ, R.maxZ + 1);

    const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.1,2.4), shade);
    contact.rotation.x = -Math.PI/2;
    contact.position.set(cx,.003,cz);
    root.add(contact);
    // ---- table + the red button --------------------------------------------
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xe3c62f, roughness: 0.5, envMapIntensity: 0 });
    box(1.2, 0.06, 0.8, tableMat, cx, 0.75, cz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.06, 0.72, 0.06, tableMat, cx + sx * 0.54, 0.36, cz + sz * 0.34);
    collide(cx - 0.6, cx + 0.6, cz - 0.4, cz + 0.4);

    const button = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.05, 32), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5, metalness: 0.4 }));
    housing.position.y = 0.025;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.008, 8, 32), M.chrome);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.052;
    const capMat = new THREE.MeshPhysicalMaterial({ color: 0xe01010, roughness: 0.25, clearcoat: 1, emissive: 0xe01010, emissiveIntensity: 0.35 });
    capMat.userData.baseEmissive = 0xe01010;
    capMat.userData.baseIntensity = 0.35;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.05, 32), capMat);
    cap.position.y = 0.07;
    button.add(housing, collar, cap);
    button.position.set(cx, 0.78, cz);
    housing.material.userData.baseEmissive = 0;
    housing.material.userData.baseIntensity = 1;
    button.userData = { action: 'party', tooltip: "DON'T TOUCH!", mats: [housing.material], glow: .23, hoverScale: 1.08 };
    root.add(button);
    items.push(button);

    // ---- party mode --------------------------------------------------------
    const project = installation({root,box,pipe,decal,M,cx,cz});
    const BALL_Y = 2.2;
    const ball = new THREE.Group();
    const mirrorBall = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.28, 3),
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08, flatShading: true, envMapIntensity: 4 }),
    );
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 8), M.steel);
    rod.position.y = 0.98;
    ball.add(mirrorBall, rod);
    ball.position.set(cx, RH + 0.5, cz);
    ball.visible = false;
    root.add(ball);
    // The room's two lamps: tube-yellow until the button is hit, then pink and green, circling the ball.
    const TUBE = new THREE.Color(0xffe9a0);
    const lampA = new THREE.PointLight(TUBE, 3.2, 5.5, 1.6);
    const lampB = new THREE.PointLight(TUBE, 3.2, 5.5, 1.6);
    const homeA = new THREE.Vector3(cx - 1, RH - 0.4, cz - 2);
    const homeB = new THREE.Vector3(cx - 1, RH - 0.4, cz + 2);
    lampA.position.copy(homeA);
    lampB.position.copy(homeB);
    root.add(lampA, lampB);
    const PINK = new THREE.Color(PALETTE.pink);
    const GREEN = new THREE.Color(PALETTE.green);

    // light spots thrown around the room: each is a ray from the ball, landed on a wall
    const DOTS = 170;
    const dotGeo = new THREE.CircleGeometry(0.075, 12);
    const dots = new THREE.InstancedMesh(
      dotGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
      DOTS,
    );
    dots.frustumCulled = false;
    dots.visible = false;
    dots.userData.noShadow = true;
    const dirs = [];
    const swatch = [PALETTE.pink, PALETTE.green, 0xffffff, 0x00e5ff, 0xfff04a];
    const tint = new THREE.Color();
    for (let i = 0; i < DOTS; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      dirs.push(new THREE.Vector3(Math.cos(a) * s, u, Math.sin(a) * s));
      dots.setColorAt(i, tint.set(swatch[i % swatch.length]).multiplyScalar(1.6));
    }
    root.add(dots);

    const FACE = { // inward-facing orientation for a spot on each surface
      x0: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)),
      x1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)),
      y0: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
      y1: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
      z0: new THREE.Quaternion(),
      z1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)),
    };
    const m4 = new THREE.Matrix4();
    const d = new THREE.Vector3();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const UP = new THREE.Vector3(0, 1, 0);
    const state = { on: false, k: 0, spin: 0, press: 0 };

    party = {
      toggle() {
        state.on = !state.on;
        state.press = 1;
        return state.on;
      },
      update(dt, t) {
        // button cap springs back after a press
        state.press = Math.max(0, state.press - dt * 5);
        cap.position.y = 0.07 - 0.03 * state.press;

        const target = state.on ? 1 : 0;
        if (state.k === target && !state.on) return;
        state.k += Math.sign(target - state.k) * Math.min(Math.abs(target - state.k), dt * 0.9);
        const k = state.k;
        project(t,k);

        // lights out
        const dim = 1 - Math.min(k * 2.5, 1);
        for (const { mat, glow: gl } of roomMats) {
          mat.emissiveIntensity = gl * dim;
          mat.color.setScalar(0.1 + 0.9 * dim);
        }
        carpetMat.color.set(0xead975).multiplyScalar(0.1 + 0.9 * dim);
        skirt.color.set(0x8d7a2e).multiplyScalar(0.1 + 0.9 * dim);
        panel.color.setRGB(1.7, 1.6, 1.15).multiplyScalar(0.03 + 0.97 * dim);
        tableMat.color.set(0xe3c62f).multiplyScalar(0.25 + 0.75 * dim);

        // the ball comes down, spinning
        const drop = k * k * (3 - 2 * k);
        ball.visible = dots.visible = k > 0.001;
        ball.position.y = RH + 0.5 + (BALL_Y - RH - 0.5) * drop;
        state.spin += dt * 0.55;
        mirrorBall.rotation.y = state.spin;
        const beat = 0.75 + 0.25 * Math.cos(t * 2 * Math.PI * 122 / 60);
        const mix = Math.min(k * 2, 1);
        lampA.color.lerpColors(TUBE, PINK, mix);
        lampB.color.lerpColors(TUBE, GREEN, mix);
        lampA.intensity = 3.2 * dim + 9 * k * beat;
        lampB.intensity = 3.2 * dim + 9 * k * (1.5 - beat);
        p.set(cx + Math.cos(t * 1.3) * 0.7, ball.position.y + 0.1, cz + Math.sin(t * 1.3) * 0.7);
        lampA.position.lerpVectors(homeA, p, mix);
        p.set(cx - Math.cos(t * 1.3) * 0.7, ball.position.y - 0.1, cz - Math.sin(t * 1.3) * 0.7);
        lampB.position.lerpVectors(homeB, p, mix);

        // throw the spots
        dots.material.opacity = Math.max(0, k * 1.6 - 0.6);
        const B = ball.position;
        for (let i = 0; i < DOTS; i++) {
          d.copy(dirs[i]).applyAxisAngle(UP, state.spin);
          const tx = d.x > 0 ? (R.maxX - B.x) / d.x : (R.minX - B.x) / d.x;
          const ty = d.y > 0 ? (RH - B.y) / d.y : -B.y / d.y;
          const tz = d.z > 0 ? (R.maxZ - B.z) / d.z : (R.minZ - B.z) / d.z;
          const tt = Math.min(tx, ty, tz);
          p.copy(B).addScaledVector(d, tt - 0.02);
          const face = tt === tx ? (d.x > 0 ? FACE.x1 : FACE.x0) : tt === ty ? (d.y > 0 ? FACE.y1 : FACE.y0) : d.z > 0 ? FACE.z1 : FACE.z0;
          // nothing lands in the opening back to the store
          const inGap = face === FACE.x1 && p.z > GAP.z0 && p.z < GAP.z1;
          sc.setScalar(inGap ? 0 : 0.7 + tt * 0.22);
          dots.setMatrixAt(i, m4.compose(p, face, sc));
        }
        dots.instanceMatrix.needsUpdate = true;
      },
    };
  }

  // ---- bench + lightbox poster (right wall, near the entrance) ---------------
  box(0.7, 0.4, 2.2, M.concreteDark, 7.35, 0.2, 8.9, { blocker: true });
  box(0.72, 0.06, 2.22, M.leather, 7.35, 0.43, 8.9);
  collide(6.9, W, 7.7, 10.1);
  {
    const tex = signTexture({
      w: 512, h: 720, bg: '#f2f2ee',
      lines: [
        { rect: [0, 0, 512, 16], color: '#ff1fa0' },
        { text: 'RAW', size: 210, x: 28, y: 250, color: '#0a0a0a', maxW: 460 },
        { text: 'SOUL', size: 210, x: 28, y: 430, color: '#0a0a0a', maxW: 460 },
        { rect: [28, 470, 456, 10], color: '#0a0a0a' },
        { text: BRAND.byline, size: 40, x: 28, y: 526, color: '#0a0a0a', maxW: 456 },
        { text: 'SS26 — NO GOLD. NO GODS.', size: 22, x: 28, y: 572, color: '#0a0a0a', mono: true, weight: 400 },
        { text: 'STORE 001 / CONCRETE, STEEL, CLOTH', size: 22, x: 28, y: 604, color: '#0a0a0a', mono: true, weight: 400 },
        { rect: [28, 640, 120, 44], color: '#a6ff00' },
      ],
    });
    // backlit: the print glows a little, the frame does not
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.53), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.38 }));
    poster.rotation.y = -Math.PI / 2;
    poster.position.set(W - 0.075, 2.3, 8.9);
    poster.userData.noShadow = true;
    root.add(poster);
    box(0.07, 2.63, 1.9, M.steel, W - 0.035, 2.3, 8.9);
  }

  // ---- back-of-house clutter by the door: flight cases, extinguisher ---------
  {
    box(0.9, 0.55, 0.6, M.plateDark, 5.75, 0.275, 10.5, { blocker: true });
    box(0.7, 0.42, 0.5, M.plate, 5.7, 0.76, 10.52).rotation.y = 0.12;
    for (const [x, y] of [[5.33, 0.03], [6.17, 0.03], [5.33, 0.52], [6.17, 0.52]]) box(0.06, 0.06, 0.62, M.brushed, x, y, 10.5);
    collide(5.25, 6.25, 10.15, D);
    const red = new THREE.MeshPhysicalMaterial({ color: 0x8c0a0a, roughness: 0.3, clearcoat: 0.8 });
    pipe('y', 0.42, 0.065, red, -2.3, 1.05, D - 0.1);
    pipe('y', 0.08, 0.02, M.steel, -2.3, 1.3, D - 0.1);
    box(0.2, 0.03, 0.06, M.steel, -2.3, 0.82, D - 0.05);
  }

  // ---- plants: snake-plant blades in concrete pots -------------------------
  {
    const spots = [[-7.1, 9.9], [7.0, -10.0], [-2.7, -9.9]];
    const BLADES = 20;
    const bladeGeo = new THREE.ConeGeometry(0.06, 1, 6, 6);
    bladeGeo.scale(1, 1, 0.2);
    bladeGeo.translate(0, 0.5, 0);
    {
      // gentle outward curl
      const p = bladeGeo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + p.getY(i) * p.getY(i) * 0.12);
      bladeGeo.computeVertexNormals();
    }
    const blades = new THREE.InstancedMesh(bladeGeo, new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.4, side: THREE.DoubleSide }), spots.length * BLADES);
    const pots = new THREE.InstancedMesh(scaleUv(new THREE.CylinderGeometry(0.3, 0.24, 0.55, 28), 1.9, 0.55), M.concreteDark, spots.length);
    const m = new THREE.Matrix4();
    const qn = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    let n = 0;
    spots.forEach(([x, z], i) => {
      pots.setMatrixAt(i, m.makeTranslation(x, 0.275, z));
      collide(x - 0.32, x + 0.32, z - 0.32, z + 0.32);
      for (let b = 0; b < BLADES; b++) {
        const a = (b / BLADES) * Math.PI * 2 + Math.random();
        const r = 0.04 + Math.random() * 0.16;
        e.set((Math.random() - 0.5) * 0.3, -a, (Math.random() - 0.5) * 0.2);
        qn.setFromEuler(e);
        const h = 0.7 + Math.random() * 0.75;
        m.compose(new THREE.Vector3(x + Math.cos(a) * r, 0.5, z + Math.sin(a) * r), qn, new THREE.Vector3(1.2, h, 1.2));
        blades.setMatrixAt(n, m);
        blades.setColorAt(n, col.set(Math.random() < 0.2 ? 0x5f8f10 : 0x1d3b1a).multiplyScalar(0.6 + Math.random() * 0.6));
        n++;
      }
    });
    root.add(blades, pots);
  }

  // ---- spotlight cans (instanced) ------------------------------------------
  {
    const body = new THREE.CylinderGeometry(0.06, 0.075, 0.22, 18);
    body.translate(0, 0.11, 0);
    const yoke = new THREE.BoxGeometry(0.17, 0.02, 0.03);
    yoke.translate(0, 0.2, 0);
    const cans = new THREE.InstancedMesh(mergeGeometries([body, yoke]), M.matteBlack, canMatrices.length);
    const lenses = new THREE.InstancedMesh(new THREE.CircleGeometry(0.052, 18).rotateX(Math.PI / 2).translate(0, -0.001, 0), neon(PALETTE.warmLight, 2.2), canMatrices.length);
    canMatrices.forEach((m, i) => {
      cans.setMatrixAt(i, m);
      lenses.setMatrixAt(i, m);
    });
    cans.userData.noShadow = lenses.userData.noShadow = true;
    root.add(cans, lenses);
  }

  // =========================================================================
  // 5. The street: only seen from the forecourt and through the closing doors
  // =========================================================================
  let rain;
  {
    const FZ = D + T; // facade plane
    const add = (m) => street.add(m) && m;
    detailStreet({ street, M, box, glow, pipe, wash, cable, decal, z: FZ });
    // wet asphalt
    const asphalt = wet.patch(new THREE.MeshStandardMaterial({ ...maps('asphalt', 1 / 2.4), color: 0x444955, roughness: 0.77, envMapIntensity: 0.045 }), 0.37);
    const court = new THREE.Mesh(planeGeo(FW, 40), asphalt);
    court.rotation.x = -Math.PI / 2;
    court.position.set(0, -0.002, FZ + 20);
    court.userData.receiveOnly = true;
    add(court);
    wet.hidden.push(court);

    // concrete relief: a canopy slab over the entrance and two fins
    box(9, 0.35, 1.3, M.concreteFacade, 0, 6.6, FZ + 0.65, { parent: street });
    glow(8.6, 0.03, 0.03, M.neonCold, 0, 6.41, FZ + 1.2, street);
    wash(8.6, 3.0, 0x8db6ff, 0.105, 0, 4.92, FZ + 0.012, [0, 0, Math.PI], 'linear', street);
    for (const s of [-1, 1]) {
      box(0.5, FH, 0.9, M.concreteFacade, s * 7.53, FH / 2, FZ + 0.45, { parent: street });
      glow(0.05, 9, 0.05, neonPink, s * 7.25, 5, FZ + 0.93, street);
      wash(9, 3.2, PALETTE.pink, 0.16, s * 5.5, 5, FZ + 0.014, [0, 0, s * Math.PI / 2], 'linear', street);
      // portrait LED billboards flanking the doors
      const mat = screenMaterial(dataScreenTexture({ accent: s < 0 ? '#ff1fa0' : '#a6ff00', title: s < 0 ? 'RAW' : 'SOUL', seed: s + 5 }), {
        scroll: [0, s * 0.016], tear: 0.16, gain: 0.84, grid: [150, 300],
      });
      tickers.push(() => { mat.uniforms.uGain.value = .055 + .785 * doors.open; });
      screen(2.0, 4.0, mat, s * 6.09, 2.9, FZ + 0.09, 0, street);
      wash(2.6, 2.4, s < 0 ? PALETTE.pink : PALETTE.green, 0.1, s * 6.09, 0.006, FZ + 1.3, [-Math.PI / 2, 0, Math.PI], 'linear', street);
      // a runway of bollards up to the door
      for (let i = 0; i < 5; i++) {
        const z = FZ + 2.4 + i * 3.1;
        pipe('y', 0.8, 0.07, M.steel, s * 3.3, 0.4, z, street);
        pipe('y', 0.03, 0.072, s < 0 ? neonPink : neonGreen, s * 3.3, 0.815, z, street).userData.noShadow = true;
      }
      // condensers, ducts and their plumbing high on the wall
      const ax = s * 10.5;
      box(1.3, 0.9, 0.5, M.galvanised, ax, 8.2, FZ + 0.3, { parent: street });
      box(1.3, 0.9, 0.5, M.galvanised, ax + s * 1.6, 8.2, FZ + 0.3, { parent: street });
      pipe('y', 6.5, 0.05, M.galvanised, ax - s * 0.9, 4.2, FZ + 0.1, street);
      pipe('y', 7.7, 0.03, M.cable, ax - s * 1.1, 3.9, FZ + 0.07, street);
      pipe('x', 9, 0.035, M.galvanised, s * 6.5, 9.4, FZ + 0.08, street);
    }
    // number plate + ticker over the door
    {
      const mat = screenMaterial(tickerTexture('OPEN ALL NIGHT  //  RAWSOUL STORE 001  //  ENTER  //  ', '#a6ff00'), { scroll: [0.05, 0], gain: 1.2, grid: [300, 24], rep: [0.62, 1] });
      screen(4.2, 0.34, mat, 0, doorH + 0.62, FZ + 0.05, 0, street);
      tickers.push(() => { mat.uniforms.uGain.value = .025 + 1.155 * doors.open; });
    }
    cable([-4.6, 5.0, FZ + 0.1], [-9.6, 7.8, FZ + 0.1], 0.9, 0.02, street);
    cable([4.6, 5.0, FZ + 0.1], [9.6, 7.8, FZ + 0.1], 0.7, 0.02, street);
    cable([-3, 6.8, FZ + 0.2], [3.4, 6.8, FZ + 0.2], 0.25, 0.015, street);
    decal(12, 6, grimeTexture(3), -11, FH - 3, FZ + 0.012, [0, 0, 0], { opacity: 0.9, parent: street });
    decal(12, 6, grimeTexture(4), 11, FH - 3, FZ + 0.012, [0, 0, 0], { opacity: 0.9, parent: street });
    decal(9, 5, grimeTexture(5), 0, FH - 4.4, FZ + 0.012, [0, 0, 0], { opacity: 0.9, parent: street });
    // hazard paint on the ground at the door
    const hz = hazardTexture();
    hz.repeat.set(6, 1);
    decal(doorLeaf * 2 + 1.2, 0.3, hz, 0, 0.004, FZ + 0.4, [-Math.PI / 2, 0, 0], { opacity: 0.75, parent: street, lit: true });

    rain = createRain(q.rain, { minX: -14, maxX: 14, minZ: FZ + 0.6, maxZ: FZ + 26, height: 11 });
    add(rain);
  }

  // =========================================================================
  // 6. Atmosphere: dust motes drifting through the light
  // =========================================================================
  const dust = (() => {
    const COUNT = q.dust;
    const pos = new Float32Array(COUNT * 3);
    const seed = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * (W - 0.5);
      pos[i * 3 + 1] = 0.4 + Math.random() * (H - 0.9);
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * (D - 0.5);
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: FX_TIME, uSize: { value: 9 * q.pixelRatio } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uSize;
        attribute float aSeed;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.11 + aSeed * 17.0) * 0.35;
          p.y += sin(uTime * 0.15 + aSeed * 6.28) * 0.4;
          p.z += cos(uTime * 0.09 + aSeed * 29.0) * 0.35;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uSize / max(-mv.z, 0.4);
          gl_Position = projectionMatrix * mv;
          vAlpha = (0.35 + 0.65 * sin(uTime * 0.7 + aSeed * 40.0)) * smoothstep(0.3, 1.2, -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(vec3(1.0, 0.96, 0.9), (1.0 - d * 2.0) * vAlpha * 0.4);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    root.add(points);
    wet.hidden.push(points);
    return points;
  })();

  // =========================================================================
  // 7. Shadows: everything is static, so flags are set once here
  // =========================================================================
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (o.userData.noShadow || mat.transparent || mat.isShaderMaterial || mat.isMeshBasicMaterial) return;
    o.receiveShadow = true;
    o.castShadow = !o.userData.receiveOnly;
  });

  /** Name of the place the visitor is standing in, for the HUD. */
  function zoneAt(pos) {
    if (pos.x < yellowRoom.maxX) return 'UNMAPPED';
    if (pos.z < -9.1 && pos.x < -5.9) return 'FITTING 01';
    if (pos.z < -6.5 && pos.x > 1.5) return 'COUNTER';
    if (pos.z < -1.5) return 'GALLERY';
    if (pos.z > 5) return 'ENTRANCE';
    return 'MAIN FLOOR';
  }

  const interior = root.children.filter(o => !entrance.has(o) && o.visible && !o.isLight);
  return {
    setInterior(visible) {
      for (const o of interior) o.visible = visible;
    },
    root,
    colliders,
    items,
    blockers,
    mirrors,
    rain,
    doors,
    street,
    spawn: new THREE.Vector3(0, 0, 8),
    fitting,
    yellowRoom,
    party,
    zoneAt,
    dust,
    update(t, dt = 0, beatTime = t) {
      fitting.update(dt);
      party.update(dt, beatTime);
      for (const fn of tickers) fn(t);
      holo.rotation.y = t * 0.9;
      holo.position.y = 1.46 + Math.sin(t * 1.7) * 0.012;
      // the tired tube by the entrance
      const n = Math.sin(t * 13.1) * Math.sin(t * 7.3) * Math.sin(t * 29.7);
      flickerMat.color.setScalar(n > 0.55 ? 0.12 : n < -0.8 ? 0.5 : 1.0).multiply(TUBE_TINT);
    },
  };
}

const TUBE_TINT = new THREE.Color(0xcfe2ff);
