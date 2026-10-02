// ---------------------------------------------------------------------------
// Item interaction: raycasts from the crosshair (or a tap position), highlights
// the product under it, and reports hover changes.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { PALETTE } from './config.js';

const REACH = 4.6; // metres
const CENTER = new THREE.Vector2(0, 0);

export class Interaction {
  /**
   * @param camera
   * @param items     interactive product groups (userData.productId set)
   * @param blockers  large meshes that hide items behind them
   * @param onHover   (item | null) => void
   */
  constructor(camera, items, blockers, onHover) {
    this.camera = camera;
    this.items = items;
    this.targets = [...items, ...blockers];
    this.onHover = onHover;
    this.hovered = null;
    this.ray = new THREE.Raycaster();
    this.ray.far = REACH;
    this.frame = 0;
  }

  /** Nearest product along the current ray, or null if something blocks it. */
  cast(ndc) {
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.intersectObjects(this.targets, true)[0];
    if (!hit) return null;
    let o = hit.object;
    while (o && !o.userData.productId && !o.userData.link && !o.userData.action) o = o.parent;
    return o ?? null;
  }

  /** Pick at a screen position (touch taps). */
  pickAt(clientX, clientY) {
    return this.cast(new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1));
  }

  /** Take an item out of the world's interactive set (e.g. once it has been taken). */
  remove(item) {
    if (this.hovered === item) this.setHovered(null);
    this.items.splice(this.items.indexOf(item), 1);
    this.targets.splice(this.targets.indexOf(item), 1);
  }

  setHovered(item) {
    if (item === this.hovered) return;
    if (this.hovered) tint(this.hovered, false);
    this.hovered = item;
    if (item) tint(item, true);
    this.onHover(item);
  }

  /** @param ndc where to pick from; defaults to the crosshair (screen centre) */
  update(dt, active, ndc = CENTER) {
    // raycast every other frame — plenty for a crosshair
    if (!active) this.setHovered(null);
    else if (this.frame++ % 2 === 0) this.setHovered(this.cast(ndc));

    // ease every item towards its resting / hovered scale
    const ease = Math.min(1, dt * 12);
    for (const item of this.items) {
      const target = item === this.hovered ? item.userData.hoverScale : 1;
      const s = item.scale.x + (target - item.scale.x) * ease;
      if (Math.abs(s - item.scale.x) > 1e-5) item.scale.setScalar(s);
    }
  }
}

function tint(item, on) {
  for (const m of item.userData.mats) {
    if (on) {
      m.emissive.set(PALETTE.green);
      m.emissiveIntensity = item.userData.glow ?? 0.32;
    } else {
      m.emissive.set(m.userData.baseEmissive);
      m.emissiveIntensity = m.userData.baseIntensity;
    }
  }
}
