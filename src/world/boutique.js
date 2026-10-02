// ---------------------------------------------------------------------------
// The boutique: shell, entrance doors, fixtures, stock, lighting, atmosphere.
//
// buildBoutique() returns everything the other systems need:
//   colliders — XZ boxes for the player controller
//   items     — interactive product groups (for hover / click)
//   blockers  — large meshes that should occlude item picking
//   doors     — the two entrance leaves, animated by the intro
//   update(t) — per-frame atmosphere animation
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROOM, PALETTE, BRAND } from '../config.js';
import { concreteTexture, floorTexture, signTexture, beamTexture, banknoteTexture } from '../core/textures.js';
import { buildItem, buildMannequin } from './garments.js';

const { halfW: W, halfD: D, height: H, wallT: T, doorLeaf, doorH } = ROOM;

// One knob for the overall brightness of the store's spotlights.
const LIGHT_GAIN = 0.45;

export function buildBoutique(scene, { font }) {
  const root = new THREE.Group();
  scene.add(root);

  const colliders = [];
  const items = [];
  const blockers = [];
  const hangerMatrices = [];
  const mirrors = []; // Reflectors; the try-on avatar is made visible to their cameras

  // ---- shared materials ----------------------------------------------------
  const concrete = (w, h, color = 0xffffff) =>
    new THREE.MeshStandardMaterial({ map: concreteTexture(w, h), color, roughness: 0.93 });
  const blackSteel = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.42, metalness: 0.7 });
  const matteBlack = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.85 });
  const gloss = new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 0.12, metalness: 0.4 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.14, metalness: 1 });
  // Emissive materials are pushed past 1.0 so the bloom pass picks them up.
  const neon = (hex, boost = 2.4) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(boost), toneMapped: false, fog: false });
  const neonPink = neon(PALETTE.pink);
  const neonGreen = neon(PALETTE.green, 1.9);
  const neonWhite = neon(0xffffff, 1.8);

  // ---- helpers -------------------------------------------------------------
  function box(w, h, d, mat, x, y, z, { blocker = false, parent = root } = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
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
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2, D * 2 + T * 2),
    new THREE.MeshStandardMaterial({ map: floorTexture(4, 5.5), roughness: 0.34, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.userData.receiveOnly = true;
  root.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 1 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  ceiling.userData.noShadow = true;
  root.add(ceiling);

  box(W * 2 + T * 2, H, T, concrete(W * 2, H), 0, H / 2, -D - T / 2, { blocker: true }); // back
  box(T, H, D * 2, concrete(D * 2, H), -W - T / 2, H / 2, 0, { blocker: true }); // left
  box(T, H, D * 2, concrete(D * 2, H), W + T / 2, H / 2, 0, { blocker: true }); // right
  collide(-W - 2, -W, -D - 2, D + 2);
  collide(W, W + 2, -D - 2, D + 2);
  collide(-W - 2, W + 2, -D - 2, -D);
  collide(-W - 2, W + 2, D, D + 2); // front wall + (closed) doors

  // Facade: far wider and taller than the room so it fills the intro frame.
  const FW = 44;
  const FH = 14;
  const fz = D + T / 2;
  const sideW = FW / 2 - doorLeaf;
  for (const s of [-1, 1]) box(sideW, FH, T, concrete(sideW, FH), s * (doorLeaf + sideW / 2), FH / 2, fz, { blocker: true });
  box(doorLeaf * 2, FH - doorH, T, concrete(doorLeaf * 2, FH - doorH), 0, doorH + (FH - doorH) / 2, fz, { blocker: true });

  // Exterior forecourt
  const court = new THREE.Mesh(new THREE.PlaneGeometry(FW, 40), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.62, metalness: 0.1 }));
  court.rotation.x = -Math.PI / 2;
  court.position.set(0, -0.002, D + T + 20);
  court.userData.receiveOnly = true;
  root.add(court);

  // Door frame accents on the facade
  glow(doorLeaf * 2 + 0.3, 0.035, 0.035, neonGreen, 0, doorH + 0.12, D + T + 0.02);
  for (const s of [-1, 1]) box(0.1, doorH + 0.1, 0.12, blackSteel, s * (doorLeaf + 0.05), doorH / 2, D + T);

  // =========================================================================
  // 2. Entrance doors — hinged on the outer edge, opening outwards (+Z)
  // =========================================================================
  function doorLeafGroup(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * doorLeaf, 0, D + T - 0.06);
    const panel = box(doorLeaf - 0.01, doorH, 0.09, blackSteel, -side * doorLeaf / 2, doorH / 2, 0, { parent: pivot });
    panel.userData.dynamic = true;
    for (const z of [-0.085, 0.085]) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 12), chrome);
      h.position.set(-side * (doorLeaf - 0.14), 1.35, z);
      pivot.add(h);
    }
    glow(0.02, doorH - 0.5, 0.01, neonPink, -side * (doorLeaf - 0.035), doorH / 2, 0.05, pivot);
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

  // =========================================================================
  // 3. Lighting
  // =========================================================================
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a1a, 0.75));

  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTexture(),
    color: 0xfff0dc,
    transparent: true,
    opacity: 0.022,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const canMatrices = [];
  const up = new THREE.Vector3(0, 1, 0);

  function spot(px, pz, tx, ty, tz, { intensity = 90, angle = 0.5, shadow = false, color = PALETTE.warmLight } = {}) {
    const light = new THREE.SpotLight(color, intensity * LIGHT_GAIN, 14, angle, 0.65, 2);
    light.position.set(px, H - 0.12, pz);
    light.target.position.set(tx, ty, tz);
    if (shadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.camera.near = 0.5;
      light.shadow.camera.far = 9;
      light.shadow.bias = -0.0015;
      light.shadow.normalBias = 0.03;
    }
    root.add(light, light.target);

    // fixture can + volumetric-looking beam, both aligned with the light
    const dir = new THREE.Vector3(tx, ty, tz).sub(light.position);
    const len = dir.length() * 1.15;
    dir.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().negate());
    canMatrices.push(new THREE.Matrix4().compose(light.position.clone().addScaledVector(dir, -0.02), q, new THREE.Vector3(1, 1, 1)));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, Math.tan(angle) * len * 0.42, len, 24, 1, true), beamMat);
    beam.position.copy(light.position).addScaledVector(dir, len / 2);
    beam.quaternion.copy(q);
    beam.userData.noShadow = true;
    beam.renderOrder = 2;
    root.add(beam);
    return light;
  }

  spot(0, -1.9, 0, 1.1, -4.2, { intensity: 190, angle: 0.62, shadow: true }); // mannequins
  spot(0, 4.2, 0, 0.8, 3, { intensity: 110, angle: 0.5, shadow: true }); // centre table
  spot(-5.0, 0.6, -7.3, 1.2, 0.2, { intensity: 120, angle: 0.8 }); // left rack
  spot(-5.0, -4.6, -7.3, 1.2, -5.0, { intensity: 120, angle: 0.8 });
  spot(5.0, -4.0, 7.3, 1.2, -4.2, { intensity: 130, angle: 0.85 }); // right rack
  spot(5.0, 4.0, 7.6, 1.1, 4.0, { intensity: 120, angle: 0.85 }); // shelving
  spot(-3.4, 0.5, -3.4, 1.0, -0.3, { intensity: 70, angle: 0.32, shadow: true }); // pedestals
  spot(3.4, 0.5, 3.4, 1.0, -0.3, { intensity: 70, angle: 0.32, shadow: true });
  spot(3.6, -7.4, 3.6, 1.0, -9.3, { intensity: 80, angle: 0.6 }); // counter
  spot(-5.4, 7.6, -7.6, 1.4, 6.8, { intensity: 60, angle: 0.7 }); // mirror corner

  // coloured spill from the neon
  const pinkSpill = new THREE.PointLight(PALETTE.pink, 22, 9, 1.8);
  pinkSpill.position.set(0, 3.3, -9.8);
  const greenSpill = new THREE.PointLight(PALETTE.green, 9, 7, 1.8);
  greenSpill.position.set(6.6, 1.4, 4);
  root.add(pinkSpill, greenSpill);

  // ceiling: linear strip lights + track
  for (const x of [-3.2, 3.2]) {
    for (const z of [-5.5, 4.5]) {
      glow(0.1, 0.02, 6.5, neonWhite, x, H - 0.02, z);
      box(0.2, 0.05, 6.7, matteBlack, x, H - 0.005, z).userData.noShadow = true;
    }
  }

  // =========================================================================
  // 4. Fixtures + stock
  // =========================================================================

  // ---- hanging rails -------------------------------------------------------
  const RAIL_Y = 1.96;
  function rail(x, z0, z1) {
    const len = z1 - z0;
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 12), chrome);
    r.rotation.x = Math.PI / 2;
    r.position.set(x, RAIL_Y, (z0 + z1) / 2);
    root.add(r);
    for (let z = z0 + 0.15; z <= z1 - 0.1; z += (len - 0.3) / 3) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, H - RAIL_Y, 6), blackSteel);
      rod.position.set(x, RAIL_Y + (H - RAIL_Y) / 2, z);
      root.add(rod);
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
  collide(-W, -6.55, -7.5, 3.5);

  // right wall: tailoring
  rail(7.15, -7.8, -0.4);
  const rightStock = [
    ['coat', 'black'], ['coat', 'concrete'], ['dress', 'black'], ['dress', 'white'],
    ['coat', 'black'], ['trousers', 'black'], ['dress', 'black'], ['coat', 'concrete'], ['trousers', 'bone'],
  ];
  rightStock.forEach(([id, c], i) => hang(id, c, 7.15, -0.9 - i * 0.82, -0.62));
  collide(6.55, W, -8.1, -0.1);

  // ---- hangers: one instanced mesh for all of them -------------------------
  {
    const hook = new THREE.TorusGeometry(0.035, 0.005, 6, 16, Math.PI * 1.45);
    hook.rotateZ(-Math.PI * 0.22);
    hook.translate(0, 0.105, 0);
    const stem = new THREE.CylinderGeometry(0.005, 0.005, 0.07, 6);
    stem.translate(0, 0.035, 0);
    const bar = new THREE.BoxGeometry(0.44, 0.014, 0.014);
    const geo = mergeGeometries([hook, stem, bar]);
    const hangers = new THREE.InstancedMesh(geo, chrome, hangerMatrices.length);
    hangerMatrices.forEach((m, i) => hangers.setMatrixAt(i, m));
    root.add(hangers);
  }

  // ---- shelving on the right wall ------------------------------------------
  {
    const z0 = 1.4;
    const z1 = 6.6;
    const cx = 7.72;
    const levels = [0.5, 1.12, 1.74];
    const boards = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.04, z1 - z0), blackSteel, levels.length);
    levels.forEach((y, i) => boards.setMatrixAt(i, new THREE.Matrix4().makeTranslation(cx, y, (z0 + z1) / 2)));
    root.add(boards);
    blockers.push(boards);
    const ups = [];
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 4) ups.push(z);
    const uprights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 2.3, 0.04), blackSteel, ups.length);
    ups.forEach((z, i) => uprights.setMatrixAt(i, new THREE.Matrix4().makeTranslation(7.48, 1.15, z)));
    root.add(uprights);
    glow(0.02, 0.012, z1 - z0, neonGreen, 7.94, levels[2] - 0.035, (z0 + z1) / 2);
    glow(0.02, 0.012, z1 - z0, neonGreen, 7.94, levels[1] - 0.035, (z0 + z1) / 2);

    const face = -Math.PI / 2; // front of the item towards the aisle (-X)
    const top = (l) => levels[l] + 0.02;
    place('sneaker', 'white', 'display', cx, top(0), 2.0, face);
    place('sneaker', 'black', 'display', cx, top(0), 3.2, face);
    place('sneaker', 'green', 'display', cx, top(0), 4.4, face);
    place('sneaker', 'white', 'display', cx, top(0), 5.7, face);
    place('bag', 'black', 'display', cx, top(1), 2.1, face);
    place('knit', 'bone', 'display', cx, top(1), 3.25, face);
    place('bag', 'pink', 'display', cx, top(1), 4.5, face);
    place('knit', 'black', 'display', cx, top(1), 5.75, face);
    place('cap', 'black', 'display', cx, top(2), 2.0, face);
    place('knit', 'concrete', 'display', cx, top(2), 3.2, face);
    place('cap', 'pink', 'display', cx, top(2), 4.4, face);
    place('bag', 'green', 'display', cx, top(2), 5.7, face);
    collide(7.35, W, z0 - 0.1, z1 + 0.1);
  }

  // ---- centre table --------------------------------------------------------
  box(2.6, 0.76, 1.2, concrete(2.6, 1.2), 0, 0.38, 3, { blocker: true });
  place('knit', 'black', 'display', -0.9, 0.76, 3.1, 0.12);
  place('knit', 'bone', 'display', -0.45, 0.76, 2.85, -0.08);
  place('bag', 'pink', 'display', 0.15, 0.76, 3.0, -0.2);
  place('sneaker', 'green', 'display', 0.72, 0.76, 3.15, -1.2);
  place('cap', 'white', 'display', 1.05, 0.76, 2.75, 0.5);
  collide(-1.3, 1.3, 2.4, 3.6);

  // ---- pedestals -----------------------------------------------------------
  box(0.6, 1.0, 0.6, gloss, -3.4, 0.5, -0.3, { blocker: true });
  box(0.6, 1.0, 0.6, gloss, 3.4, 0.5, -0.3, { blocker: true });
  place('bag', 'green', 'display', -3.4, 1.0, -0.3, 0.45);
  place('sneaker', 'white', 'display', 3.4, 1.0, -0.3, -1.0);
  collide(-3.7, -3.1, -0.6, 0);
  collide(3.1, 3.7, -0.6, 0);

  // ---- mannequin podium + backdrop slab ------------------------------------
  box(4.6, 0.3, 1.7, gloss, 0, 0.15, -4.2, { blocker: true });
  box(3.8, 3.4, 0.28, concrete(3.8, 3.4), 0, 1.7, -5.35, { blocker: true });
  glow(0.035, 3.2, 0.035, neonGreen, -1.94, 1.7, -5.18);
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

  // ---- back wall: neon wordmark, counter -----------------------------------
  {
    const geo = new TextGeometry(BRAND.name, { font, size: 0.78, depth: 0.05, curveSegments: 4 });
    geo.center();
    const sign = new THREE.Mesh(geo, neonPink);
    sign.position.set(0, 3.75, -D + 0.06);
    sign.userData.noShadow = true;
    root.add(sign);
  }
  // link buttons under the sign: picked like products, but they open a URL
  BRAND.links.forEach((link, i) => {
    const BW = 1.25;
    const BH = 0.26;
    const btn = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(BW, BH, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.55, metalness: 0.3 }),
    );
    const tex = signTexture({
      w: 1024, h: 212, bg: '#080808',
      lines: [{ text: link.label + '  ↗', size: 78, x: 512, y: 133, align: 'center', maxW: 940 }],
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(BW - 0.02, BH - 0.02), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.z = 0.032;
    face.userData.noShadow = true;
    btn.add(plate, face);
    btn.position.set((i - (BRAND.links.length - 1) / 2) * (BW + 0.12), 2.95, -D + 0.03);
    plate.material.userData.baseEmissive = 0x000000;
    plate.material.userData.baseIntensity = 1;
    btn.userData = { link, mats: [plate.material], hoverScale: 1.04 };
    root.add(btn);
    items.push(btn);
  });

  box(3.0, 1.05, 0.8, concrete(3, 1.2), 3.6, 0.525, -9.3, { blocker: true });
  box(3.1, 0.05, 0.9, gloss, 3.6, 1.075, -9.3);
  place('cap', 'black', 'display', 3.0, 1.1, -9.25, 0.3);
  place('knit', 'bone', 'display', 4.3, 1.1, -9.3, -0.15);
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
    box(NX * BW + 0.12, 0.1, NZ * BD + 0.12, matteBlack, X, 0.05, Z, { blocker: true }); // pallet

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
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    spots.forEach(([x, y, z], i) => {
      e.set(0, (Math.random() - 0.5) * 0.05, 0);
      p.set((x - (NX - 1) / 2) * BW + (Math.random() - 0.5) * 0.006, 0.1 + BH / 2 + y * BH, (z - (NZ - 1) / 2) * BD + (Math.random() - 0.5) * 0.006);
      cash.setMatrixAt(i, m.compose(p, q.setFromEuler(e), one));
    });
    const top = 0.1 + NY * BH;
    for (let i = 0; i < loose; i++) {
      e.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI, (Math.random() - 0.5) * 0.5);
      const r = Math.random() * 0.2;
      const a = Math.random() * Math.PI * 2;
      p.set(Math.cos(a) * r * 1.3, top + 0.03 + (0.2 - r) * 0.5 * Math.random(), Math.sin(a) * r * 0.8);
      cash.setMatrixAt(spots.length + i, m.compose(p, q.setFromEuler(e), one));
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

  // ---- fitting rooms (back-left) -------------------------------------------
  box(4.5, 3.0, 0.15, matteBlack, -5.75, 1.5, -9.15, { blocker: true });
  box(0.15, 3.0, 1.85, matteBlack, -3.5, 1.5, -10.07, { blocker: true });
  box(0.95, 2.3, 0.05, chrome, -6.9, 1.15, -9.06); // cubicle door
  box(0.03, 0.3, 0.05, blackSteel, -6.54, 1.1, -9.02);
  glow(0.95, 0.025, 0.025, neonPink, -6.9, 2.4, -9.06);
  glow(1.2, 0.025, 0.025, neonPink, -4.75, 2.52, -9.06);
  {
    // full-length try-on mirror next to the cubicle
    const mirror = new Reflector(new THREE.PlaneGeometry(1.2, 2.4), {
      textureWidth: 512,
      textureHeight: 1024,
      color: 0xc4c4c4,
      clipBias: 0.003,
    });
    mirror.position.set(-4.75, 1.25, -9.06);
    mirror.userData.noShadow = true;
    root.add(mirror);
    mirrors.push(mirror);
  }
  {
    const tex = signTexture({
      w: 512, h: 128, bg: '#0a0a0a',
      lines: [{ text: 'FITTING', size: 78, x: 256, y: 92, align: 'center' }],
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.375), new THREE.MeshBasicMaterial({ map: tex }));
    sign.position.set(-5.82, 2.72, -9.07);
    sign.userData.noShadow = true;
    root.add(sign);
  }
  collide(-W, -3.4, -D, -9.0);

  // ---- mirror (left wall, near the entrance) -------------------------------
  {
    const mirror = new Reflector(new THREE.PlaneGeometry(2.0, 3.0), {
      textureWidth: 512,
      textureHeight: 768,
      color: 0xb8b8b8,
      clipBias: 0.003,
    });
    mirror.rotation.y = Math.PI / 2;
    mirror.position.set(-W + 0.05, 1.6, 6.8);
    mirror.userData.noShadow = true;
    root.add(mirror);
    mirrors.push(mirror);
    box(0.04, 3.12, 2.12, blackSteel, -W + 0.02, 1.6, 6.8);
  }

  // ---- bench + poster (right wall, near the entrance) ----------------------
  box(0.7, 0.45, 2.2, concrete(2.2, 0.6), 7.35, 0.225, 8.9, { blocker: true });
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
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.53), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    poster.rotation.y = -Math.PI / 2;
    poster.position.set(W - 0.01, 2.3, 8.9);
    poster.userData.noShadow = true;
    root.add(poster);
  }

  // ---- plants: snake-plant blades in concrete pots -------------------------
  {
    const spots = [[-7.1, 9.9], [7.0, -10.0], [-2.7, -9.9]];
    const BLADES = 16;
    const bladeGeo = new THREE.ConeGeometry(0.06, 1, 5);
    bladeGeo.scale(1, 1, 0.22);
    bladeGeo.translate(0, 0.5, 0);
    const blades = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), spots.length * BLADES);
    const pots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.24, 0.55, 20), concrete(1.9, 0.55, 0xbbbbbb), spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    let n = 0;
    spots.forEach(([x, z], i) => {
      pots.setMatrixAt(i, m.makeTranslation(x, 0.275, z));
      collide(x - 0.32, x + 0.32, z - 0.32, z + 0.32);
      for (let b = 0; b < BLADES; b++) {
        const a = (b / BLADES) * Math.PI * 2 + Math.random();
        const r = 0.04 + Math.random() * 0.16;
        e.set((Math.random() - 0.5) * 0.35, a, (Math.random() - 0.5) * 0.35);
        q.setFromEuler(e);
        const h = 0.7 + Math.random() * 0.75;
        m.compose(new THREE.Vector3(x + Math.cos(a) * r, 0.5, z + Math.sin(a) * r), q, new THREE.Vector3(1.2, h, 1.2));
        blades.setMatrixAt(n, m);
        blades.setColorAt(n, col.set(Math.random() < 0.2 ? 0x5f8f10 : 0x1d3b1a).multiplyScalar(0.6 + Math.random() * 0.6));
        n++;
      }
    });
    root.add(blades, pots);
  }

  // ---- spotlight cans (instanced) ------------------------------------------
  {
    const can = new THREE.CylinderGeometry(0.06, 0.075, 0.2, 14);
    can.translate(0, 0.1, 0);
    const cans = new THREE.InstancedMesh(can, matteBlack, canMatrices.length);
    canMatrices.forEach((m, i) => cans.setMatrixAt(i, m));
    cans.userData.noShadow = true;
    root.add(cans);
  }

  // =========================================================================
  // 5. Atmosphere: dust motes drifting through the light
  // =========================================================================
  const dust = (() => {
    const COUNT = 700;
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
      uniforms: { uTime: { value: 0 }, uSize: { value: 9 * Math.min(window.devicePixelRatio, 1.5) } },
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
          gl_FragColor = vec4(vec3(1.0, 0.96, 0.9), (1.0 - d * 2.0) * vAlpha * 0.45);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    root.add(points);
    return mat;
  })();

  // =========================================================================
  // 6. Shadows: everything is static, so flags are set once here
  // =========================================================================
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.noShadow || o.material.transparent) return;
    o.receiveShadow = true;
    o.castShadow = !o.userData.receiveOnly;
  });

  return {
    colliders,
    items,
    blockers,
    mirrors,
    doors,
    spawn: new THREE.Vector3(0, 0, 8),
    update(t) {
      dust.uniforms.uTime.value = t;
    },
  };
}
