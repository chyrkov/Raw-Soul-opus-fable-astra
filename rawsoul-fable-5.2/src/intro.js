// ---------------------------------------------------------------------------
// Intro sequence, staged on the forecourt in front of the boutique doors:
//   1. logo mark + wordmark + welcome line as real extruded 3D type
//   2. on enter: the type melts (vertex-shader displacement), drips and pools
//      on the ground while droplets fall from it
//   3. the double doors swing open outwards
//   4. the camera walks through into the store and hands over to the player
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROOM, PALETTE, BRAND } from './config.js';
import { EYE_HEIGHT } from './controls/player.js';

const TEXT_Z = ROOM.halfD + ROOM.wallT + 1.9;
const LOOK_Y = 3.3;

// timeline, seconds after the visitor enters
const T = {
  melt: [0, 3.6],
  fade: [2.7, 3.9],
  drops: [0.25, 2.9],
  doors: [0.7, 3.3],
  walk: [1.7, 6.4],
  close: [6.6, 7.8],
};

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const span = (t, [a, b]) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
const STEEL = new THREE.Color(0x8e9197);
const PINK = new THREE.Color(PALETTE.pink);

// ---- melt shader, injected into MeshStandardMaterial -----------------------
const MELT_DECL = /* glsl */ `
  uniform float uMelt, uTime, uMinY, uMaxY, uFloor, uFreq, uSeed, uDelay;
  float mHash(float n) { return fract(sin(n) * 43758.5453123); }
  float mNoise(float x) {
    float i = floor(x); float f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mHash(i), mHash(i + 1.0), f);
  }
`;
const MELT_BODY = /* glsl */ `
  vec3 transformed = vec3(position);
  {
    float m = clamp((uMelt - uDelay) / (1.0 - uDelay), 0.0, 1.0);
    float h = clamp((position.y - uMinY) / max(uMaxY - uMinY, 1e-4), 0.0, 1.0); // 0 = bottom edge
    float n = mNoise(position.x * uFreq + uSeed);
    float n2 = mNoise(position.x * uFreq * 2.7 + uSeed * 1.7);
    float drip = pow(n, 1.6) * 0.75 + n2 * 0.25;       // which columns run fastest
    float toFloor = uMinY - uFloor;
    // the bottom edge stretches into drips first...
    float sag = m * m * (0.12 + 1.3 * drip) * toFloor * 1.7 * pow(1.0 - h * 0.85, 1.4);
    // ...then the whole letter lets go
    float fall = smoothstep(0.4, 1.0, m) * (toFloor + (uMaxY - uMinY)) * (1.0 + 0.6 * n);
    float y = position.y - sag - fall;
    transformed.x += sin(position.y * 7.0 + uTime * 3.0 + n * 6.28) * 0.03 * m * (1.0 - h * 0.5);
    // pool on the ground: clamp to the floor and spread outwards
    float under = max(uFloor - y, 0.0);
    float spread = min(under * 0.3, 0.7);
    transformed.x += spread * (mHash(position.y * 19.3 + position.x * 3.1) - 0.5);
    transformed.z += spread * (mHash(position.x * 13.1 + position.y * 7.7) - 0.35) * 1.6;
    transformed.y = max(y, uFloor + mHash(position.x * 31.7 + position.z * 17.3) * 0.02);
  }
`;

function meltMaterial(color, glow, geo, meshY, shared, opts) {
  const { freq, seed, delay } = opts;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: glow,
    roughness: opts.rough ?? 0.3,
    metalness: opts.metal ?? 0.1,
    flatShading: true, // normals come from screen-space derivatives, so they stay correct while deforming
    transparent: true,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uMelt: shared.uMelt,
      uTime: shared.uTime,
      uMinY: { value: bb.min.y },
      uMaxY: { value: bb.max.y },
      uFloor: { value: -meshY + 0.012 },
      uFreq: { value: freq },
      uSeed: { value: seed },
      uDelay: { value: delay },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + MELT_DECL)
      .replace('#include <begin_vertex>', MELT_BODY);
  };
  mat.customProgramCacheKey = () => 'rawsoul-melt';
  return mat;
}

