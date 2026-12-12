// ---------------------------------------------------------------------------
// Shared look-dev: the store's PBR materials, the emissive / effect shaders
// (LED screens, light shafts, hologram, rain glass) and geometry helpers that
// keep UVs in metres so scanned textures tile at their real-world size.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { PALETTE } from '../config.js';
import { maps } from '../core/assets.js';

/** One clock for every animated shader. */
export const FX_TIME = { value: 0 };

// ---- geometry -----------------------------------------------------------------
/** BoxGeometry whose UVs are in metres on every face. */
export function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]);
    }
  }
  return g;
}

/** PlaneGeometry with UVs in metres. */
export function planeGeo(w, h) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  return g;
}

/** Scale an existing geometry's UVs (e.g. cylinders: circumference × height). */
export function scaleUv(g, sx, sy) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  return g;
}

// ---- materials ------------------------------------------------------------------
/** Emissive pushed past 1.0 so the bloom pass picks it up. */
export const neon = (hex, boost = 2.4) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(boost), toneMapped: false, fog: false });

export function createMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    // board-formed concrete, one pour panel ≈ 3 m
    concrete: std({ ...maps('concrete', 1 / 3), color: 0x9ca4ae, roughness: 1, envMapIntensity: 1.0 }),
    concreteDark: std({ ...maps('concrete', 1 / 2.2), color: 0x8c8c88, roughness: 0.95, envMapIntensity: 1.0 }),
    concreteFacade: std({ ...maps('concrete', 1 / 4), color: 0x424859, roughness: 0.82, envMapIntensity: 0.18 }),
    deck: std({ ...maps('deck', 1 / 1.6, 1 / 1.6, { metal: true }), color: 0x5a5d62, roughness: 0.9, metalness: 1, envMapIntensity: 1.0 }),
    plate: std({ ...maps('plate', 1 / 1.4, 1 / 1.4, { metal: true }), color: 0x55575a, roughness: 0.85, metalness: 1 }),
    plateDark: std({ ...maps('plate', 1 / 1.4, 1 / 1.4, { metal: true }), color: 0x1d1e20, roughness: 0.8, metalness: 1 }),
    steel: std({ color: 0x0b0b0b, roughness: 0.42, metalness: 0.75 }),
    brushed: std({ color: 0x5a5c5e, roughness: 0.38, metalness: 1 }),
    matteBlack: std({ color: 0x0a0a0a, roughness: 0.85 }),
    rubber: std({ color: 0x070707, roughness: 0.95 }),
    gloss: new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.08, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }),
    chrome: std({ color: 0xe0e0e0, roughness: 0.12, metalness: 1 }),
    galvanised: std({ ...maps('plate', 1.2, 1.2, { diff: false }), color: 0x8a8f94, roughness: 0.55, metalness: 1 }),
    cable: std({ color: 0x050505, roughness: 0.6 }),
    glassDark: std({ color: 0x020304, roughness: 0.05, metalness: 0.9 }),
    leather: new THREE.MeshPhysicalMaterial({ ...maps('leather', 5), color: 0x0c0c0c, roughness: 0.75, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
    neonPink: neon(PALETTE.pink),
    neonGreen: neon(PALETTE.green, 1.9),
    neonWhite: neon(0xffffff, 1.8),
    neonCold: neon(0x9fd0ff, 1.5),
  };
  return M;
}

// ---- LED screen -----------------------------------------------------------------
/**
 * Scrolling emissive panel with an LED pixel grid, scanline roll and the odd
 * horizontal tear. `scroll` is UV units per second.
 */
