// ---------------------------------------------------------------------------
// Rotate-to-inspect viewer used inside the product modal. It owns a separate
// renderer / scene / camera, completely independent from the main boutique.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PALETTE } from '../config.js';
import { hdr } from '../core/assets.js';
import { buildItem, disposeItem } from '../world/garments.js';

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    // a real photo studio for reflections; the generated room is only a fallback
    this.scene.environment = hdr.studio ? pmrem.fromEquirectangular(hdr.studio).texture : pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.6;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 30);

    // studio lighting: warm key, toxic rims
    const key = new THREE.DirectionalLight(PALETTE.warmLight, 1.6);
    key.position.set(1.5, 2.5, 3);
    const rimPink = new THREE.DirectionalLight(PALETTE.pink, 2.2);
    rimPink.position.set(-3, 1, -2);
    const rimGreen = new THREE.DirectionalLight(PALETTE.green, 1.4);
    rimGreen.position.set(3, -0.5, -2.5);
    this.scene.add(key, rimPink, rimGreen, new THREE.HemisphereLight(0xffffff, 0x222222, 0.6));

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.item = null;

    this.rotY = 0;
    this.rotX = 0;
    this.spin = 0; // angular velocity carried over from a drag
    this.idle = 0;
    this.baseDist = 2;
    this.zoom = 1;
    this.dragging = false;

    this.presets = document.querySelectorAll('[data-pose]');
    this.presets.forEach(button => button.addEventListener('click', () => {
      const pose = button.dataset.pose;
      this.select(pose);
      this.rotY = (this.shoes ? -Math.PI / 2 : 0) + (pose === 'back' ? Math.PI : pose === 'detail' ? -.32 : 0);
      this.rotX = pose === 'detail' ? .08 : 0;
      this.zoom = pose === 'detail' ? 1.57 : 1;
      this.spin = this.idle = 0;
    }));
    const points = new Map();
    const span = () => {
      const [a, b] = points.values();
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    };
    const zoomBy = ratio => {
      this.select(null);
      this.zoom = THREE.MathUtils.clamp(this.zoom * ratio, .6, 1.85);
      this.idle = 0;
    };
    canvas.addEventListener('pointerdown', e => {
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.select(null);
      this.dragging = true;
      this.spin = this.idle = 0;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      const point = points.get(e.pointerId);
      if (!point) return;
      const before = points.size > 1 ? span() : 0;
      const dx = e.clientX - point.x;
      const dy = e.clientY - point.y;
      point.x = e.clientX;
      point.y = e.clientY;
      if (before) return zoomBy(span() / before);
      this.rotY += dx * .011;
      this.rotX = THREE.MathUtils.clamp(this.rotX + dy * .008, -.7, .7);
      this.spin = dx * .011;
      this.idle = 0;
    });
    canvas.addEventListener('lostpointercapture', e => {
      points.delete(e.pointerId);
      this.dragging = points.size > 0;
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * .001));
    }, { passive: false });

    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }

  select(pose) {
    this.pose = pose;
    for (const button of this.presets)
      button.setAttribute('aria-pressed', String(button.dataset.pose === pose));
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.extent) return;
    const { x, y, z } = this.extent;
    const coverage = h < 450 ? .69 : .735;
    const frame = Math.max(y / coverage, Math.max(x,z) / (.81 * this.camera.aspect));
    this.baseDist = .5 * frame / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) + .29 * z;
  }

  /** Swap the displayed product. `keepPose` preserves rotation (colour change). */
  show(productId, colorKey, variant, keepPose = false) {
    if (this.item) {
      this.pivot.remove(this.item);
      disposeItem(this.item);
    }
    this.shoes = productId === 'sneaker';
    this.item = buildItem(productId, colorKey, productId === 'knit' ? 'worn' : variant, true);
    // centre the item on the pivot and frame it
    const bounds = new THREE.Box3().setFromObject(this.item);
    this.item.position.sub(bounds.getCenter(new THREE.Vector3()));
    this.pivot.add(this.item);
    this.extent = bounds.getSize(new THREE.Vector3());
    if (!keepPose) {
      this.select(null);
      this.rotY = this.shoes ? -.85 : -.25;
      this.rotX = this.shoes || productId === 'cap' ? .31 : .08;
      this.spin = 0;
      this.idle = 0;
      this.zoom = 1;
    }
    this.resize();
  }

  render(dt) {
    if (!this.dragging) {
      // inertia after a drag, then a slow showroom turn once idle
      const decay = .92 ** (dt * 60);
      this.rotY += this.spin * (1 - decay) / .08;
      this.spin *= decay;
      this.idle += dt;
      if (!this.pose && this.idle > 2.8) this.rotY += dt * .3;
    }
    this.pivot.rotation.set(this.rotX, this.rotY, 0);
    this.camera.position.set(0, 0, this.baseDist / this.zoom);
    this.renderer.render(this.scene, this.camera);
  }
}
