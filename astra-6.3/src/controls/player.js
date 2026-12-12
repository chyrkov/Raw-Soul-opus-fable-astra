// ---------------------------------------------------------------------------
// First-person controller: mouse-look (pointer lock), WASD movement, circle-vs-
// box collision against the boutique's colliders, and a subtle head-bob.
// Touch input feeds the same controller through `axis` and `look()`.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const EYE = 1.68; // eye height, metres
const RADIUS = 0.36; // body radius used for collision
const WALK = 3.1; // m/s
const RUN = 5.2;
const MAX_PITCH = 1.45; // ~83°, so the camera can never flip over

export class Player {
  constructor(camera, dom, colliders) {
    this.camera = camera;
    this.dom = dom;
    this.colliders = colliders;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.enabled = false;
    this.keys = new Set();
    this.axis = { x: 0, y: 0 }; // analogue input from the touch joystick
    this.invertLook = false; // flips both look axes (toggled with the I key)
    this.bobPhase = 0;
    this.bobAmount = 0;

    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || document.pointerLockElement !== this.dom) return;
      this.look(e.movementX, e.movementY, 0.0021);
    });
  }

  spawn(position, yaw = 0) {
    this.pos.set(position.x, 0, position.z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.apply(0);
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) {
      this.vel.set(0, 0, 0);
      this.keys.clear();
      this.axis.x = this.axis.y = 0;
    }
  }

  look(dx, dy, sensitivity) {
    if (this.invertLook) sensitivity = -sensitivity;
    this.yaw -= dx * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sensitivity, -MAX_PITCH, MAX_PITCH);
  }

  /** True if a circle of RADIUS at (x, z) overlaps any collider box. */
  blocked(x, z) {
    for (const b of this.colliders) {
      const cx = Math.max(b.minX, Math.min(x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < RADIUS * RADIUS) return true;
    }
    return false;
  }

  update(dt) {
    const k = this.keys;
    let ix = 0;
    let iz = 0;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) iz += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) iz -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
      ix += this.axis.x;
      iz += this.axis.y;
    }
    const len = Math.hypot(ix, iz);
    if (len > 1) {
      ix /= len;
      iz /= len;
    }
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? RUN : WALK;

    // input is relative to where the player is facing
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const tx = (-sin * iz + cos * ix) * speed;
    const tz = (-cos * iz - sin * ix) * speed;
    const ease = Math.min(1, dt * 10);
    this.vel.x += (tx - this.vel.x) * ease;
    this.vel.z += (tz - this.vel.z) * ease;

    // move one axis at a time so the player slides along obstacles
    const nx = this.pos.x + this.vel.x * dt;
    if (!this.blocked(nx, this.pos.z)) this.pos.x = nx;
    else this.vel.x = 0;
    const nz = this.pos.z + this.vel.z * dt;
    if (!this.blocked(this.pos.x, nz)) this.pos.z = nz;
    else this.vel.z = 0;

    this.apply(dt);
  }

  apply(dt) {
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.bobAmount += (Math.min(moving / WALK, 1.4) - this.bobAmount) * Math.min(1, dt * 8);
    this.bobPhase += moving * dt * 2.1;
    const bobY = Math.sin(this.bobPhase * 2) * 0.028 * this.bobAmount;
    const bobX = Math.cos(this.bobPhase) * 0.018 * this.bobAmount;

    this.camera.position.set(
      this.pos.x + Math.cos(this.yaw) * bobX,
      EYE + bobY,
      this.pos.z - Math.sin(this.yaw) * bobX,
    );
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}

export const EYE_HEIGHT = EYE;
