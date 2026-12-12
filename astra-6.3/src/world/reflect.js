// ---------------------------------------------------------------------------
// Wet ground. One planar reflection of the whole scene at floor level (y = 0)
// is rendered each frame for the player's camera; the floor and street
// materials sample it, blurred by their roughness, on top of normal PBR
// lighting. A noise field decides where water pools: puddles go mirror-flat
// and dark, and outside they are pocked by rain rings.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { ROOM } from '../config.js';

/** Set while a pass re-renders the scene for something other than colour (AO, probes). */
export const REFL = { paused: false };

/** Wrap a wall mirror so it also honours REFL.paused. */
export function guardMirror(mirror) {
  const render = mirror.onBeforeRender;
  mirror.onBeforeRender = function (...args) {
    // Never launch a new capture from a reflected or probe view.
    if (!REFL.paused && args[2] === REFL.mainCamera) render.apply(this, args);
  };
  return mirror;
}

const WET_DECL = /* glsl */ `
  uniform sampler2D uRefl; uniform mat4 uReflMat;
  uniform float uReflOn, uTime, uWet, uDoorZ;
  varying vec3 vWPos;
  float gPuddle; vec2 gRipple; float gOutside;
  float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
  }
  float wFbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * wNoise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
  // expanding rings where raindrops land
  vec2 wRipple(vec2 p, float t) {
    vec2 acc = vec2(0.0);
    for (int k = 0; k < 2; k++) {
      vec2 q = p * (1.7 + float(k) * 1.3) + float(k) * 13.7;
      vec2 cell = floor(q); vec2 f = fract(q) - 0.5;
      float h = wHash(cell + float(k) * 7.0);
      float tt = fract(t * (0.75 + h * 0.6) + h * 10.0);
      vec2 d = f - (vec2(wHash(cell + 1.3), wHash(cell + 4.7)) - 0.5) * 0.55;
      float r = length(d);
      float ring = sin((r - tt * 0.42) * 46.0) * smoothstep(0.07, 0.0, abs(r - tt * 0.42)) * (1.0 - tt);
      acc += d / (r + 1e-3) * ring;
    }
    return acc;
  }
`;
const WET_SURFACE = /* glsl */ `
  {
    float outside = smoothstep(uDoorZ - 0.2, uDoorZ + 0.7, vWPos.z);
    gOutside = outside;
    // rain walked in through the door
    float tracked = smoothstep(uDoorZ - 5.0, uDoorZ - 0.4, vWPos.z) * (1.0 - smoothstep(1.0, 3.4, abs(vWPos.x))) * (1.0 - outside);
    float n = wFbm(vWPos.xz * 0.5 + 3.0);
    float level = uWet + outside * 0.2 + tracked * 0.22;
    gPuddle = smoothstep(0.66 - level * 0.5, 0.72 - level * 0.5, n);
    float damp = clamp(level * 1.3 + gPuddle, 0.0, 1.0);
    diffuseColor.rgb *= mix(1.0, 0.45, damp * 0.85);
    roughnessFactor = mix(roughnessFactor * mix(1.0, 0.5, damp), 0.035, gPuddle);
    gRipple = outside * gPuddle * wRipple(vWPos.xz, uTime);
  }
`;
const WET_NORMAL = /* glsl */ `
  #ifdef USE_NORMALMAP_TANGENTSPACE
    normal = normalize(mix(normal, nonPerturbedNormal, gPuddle * 0.94));
  #endif
  normal = normalize(normal + (viewMatrix * vec4(gRipple.x, 0.0, gRipple.y, 0.0)).xyz * 0.22);
`;
const WET_REFLECT = /* glsl */ `
  {
    vec3 wn = inverseTransformDirection(normal, viewMatrix);
    vec4 rc = uReflMat * vec4(vWPos, 1.0);
    vec2 ruv = rc.xy / max(rc.w, 1e-4) + wn.xz * 0.07;
    float inside = step(0.0, rc.w) * step(0.002, ruv.x) * step(ruv.x, 0.998) * step(0.002, ruv.y) * step(ruv.y, 0.998);
    float lod = roughnessFactor * 7.5;
    vec2 px = vec2(0.0035, 0.0035) * roughnessFactor * 6.0;
    vec3 rcol = (textureLod(uRefl, ruv + px * vec2(1, 0.4), lod).rgb + textureLod(uRefl, ruv - px * vec2(0.4, 1), lod).rgb
               + textureLod(uRefl, ruv + px * vec2(-1, 0.6), lod).rgb + textureLod(uRefl, ruv + px * vec2(0.5, -1), lod).rgb) * 0.25;
    float ndv = saturate(dot(normal, normalize(vViewPosition)));
    float fres = 0.13 + 0.87 * pow(1.0 - ndv, 3.2);
    float gloss = pow(1.0 - min(roughnessFactor, 1.0), 2.2);
    // Under the canopy, only cool skylight reaches the rough road bed.
    vec3 road = min(outgoingLight,vec3(.38));
    float grey = dot(road, vec3(.3,.55,.15));
    road = mix(road, grey*vec3(.42,.64,1.),.89);
    outgoingLight = mix(outgoingLight,road*.48,gOutside);
    outgoingLight += clamp(rcol, 0.0, 5.0) * fres * gloss * uReflOn * inside;
    // Reflected strips break up across the aggregate. Keep these local
    // highlights on phones, where we skip the planar capture entirely.
    vec3 spill = mix(vec3(1.,.012,.27), vec3(.32,1.,.01),step(0.,vWPos.x));
    float rangeZ = max(.5,cameraPosition.z-uDoorZ-.4);
    float track = abs(vWPos.x) / max(.5, cameraPosition.z-vWPos.z);
    track *= rangeZ/8.;
    float bands = exp(-abs(track-.75 + wn.x*.34)*16.) + .42*exp(-abs(track-.5 + wn.x*.26)*32.);
    outgoingLight += gOutside * spill * fres * bands * (.05+.4*gPuddle+.19*abs(wn.z)) * (2.-uReflOn);
  }
`;