export function screenMaterial(tex, { scroll = [0.03, 0], gain = 1.5, tint = 0xffffff, grid = [220, 110], tear = 1, rep = [1, 1] } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: tex },
      uTime: FX_TIME,
      uScroll: { value: new THREE.Vector2(...scroll) },
      uGain: { value: gain },
      uTint: { value: new THREE.Color(tint) },
      uGrid: { value: new THREE.Vector2(...grid) },
      uTear: { value: tear },
      uRep: { value: new THREE.Vector2(...rep) },
      uSeed: { value: Math.random() * 100 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uTime, uGain, uTear, uSeed; uniform vec2 uScroll, uGrid, uRep; uniform vec3 uTint;
      varying vec2 vUv;
      float h1(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec2 uv = vUv;
        float t = uTime + uSeed;
        // occasional band that jumps sideways
        float band = floor(uv.y * 14.0);
        float glitch = step(0.965, h1(band + floor(t * 7.0) * 3.1)) * uTear;
        uv.x += glitch * (h1(band * 1.7 + floor(t * 7.0)) - 0.5) * 0.18;
        vec3 col = texture2D(map, uv * uRep + uScroll * uTime).rgb;
        // LED cell mask
        vec2 cell = abs(fract(vUv * uGrid) - 0.5);
        float led = smoothstep(0.5, 0.28, max(cell.x, cell.y));
        float roll = 0.86 + 0.14 * sin(vUv.y * 9.0 - t * 2.2);
        float flicker = 0.95 + 0.05 * sin(t * 43.0) * sin(t * 7.3);
        col *= mix(0.55, 1.0, led) * roll * flicker;
        col += glitch * uTint * 0.055;
        gl_FragColor = vec4(col * uTint * uGain, 1.0);
      }`,
    toneMapped: false,
    fog: false,
  });
}

// ---- volumetric light shaft --------------------------------------------------------
/** Additive cone: bright along the axis, fading down its length, with slow drifting haze. */
export function beamMaterial(color = PALETTE.warmLight, opacity = 0.16) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uTime: FX_TIME },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vT; varying vec3 vW;
      void main() {
        vT = uv.y;                                   // 1 at the fixture, 0 at the far end
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        vW = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity, uTime;
      varying vec3 vN; varying vec3 vV; varying float vT; varying vec3 vW;
      float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float n3(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        float rim = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.6);   // soft silhouette
        float axial = pow(clamp(vT, 0.0, 1.0), 1.7) * smoothstep(0.0, 0.12, vT);
        float haze = 0.55 + 0.75 * n3(vW * 1.3 + vec3(uTime * 0.05, -uTime * 0.09, uTime * 0.03));
        gl_FragColor = vec4(uColor * rim * axial * haze * uOpacity, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}

// ---- hologram ------------------------------------------------------------------------
export function holoMaterial(color = PALETTE.green) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: FX_TIME },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        vec3 p = position;
        vec4 w = modelMatrix * vec4(p, 1.0);
        // signal jitter: thin slices shift sideways now and then
        float j = step(0.985, fract(sin(floor(w.y * 60.0) + floor(uTime * 9.0) * 1.7) * 43758.5));
        w.x += j * 0.02;
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        float fres = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.6);
        float scan = 0.55 + 0.45 * sin(vW.y * 520.0 - uTime * 6.0);
        float flick = 0.88 + 0.12 * sin(uTime * 31.0) * sin(uTime * 4.7);
        gl_FragColor = vec4(uColor * (0.25 + fres * 1.9) * scan * flick, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
}

// ---- rain on the skylight, seen from below ---------------------------------------------
export function rainGlassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: FX_TIME },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vUv * vec2(9.0, 12.0);
        float drops = 0.0;
        for (int k = 0; k < 3; k++) {
          vec2 q = p * (1.0 + float(k) * 0.8) + float(k) * 9.1;
          vec2 cell = floor(q); vec2 f = fract(q) - 0.5;
          float hh = h(cell + float(k));
          float tt = fract(uTime * (0.5 + hh) + hh * 7.0);
          float r = length(f - (vec2(h(cell + 2.1), h(cell + 5.3)) - 0.5) * 0.6);
          drops += smoothstep(0.05, 0.0, abs(r - tt * 0.4)) * (1.0 - tt);
        }
        // sheets of water sliding over the glass, lit by the city above
        float sheet = n(vUv * vec2(3.0, 5.0) + vec2(uTime * 0.05, uTime * 0.22));
        vec3 sky = mix(vec3(0.05, 0.10, 0.20), vec3(0.42, 0.10, 0.34), n(vUv * 1.6 + uTime * 0.02));
        vec3 col = sky * (0.35 + sheet * 0.9) + vec3(0.55, 0.75, 1.0) * drops * 0.9;
        gl_FragColor = vec4(col * 1.25, 1.0);
      }`,
    toneMapped: false,
    fog: false,
  });
}

// ---- falling rain (street) ----------------------------------------------------------------
/** Instanced streaks that loop inside a box; camera-facing around the vertical axis. */
export function createRain(count, { minX, maxX, minZ, maxZ, height }) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seed[i * 4] = THREE.MathUtils.lerp(minX, maxX, i%3 ? .23+.54*Math.random() : Math.random());
    seed[i * 4 + 1] = Math.random();
    seed[i * 4 + 2] = minZ + Math.random() * (i%3 ? 8.6 : maxZ - minZ);
    seed[i * 4 + 3] = 0.6 + Math.random() * 0.8;
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: FX_TIME, uHeight: { value: height }, uOpacity: { value: 0.30 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uHeight; attribute vec4 aSeed; varying float vA; varying vec2 vUv;
      void main() {
        float speed = 11.0 * aSeed.w;
        float y = uHeight - mod(aSeed.y * uHeight + uTime * speed, uHeight);
        vec3 base = vec3(aSeed.x + (uHeight - y) * 0.06, y, aSeed.z);   // slight wind slant
        vec3 toCam = normalize(vec3(cameraPosition.x - base.x, 0.0, cameraPosition.z - base.z));
        vec3 side = vec3(toCam.z, 0.0, -toCam.x);
        vec3 p = base + side * position.x * 0.011 + vec3(-0.075, 1.0, 0.0) * position.y * 0.27 * aSeed.w;
        vUv = uv; vA = aSeed.w * smoothstep(.5,3.,distance(base,cameraPosition)) * (.34+.66*smoothstep(.3,4.,abs(base.x)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; varying float vA; varying vec2 vUv;
      void main() {
        float a = (1.0 - abs(vUv.x - 0.5) * 2.0) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
        gl_FragColor = vec4(vec3(0.62, 0.72, 0.9) * a * uOpacity * vA, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.noShadow = true;
  return mesh;
}
