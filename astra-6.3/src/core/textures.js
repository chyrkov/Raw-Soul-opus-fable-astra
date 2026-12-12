// ---------------------------------------------------------------------------
// Canvas-drawn textures: everything with words or graphics on it (signage,
// screens, prints, banknotes, decals) plus a few soft gradients used for light.
// The surfaces themselves come from scanned PBR sets — see core/assets.js.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = 'Menlo, Consolas, "Courier New", monospace';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, { repeat = false, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function grain(g, w, h, amount) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

// --- Text ---------------------------------------------------------------------
const printCache = new Map();
/** Transparent wordmark print for garment chests (slightly cracked, like a real plastisol print). */
export function wordmarkTexture(text, fill) {
  const key = text + fill;
  if (printCache.has(key)) return printCache.get(key);
  const [c, g] = makeCanvas(512, 128);
  g.font = `800 96px ${SANS}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fill;
  g.fillText(text, 256, 68, 492);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(0,0,0,${0.25 + Math.random() * 0.5})`;
    g.lineWidth = 0.4 + Math.random() * 0.8;
    g.beginPath();
    const x = Math.random() * 512;
    const y = 20 + Math.random() * 90;
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 22, y + (Math.random() - 0.5) * 16);
    g.stroke();
  }
  const tex = toTexture(c);
  printCache.set(key, tex);
  return tex;
}

/** A few lines of text / rects on a flat (or transparent) background. */
export function signTexture({ w = 512, h = 256, bg = '#0a0a0a', lines = [] }) {
  const [c, g] = makeCanvas(w, h);
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  for (const l of lines) {
    g.font = `${l.weight ?? 800} ${l.size}px ${l.mono ? MONO : SANS}`;
    g.textAlign = l.align ?? 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = l.color ?? '#f2f2ee';
    g.globalAlpha = l.alpha ?? 1;
    if (l.rect) g.fillRect(...l.rect);
    else g.fillText(l.text, l.x, l.y, l.maxW);
  }
  return toTexture(c);
}

/** One long line of repeating text for scrolling LED tickers. */
export function tickerTexture(text, color = '#ff1fa0', h = 128) {
  const [c, g] = makeCanvas(2048, h);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 2048, h);
  g.font = `800 ${Math.round(h * 0.62)}px ${SANS}`;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  const unit = g.measureText(text).width;
  const n = Math.max(1, Math.round(2048 / unit));
  g.save();
  g.scale(2048 / (unit * n), 1); // fit a whole number of repeats so the loop is seamless
  for (let i = 0; i < n; i++) g.fillText(text, i * unit, h / 2 + 2);
  g.restore();
  return toTexture(c, { repeat: true });
}

/** Portrait "data wall": stacked rows of product codes, bars and big numerals. */
export function dataScreenTexture({ accent = '#a6ff00', title = 'SS26', seed = 1 } = {}) {
  const W = 512;
  const H = 1024;
  const [c, g] = makeCanvas(W, H);
  let s = seed * 9301;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#020303';
  g.fillRect(0, 0, W, H);
  g.fillStyle = accent;
  g.font = `800 200px ${SANS}`;
  g.fillText(title, 24, 190, W - 48);
  g.fillRect(24, 214, W - 48, 6);
  g.font = `400 20px ${MONO}`;
  const words = ['VOID', 'SLAB', 'MONOLITH', 'RUIN', 'COLUMN', 'STATIC', 'BRUT', 'TREAD', 'FOLD', 'NULL'];
  for (let y = 262; y < H - 150; y += 30) {
    g.globalAlpha = 0.45 + rnd() * 0.55;
    const code = `${words[(rnd() * words.length) | 0]}/${String((rnd() * 999) | 0).padStart(3, '0')}`;
    g.fillStyle = rnd() < 0.14 ? '#ff1fa0' : accent;
    g.fillText(code, 24, y);
    g.fillRect(230, y - 14, 20 + rnd() * 250, 12);
  }
  g.globalAlpha = 1;
  g.fillStyle = '#f2f2ee';
  g.font = `800 64px ${SANS}`;
  g.fillText('NO GOLD.', 24, H - 86);
  g.fillText('NO GODS.', 24, H - 24);
  return toTexture(c, { repeat: true });
}

