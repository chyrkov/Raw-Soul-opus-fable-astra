// ---------------------------------------------------------------------------
// The visitor's body double. It has no body — only the clothes being tried on —
// and lives on its own render layer, so the first-person camera never sees it
// but the mirrors do.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { buildItem, disposeItem } from './garments.js';

export const AVATAR_LAYER = 1;

export class Avatar {
  constructor(scene, outfit) {
    this.outfit = outfit;
    this.group = new THREE.Group();
    scene.add(this.group);
    outfit.addEventListener('change', () => this.rebuild());
    this.rebuild();
  }

  rebuild() {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      disposeItem(child);
    }
    const { slots } = this.outfit;
    for (const { slot, productId, colorKey } of this.outfit.items) {
      const item = buildItem(productId, colorKey, 'worn');
      // outerwear is cut roomier when there is a layer underneath it
      if (slot === 'outer' && slots.top) item.scale.set(1.1, 1, 1.14);
      item.traverse((o) => o.layers.set(AVATAR_LAYER));
      this.group.add(item);
    }
  }

  /** Follow the player: same spot on the floor, facing where they look. */
  update(player) {
    this.group.position.set(player.pos.x, 0, player.pos.z);
    this.group.rotation.y = player.yaw + Math.PI;
  }
}
