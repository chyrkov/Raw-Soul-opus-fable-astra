// ---------------------------------------------------------------------------
// "Order placed" popup with a confetti burst (2D canvas, brand colours).
// ---------------------------------------------------------------------------
import { BRAND, formatPrice } from '../config.js';

const $ = (id) => document.getElementById(id);
const COLORS = ['#ff1fa0', '#a6ff00', '#f2f2ee'];

export class Congrats {
  /** @param onContinue () => void — "continue shopping" was pressed */
  constructor({ onContinue }) {
    this.el = $('congrats');
    this.canvas = $('confetti');
    this.g = this.canvas.getContext('2d');
    this.parts = [];
    this.isOpen = false;
    $('congrats-continue').addEventListener('click', onContinue);
    $('congrats-like').addEventListener('click', () => {
      // falls back to the YouTube channel until a video link is set in config.js
      window.open(BRAND.videoUrl || BRAND.links[1].url, '_blank', 'noopener,noreferrer');
    });
  }

  /** An order went through. */
  show(order, balanceLeft) {
    const pieces = order.lines.reduce((n, l) => n + l.qty, 0);
    this.open({
      ref: `ORDER ${order.id}`,
      sub: 'YOUR ORDER IS PLACED',
      big: formatPrice(order.total),
      meta: `${pieces} ${pieces === 1 ? 'PIECE' : 'PIECES'} · PAID IN CASH`,
      note: `${balanceLeft.toLocaleString('en-US').replace(/,/g, ' ')} USD LEFT`,
      action: 'CONTINUE SHOPPING',
    });
  }

  /** Every secret in the store has been found. */
  showSecrets(total) {
    this.open({
      ref: 'STORE 001 / CLASSIFIED',
      sub: 'YOU FOUND ALL THE SECRETS',
      big: `${total}/${total}`,
      meta: 'THE MONEY · THE GIFT · THE DISCO BALL',
      note: 'NOTHING LEFT TO HIDE',
      action: 'CONTINUE',
    });
  }

  open({ ref, sub, big, meta, note, action }) {
    $('congrats-ref').textContent = ref;
    $('congrats-sub').textContent = sub;
    $('congrats-total').textContent = big;
    $('congrats-items').textContent = meta;
    $('congrats-left').textContent = note;
    $('congrats-continue').textContent = action;
    this.el.classList.remove('hidden');
    this.isOpen = true;

    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.parts = [];
    const w = this.canvas.width;
    const h = this.canvas.height;
    // one big burst from the centre, then two from the lower corners
    this.burst(w / 2, h * 0.45, 150, 0, Math.PI * 2, 16);
    this.timers = [
      setTimeout(() => this.burst(0, h, 90, -Math.PI * 0.42, 0.5, 26), 350),
      setTimeout(() => this.burst(w, h, 90, -Math.PI * 0.58, 0.5, 26), 500),
      setTimeout(() => this.burst(w / 2, h * 0.3, 110, 0, Math.PI * 2, 13), 900),
    ];
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  hide() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.add('hidden');
    cancelAnimationFrame(this.raf);
    this.timers?.forEach(clearTimeout);
    this.parts = [];
  }

  /** Throw `count` pieces from (x, y) around `angle` ± `spread` at up to `speed`. */
  burst(x, y, count, angle, spread, speed) {
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * spread * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.parts.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        w: 6 + Math.random() * 10,
        h: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.4,
        life: 1,
        decay: 0.004 + Math.random() * 0.006,
        color: COLORS[(Math.random() * COLORS.length) | 0],
      });
    }
  }

  tick(now) {
    const k = Math.min((now - this.last) / 16.7, 3); // frame-rate independent
    this.last = now;
    const { g, canvas } = this;
    g.clearRect(0, 0, canvas.width, canvas.height);
    this.parts = this.parts.filter((p) => p.life > 0 && p.y < canvas.height + 40);
    for (const p of this.parts) {
      p.vx *= Math.pow(0.985, k);
      p.vy = p.vy * Math.pow(0.985, k) + 0.32 * k; // drag + gravity
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.rot += p.spin * k;
      p.life -= p.decay * k;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.globalAlpha = Math.min(1, p.life * 3);
      g.fillStyle = p.color;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2))); // flutter
      g.restore();
    }
    if (this.isOpen && (this.parts.length || now - this.last < 2000)) this.raf = requestAnimationFrame((t) => this.tick(t));
  }
}