/**
 * @param camera  the player's camera — the only one the floor reflection follows
 * @param q       quality tier (q.floorRefl = resolution scale, 0 = off)
 */
export function createWetGround(scene, camera, q) {
  REFL.mainCamera = camera;
  const on = q.floorRefl > 0;
  const res = (s) => Math.max(64, Math.floor(s * q.pixelRatio * (q.floorRefl || 0.25)));
  const reflector = new Reflector(new THREE.PlaneGeometry(160, 160), {
    textureWidth: res(window.innerWidth),
    textureHeight: res(window.innerHeight),
    clipBias: 0.003,
    multisample: 0,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;
  reflector.renderOrder = -100; // before the surfaces that sample it
  reflector.material.colorWrite = false;
  reflector.material.depthWrite = false;
  reflector.material.depthTest = false;
  reflector.userData.noShadow = true;
  reflector.userData.noAO = true;
  reflector.visible = on;
  scene.add(reflector);
  reflector.updateMatrixWorld(true);

  const rt = reflector.getRenderTarget();
  rt.texture.generateMipmaps = true;
  rt.texture.minFilter = THREE.LinearMipmapLinearFilter;

  const uniforms = {
    uRefl: { value: rt.texture },
    uReflMat: { value: new THREE.Matrix4() },
    uReflOn: { value: on ? 1 : 0 },
    uTime: { value: 0 },
  };
  const invWorld = reflector.matrixWorld.clone().invert();
  const hidden = []; // not drawn into the reflection: the wet surfaces themselves, dust, etc.

  const render = reflector.onBeforeRender;
  reflector.onBeforeRender = function (renderer, s, cam) {
    if (REFL.paused || cam !== camera) return;
    const shown = hidden.filter((o) => o.visible);
    for (const o of shown) o.visible = false;
    try {
      render.call(this, renderer, s, cam);
    } finally {
      for (const o of shown) o.visible = true;
      this.visible = true;
    }
    uniforms.uReflMat.value.copy(reflector.material.uniforms.textureMatrix.value).multiply(invWorld);
  };

  return {
    uniforms,
    hidden,
    /** Turn a MeshStandardMaterial into a wet, reflective ground material. */
    patch(mat, wet = 0.3) {
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms, { uWet: { value: wet }, uDoorZ: { value: ROOM.halfD } });
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\n' + WET_DECL)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + WET_SURFACE)
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + WET_NORMAL)
          .replace('#include <opaque_fragment>', WET_REFLECT + '\n#include <opaque_fragment>');
      };
      mat.customProgramCacheKey = () => 'rawsoul-wet';
      return mat;
    },
    setEnabled(v) {
      reflector.visible = v;
      uniforms.uReflOn.value = v ? 1 : 0;
    },
    setSize(w, h, scale) {
      rt.setSize(Math.max(64, Math.floor(w * scale)), Math.max(64, Math.floor(h * scale)));
    },
  };
}