/** Giant slow backdrop for the LED wall behind the mannequins. */
export function ledWallTexture() {
  const W = 1024;
  const H = 1024;
  const [c, g] = makeCanvas(W, H);
  const gr = g.createRadialGradient(512,490,300,512,490,630);
  gr.addColorStop(0,'#ff278e');
  gr.addColorStop(.21,'#b40049');
  gr.addColorStop(.57,'#40001e');
  gr.addColorStop(1,'#0c0010');
  g.fillStyle=gr;
  g.fillRect(0,0,W,H);
  g.translate(512,456);
  g.rotate(-.27);
  for(let i=0;i<102;i++){
    const r=324+i*1.25;
    g.beginPath();
    g.ellipse(0,0,r,r*.79,0,0,Math.PI*2);
    g.strokeStyle=i%6===0?'#ff88ad':'#ff1872';
    g.lineWidth=i%6===0?3:1;
    g.stroke();
  }
  g.beginPath();
  g.ellipse(0,0,322,254,0,0,Math.PI*2);
  g.fillStyle='#160013';
  g.fill();
  g.lineWidth=44;
  g.strokeStyle='#ff6098';
  g.beginPath();
  g.moveTo(-386,345);
  g.lineTo(386,-345);
  g.stroke();
  return toTexture(c, { repeat: true });
}

/** Small e-ink shelf label. */
export function priceTagTexture(name, price) {
  const [c, g] = makeCanvas(256, 96);
  g.fillStyle = '#d9d9d2';
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#0a0a0a';
  g.font = `800 26px ${SANS}`;
  g.fillText(name.toUpperCase(), 12, 36, 232);
  g.font = `700 34px ${MONO}`;
  g.fillText(price, 12, 80);
  g.fillRect(196, 56, 48, 28);
  g.fillStyle = '#a6ff00';
  g.fillRect(200, 60, 40, 20);
  grain(g, 256, 96, 10);
  return toTexture(c);
}

/** Swing tag hung on garments. */
let hangTag = null;
export function hangTagTexture() {
  if (hangTag) return hangTag;
  const [c, g] = makeCanvas(128, 256);
  g.fillStyle = '#0c0c0c';
  g.fillRect(0, 0, 128, 256);
  g.fillStyle = '#f2f2ee';
  g.font = `800 30px ${SANS}`;
  g.save();
  g.translate(64, 150);
  g.rotate(-Math.PI / 2);
  g.textAlign = 'center';
  g.fillText('RAWSOUL', 0, 10);
  g.restore();
  g.fillStyle = '#ff1fa0';
  g.fillRect(0, 232, 128, 24);
  g.fillStyle = '#000';
  g.beginPath();
  g.arc(64, 24, 9, 0, Math.PI * 2);
  g.fill();
  return (hangTag = toTexture(c));
}

/** Face of a banded banknote bundle (top of each cash brick). */
export function banknoteTexture() {
  const [c, g] = makeCanvas(256, 112);
  g.fillStyle = '#5f9a57';
  g.fillRect(0, 0, 256, 112);
  g.strokeStyle = '#2f5f2c';
  g.lineWidth = 5;
  g.strokeRect(9, 9, 238, 94);
  g.lineWidth = 1;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(37,77,35,${0.25 + Math.random() * 0.3})`;
    g.beginPath();
    g.ellipse(128, 56, 34 + i * 3.2, 40 + i * 1.2, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = '#3d7438';
  g.beginPath();
  g.ellipse(128, 56, 30, 38, 0, 0, Math.PI * 2);
  g.fill();
  g.font = `800 30px ${SANS}`;
  g.textBaseline = 'middle';
  g.fillStyle = '#254d23';
  g.fillText('100', 20, 34);
  g.fillText('100', 180, 82);
  g.fillStyle = '#efefe6'; // paper band
  g.fillRect(96, 0, 64, 112);
  g.fillStyle = '#a6ff00';
  g.fillRect(96, 48, 64, 16);
  grain(g, 256, 112, 16);
  return toTexture(c);
}

// --- Decals + light -------------------------------------------------------------
/** Worn stencil paint on the floor (transparent). */
export function stencilTexture(lines, { w = 1024, h = 256, color = '#e9e9e2' } = {}) {
  const [c, g] = makeCanvas(w, h);
  g.fillStyle = color;
  g.textBaseline = 'middle';
  for (const l of lines) {
    g.font = `800 ${l.size}px ${l.mono ? MONO : SANS}`;
    g.textAlign = l.align ?? 'left';
    if (l.rect) g.fillRect(...l.rect);
    else g.fillText(l.text, l.x, l.y, l.maxW);
  }
  // scuff the paint away
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.7})`;
    const s = 1 + Math.random() * 7;
    g.fillRect(Math.random() * w, Math.random() * h, s * (1 + Math.random() * 5), s);
  }
  return toTexture(c);
}