export class Intro {
  /**
   * @param doors    { set(t) } from the boutique
   * @param spawn    where the player starts inside the store
   * @param onArrive called when the camera reaches the spawn point
   * @param onIndoors called once, as the camera passes through the doorway
   */
  constructor(scene, camera, { font, doors, spawn, onArrive, onIndoors }) {
    this.onIndoors = onIndoors;
    this.indoors = false;
    this.scene = scene;
    this.camera = camera;
    this.doors = doors;
    this.onArrive = onArrive;
    this.started = false;
    this.arrived = false;
    this.active = true;
    this.t = 0;
    this.pointer = { x: 0, y: 0 };
    this.shared = { uMelt: { value: 0 }, uTime: { value: 0 } };

    this.group = new THREE.Group();
    this.group.position.z = TEXT_Z;
    scene.add(this.group);
    this.melting = [];

    // More triangles = smoother melting.
    const tessellate = (geo, edge) => new TessellateModifier(edge, 8).modify(geo);
    const addMelting = (geo, y, color, glow, opts) => {
      const mesh = new THREE.Mesh(geo, meltMaterial(color, glow, geo, y, this.shared, opts));
      mesh.position.y = y;
      mesh.frustumCulled = false; // the shader moves vertices far outside the static bounds
      this.group.add(mesh);
      this.melting.push(mesh);
      return mesh;
    };

    // --- logo mark: a ring (soul) cut by a slab (raw) ---
    {
      const ring = new THREE.TorusGeometry(0.44, 0.1, 14, 56);
      const slab = new THREE.BoxGeometry(0.17, 1.55, 0.17, 2, 22, 2);
      slab.rotateZ(-0.62);
      const geo = mergeGeometries([ring, slab]).toNonIndexed();
      addMelting(geo, 4.78, PALETTE.pink, 0.9, { freq: 5.5, seed: 3.1, delay: 0.22 });
    }
    // --- wordmark ---
    {
      const geo = new TextGeometry(BRAND.name, {
        font, size: 1.0, depth: 0.3, curveSegments: 5,
        bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2,
      });
      geo.center();
      // polished steel: it carries the neon skyline until it lets go
      this.wordmark = addMelting(tessellate(geo, 0.11), 3.25, 0x8e9197, 0.0, { freq: 3.2, seed: 0.0, delay: 0.1, metal: 1, rough: 0.24 });
      geo.computeBoundingBox();
      this.halfWidth = geo.boundingBox.max.x;
    }
    // --- byline, directly under the wordmark ---
    {
      const geo = new TextGeometry(BRAND.byline, { font, size: 0.17, depth: 0.06, curveSegments: 4 });
      geo.center();
      addMelting(tessellate(geo, 0.04), 2.5, PALETTE.white, 0.25, { freq: 7.0, seed: 4.4, delay: 0.05 });
    }
    // --- welcome line ---
    {
      const geo = new TextGeometry(BRAND.welcome, { font, size: 0.27, depth: 0.09, curveSegments: 4 });
      geo.center();
      addMelting(tessellate(geo, 0.05), 2.06, PALETTE.green, 0.45, { freq: 6.0, seed: 7.7, delay: 0 });
    }

    // --- droplets that fall from the melting type ---
    this.dropCount = 150;
    this.drops = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.035, 8, 6),
      new THREE.MeshStandardMaterial({ color: PALETTE.pink, emissive: PALETTE.pink, emissiveIntensity: 1.1, roughness: 0.2 }),
      this.dropCount,
    );
    this.drops.frustumCulled = false;
    this.dropState = Array.from({ length: this.dropCount }, () => ({
      x: (Math.random() * 2 - 1) * (this.halfWidth + 0.1),
      y0: 1.95 + Math.random() * 0.9,
      z: (Math.random() - 0.5) * 0.25,
      start: T.drops[0] + Math.random() * (T.drops[1] - T.drops[0]),
      size: 0.6 + Math.random() * 1.3,
    }));
    this.group.add(this.drops);
    this.updateDrops(-1);

    // --- forecourt lighting (removed once the visitor is inside) ---
    this.lights = [];
    for (const s of [-1, 1]) {
      const l = new THREE.SpotLight(s < 0 ? 0xcfe0ff : 0xffe6cf, 46, 30, 0.5, 0.8, 2);
      l.position.set(s * 5.5, 8.5, TEXT_Z + 7.5);
      l.target.position.set(s * 0.8, 3.0, TEXT_Z - 0.5);
      scene.add(l, l.target);
      this.lights.push(l, l.target);
    }
    const under = new THREE.PointLight(PALETTE.pink, 14, 9, 1.8);
    under.position.set(0, 1.1, TEXT_Z + 1.6);
    scene.add(under);
    this.lights.push(under);

    this.camEnd = new THREE.Vector3(spawn.x, EYE_HEIGHT, spawn.z);
    this.lookStart = new THREE.Vector3(0, LOOK_Y, TEXT_Z);
    this.lookEnd = new THREE.Vector3(spawn.x, EYE_HEIGHT, spawn.z - 10);
    this.look = new THREE.Vector3();
    this.frame();
  }

  /** Fit the logo block in view for the current aspect ratio. */
  frame() {
    if (this.started) return;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max(2.85 / tan, (this.halfWidth + 0.7) / (tan * this.camera.aspect));
    this.camHome = new THREE.Vector3(0, LOOK_Y, TEXT_Z + dist);
    this.camera.position.copy(this.camHome);
    this.camera.lookAt(this.lookStart);
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.t = 0;
    this.camStart = this.camera.position.clone();
  }

  updateDrops(t) {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    this.dropState.forEach((d, i) => {
      const age = t - d.start;
      // thick liquid: slow to let go, then accelerating
      const y = d.y0 - 3.2 * age * age;
      const alive = age > 0 && y > 0.02;
      const stretch = alive ? 1 + Math.min(age * 2.2, 1.6) : 0;
      p.set(d.x, y, d.z);
      s.set(alive ? d.size : 0, d.size * stretch * (alive ? 1 : 0), alive ? d.size : 0);
      this.drops.setMatrixAt(i, m.compose(p, q, s));
    });
    this.drops.instanceMatrix.needsUpdate = true;
  }

  update(dt, time) {
    this.shared.uTime.value = time;

    if (!this.started) {
      // idle: slow turn on the mark, slight parallax from the pointer
      this.melting[0].rotation.y = Math.sin(time * 0.5) * 0.5;
      this.camera.position.x += (this.pointer.x * 0.5 - this.camera.position.x) * Math.min(1, dt * 3);
      this.camera.position.y += (this.camHome.y + this.pointer.y * 0.25 - this.camera.position.y) * Math.min(1, dt * 3);
      this.camera.lookAt(this.lookStart);
      return;
    }

    this.t += dt;
    const t = this.t;

    if (!this.arrived) {
      // 1. melt
      this.shared.uMelt.value = span(t, T.melt);
      const opacity = 1 - span(t, T.fade);
      for (const mesh of this.melting) mesh.material.opacity = opacity;
      this.wordmark.material.color.lerpColors(STEEL, PINK, span(t, [0.2, 2.2]));
      this.wordmark.material.metalness = 1 - 0.85 * span(t, [0.2, 1.6]);
      this.wordmark.material.emissive.copy(this.wordmark.material.color);
      this.wordmark.material.emissiveIntensity = 0.75 * span(t, [0.2, 2.2]);
      this.updateDrops(t);

      // 2. doors
      this.doors.set(ease(span(t, T.doors)));

      // 3. walk in
      const w = ease(span(t, T.walk));
      this.camera.position.lerpVectors(this.camStart, this.camEnd, w);
      this.camera.lookAt(this.look.lerpVectors(this.lookStart, this.lookEnd, w));

      // crossing the threshold: the street is behind the camera from here on
      if (!this.indoors && this.camera.position.z < ROOM.halfD + 0.2) {
        this.indoors = true;
        this.onIndoors?.();
      }

      if (t >= T.walk[1]) {
        this.arrived = true;
        this.disposeStage();
        this.onArrive();
      }
      return;
    }

    // 4. doors swing shut behind the visitor
    this.doors.set(1 - ease(span(t, T.close)));
    if (t >= T.close[1]) this.active = false;
  }

  /** Remove the type, droplets and forecourt lights once they are out of sight. */
  disposeStage() {
    this.scene.remove(this.group, ...this.lights);
    for (const mesh of this.melting) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.drops.geometry.dispose();
    this.drops.material.dispose();
    for (const l of this.lights) l.dispose?.();
  }
}
