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

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.spin = 0;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.rotY += e.movementX * 0.011;
      this.rotX = THREE.MathUtils.clamp(this.rotX + e.movementY * 0.008, -0.7, 0.7);
      this.spin = e.movementX * 0.011;
      this.idle = 0;
    });
    const end = () => (this.dragging = false);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + e.deltaY * 0.001), 0.6, 1.6);
    }, { passive: false });

    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Swap the displayed product. `keepPose` preserves rotation (colour change). */
  show(productId, colorKey, variant, keepPose = false) {
    if (this.item) {
      this.pivot.remove(this.item);
      disposeItem(this.item);
    }
    this.item = buildItem(productId, colorKey, variant);
    // centre the item on the pivot and frame it
    const bounds = new THREE.Box3().setFromObject(this.item);
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    this.item.position.sub(sphere.center);
    this.pivot.add(this.item);
    this.baseDist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.08;
    if (!keepPose) {
      this.rotY = -0.5;
      this.rotX = 0.12;
      this.spin = 0;
      this.idle = 0;
      this.zoom = 1;
    }
    this.resize();
  }

  render(dt) {
    if (!this.dragging) {
      // inertia after a drag, then a slow showroom turn once idle
      this.rotY += this.spin;
      this.spin *= 0.92;
      this.idle += dt;
      if (this.idle > 1.6) this.rotY += dt * 0.45;
    }
    this.pivot.rotation.set(this.rotX, this.rotY, 0);
    this.camera.position.set(0, 0, this.baseDist * this.zoom);
    this.renderer.render(this.scene, this.camera);
  }
}