/** Yellow / black hazard chevrons. */
export function hazardTexture() {
  const [c, g] = makeCanvas(256, 64);
  g.fillStyle = '#0a0a0a';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#a6ff00';
  for (let x = -64; x < 256; x += 64) {
    g.beginPath();
    g.moveTo(x, 64);
    g.lineTo(x + 32, 64);
    g.lineTo(x + 96, 0);
    g.lineTo(x + 64, 0);
    g.fill();
  }
  grain(g, 256, 64, 26);
  return toTexture(c, { repeat: true });
}

/** Dark streaks and stains, multiplied over walls (transparent black). */
export function grimeTexture(seed = 1) {
  const [c, g] = makeCanvas(512, 512);
  let s = seed * 7919;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 46; i++) {
    const x = rnd() * 512;
    const len = 120 + rnd() * 380;
    const wd = 3 + rnd() * 26;
    const gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, `rgba(0,0,0,${0.16 + rnd() * 0.3})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x, 0, wd, len);
  }
  for (let i = 0; i < 18; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const r = 30 + rnd() * 110;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(0,0,0,${0.1 + rnd() * 0.2})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return toTexture(c);
}

/** Soft falloff used for neon wall-wash and glow cards. kind: 'linear' (bright edge at v=0) | 'radial' */
const glowCache = {};
export function glowTexture(kind = 'linear') {
  if (glowCache[kind]) return glowCache[kind];
  const radial = kind === 'radial';
  const [c, g] = makeCanvas(radial ? 256 : 8, 256);
  const gr = radial ? g.createRadialGradient(128, 128, 0, 128, 128, 128) : g.createLinearGradient(0, 256, 0, 0);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.12, '#8a8a8a');
  gr.addColorStop(0.4, '#262626');
  gr.addColorStop(1, '#000000');
  g.fillStyle = gr;
  g.fillRect(0, 0, c.width, 256);
  return (glowCache[kind] = toTexture(c));
}

// --- The yellow room -------------------------------------------------------------
/** Faded yellow wallpaper with a faint repeating motif. One tile = ~1m. */
export function wallpaperTexture() {
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#c9b455';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(150,128,40,0.5)';
  g.lineWidth = 3;
  for (let x = 0; x < S; x += 64) {
    for (let y = (x / 64) % 2 ? 32 : 0; y < S; y += 64) {
      g.beginPath(); // small chevron
      g.moveTo(x + 16, y + 40);
      g.lineTo(x + 32, y + 20);
      g.lineTo(x + 48, y + 40);
      g.stroke();
    }
  }
  for (let x = 0; x < S; x += 64) {
    g.fillStyle = 'rgba(120,100,30,0.10)';
    g.fillRect(x, 0, 2, S);
  }
  // water stains creeping down from the ceiling line
  for (let i = 0; i < 4; i++) {
    const x = Math.random() * S;
    const gr = g.createLinearGradient(0, 0, 0, 120 + Math.random() * 200);
    gr.addColorStop(0, 'rgba(96,74,14,0.1)');
    gr.addColorStop(1, 'rgba(96,74,14,0)');
    g.fillStyle = gr;
    g.fillRect(x, 0, 14 + Math.random() * 60, S);
  }
  grain(g, S, S, 12);
  return toTexture(c, { repeat: true });
}

/** Suspended ceiling tiles. One tile of texture = one 0.6m ceiling tile. */
export function ceilingTileTexture() {
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#d2c99c';
  g.fillRect(0, 0, S, S);
  grain(g, S, S, 18);
  for (let i = 0; i < 520; i++) {
    g.fillStyle = `rgba(110,100,60,${0.2 + Math.random() * 0.3})`;
    const r = 0.6 + Math.random() * 1.6;
    g.fillRect(Math.random() * S, Math.random() * S, r, r);
  }
  g.strokeStyle = 'rgba(70,62,34,0.8)';
  g.lineWidth = 6;
  g.strokeRect(0, 0, S, S);
  return toTexture(c, { repeat: true });
}
