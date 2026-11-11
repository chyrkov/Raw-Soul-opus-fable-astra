// ---------------------------------------------------------------------------
// Touch fallback: a virtual joystick for movement, drag anywhere else to look,
// and tap to inspect an item. Drives the same Player as keyboard + mouse.
// ---------------------------------------------------------------------------

export const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window;

const STICK_RANGE = 42; // px the knob can travel from centre

export class TouchControls {
  /**
   * @param player  Player instance
   * @param canvas  main scene canvas (look + tap surface)
   * @param onTap   (clientX, clientY) => void
   */
  constructor(player, canvas, onTap) {
    this.player = player;
    this.base = document.getElementById('joystick');
    this.knob = document.getElementById('stick');
    this.stickId = null;
    this.lookId = null;
    this.last = { x: 0, y: 0 };
    this.tap = null;

    // --- joystick ---
    this.base.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      this.stickId = t.identifier;
      this.moveStick(t);
    }, { passive: false });
    this.base.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === this.stickId) this.moveStick(t);
    }, { passive: false });
    const release = (e) => {
      for (const t of e.changedTouches) if (t.identifier === this.stickId) this.resetStick();
    };
    this.base.addEventListener('touchend', release);
    this.base.addEventListener('touchcancel', release);

    // --- look + tap ---
    canvas.addEventListener('touchstart', (e) => {
      if (this.lookId !== null) return;
      const t = e.changedTouches[0];
      this.lookId = t.identifier;
      this.last = { x: t.clientX, y: t.clientY };
      this.tap = { x: t.clientX, y: t.clientY, time: performance.now() };
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== this.lookId) continue;
        if (this.player.enabled) this.player.look(t.clientX - this.last.x, t.clientY - this.last.y, 0.0052);
        this.last = { x: t.clientX, y: t.clientY };
      }
    }, { passive: true });
    const endLook = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== this.lookId) continue;
        this.lookId = null;
        const moved = Math.hypot(t.clientX - this.tap.x, t.clientY - this.tap.y);
        if (moved < 12 && performance.now() - this.tap.time < 300) onTap(t.clientX, t.clientY);
      }
    };
    canvas.addEventListener('touchend', endLook);
    canvas.addEventListener('touchcancel', () => (this.lookId = null));
  }

  moveStick(t) {
    const r = this.base.getBoundingClientRect();
    let dx = t.clientX - (r.left + r.width / 2);
    let dy = t.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > STICK_RANGE) {
      dx *= STICK_RANGE / len;
      dy *= STICK_RANGE / len;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    if (this.player.enabled) {
      this.player.axis.x = dx / STICK_RANGE;
      this.player.axis.y = -dy / STICK_RANGE;
    }
  }

  resetStick() {
    this.stickId = null;
    this.knob.style.transform = '';
    this.player.axis.x = this.player.axis.y = 0;
  }
}
