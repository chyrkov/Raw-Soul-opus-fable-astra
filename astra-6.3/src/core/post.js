// ---------------------------------------------------------------------------
// Post-processing: HDR scene → ground-truth AO → bloom → tone map → lens.
// The "lens" pass is what makes it read as a camera rather than a renderer:
// chromatic fringing towards the edges, vignette, cool-shadow grade and grain.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { REFL } from '../world/reflect.js';

const LensShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uPulse: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uPulse; uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      // lateral chromatic aberration, growing towards the corners (+ a kick on events)
      vec2 off = c * (r2 * 0.0045 + uPulse * 0.012);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      // grade: shadows lean cold, highlights stay warm, gentle S-curve
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col *= mix(vec3(0.90, 1.0, 1.10), vec3(1.03, 1.0, 0.97), smoothstep(0.0, 0.55, l));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.22);
      // vignette
      col *= 1.0 - smoothstep(0.2, 1.1, r2 * 2.2) * 0.5;
      // film grain, stronger in the dark
      float g = hash(vUv * uRes + fract(uTime) * 311.0) - 0.5;
      col += g * mix(0.035, 0.014, l);
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

export function createPost(renderer, scene, camera, q) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa }),
  );
  composer.addPass(new RenderPass(scene, camera));

  // Ambient occlusion. Its normal pre-pass re-renders the scene with an override
  // material, so mirrors are paused and see-through effects are hidden for it.
  const aoHidden = [];
  const gtao = new GTAOPass(scene, camera, size.x, size.y);
  gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
  gtao.blendIntensity = 0.95;
  gtao.enabled = q.ao;
  const gtaoRender = gtao.render.bind(gtao);
  gtao.render = (...args) => {
    REFL.paused = true;
    const shown = aoHidden.filter((o) => o.visible);
    for (const o of shown) o.visible = false;
    try {
      gtaoRender(...args);
    } finally {
      for (const o of shown) o.visible = true;
      REFL.paused = false;
    }
  };
  composer.addPass(gtao);

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.36, 0.55, 1.15);
  // The skyline HDR has sub-pixel light sources many stops above white.
  // Limit only the blur input so they keep their sparkle without flooding the lens.
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader
    .replace('float v = luminance', 'texel.rgb *= min(1., 3.2 / max(0.001, max(texel.r, max(texel.g, texel.b)))); float v = luminance');
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);

  return {
    composer,
    gtao,
    bloom,
    lens,
    /** Collect everything that must not write into the AO normal buffer. */
    scanTransparent(root) {
      aoHidden.length = 0;
      root.traverse((o) => {
        if (!(o.isMesh || o.isPoints)) return;
        const m = o.material;
        if (o.userData.noAO || m.transparent || m.blending === THREE.AdditiveBlending || m.colorWrite === false) aoHidden.push(o);
      });
    },
    setSize(w, h, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(w, h);
      lens.uniforms.uRes.value.set(w * pixelRatio, h * pixelRatio);
    },
    render(dt, time) {
      lens.uniforms.uTime.value = time;
      lens.uniforms.uPulse.value *= Math.pow(0.02, dt); // event kicks decay
      composer.render(dt);
    },
    pulse(amount = 1) {
      lens.uniforms.uPulse.value = Math.max(lens.uniforms.uPulse.value, amount);
    },
  };
}
