// ---------------------------------------------------------------------------
// Procedural textures. Everything is drawn onto 2D canvases at load time, so
// the project ships no image assets.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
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

function blotches(g, w, h, count, dark, light) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const r = 40 + Math.random() * 170;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, Math.random() < 0.55 ? dark : light);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

// --- Board-formed concrete: one canvas = one 2.4m x 1.2m formwork panel -----
let concreteCanvas = null;
function getConcreteCanvas() {
  if (concreteCanvas) return concreteCanvas;
  const W = 1024;
  const H = 512;
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = '#8f8f8c';
  g.fillRect(0, 0, W, H);
  blotches(g, W, H, 70, 'rgba(30,30,30,0.05)', 'rgba(230,230,225,0.04)');
  // faint vertical pour streaks
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,20,20' : '235,235,230'},${0.02 + Math.random() * 0.04})`;
    g.fillRect(Math.random() * W, 0, 2 + Math.random() * 14, H);
  }
  grain(g, W, H, 20);
  // air pockets
  for (let i = 0; i < 380; i++) {
    g.fillStyle = `rgba(25,25,25,${0.15 + Math.random() * 0.35})`;
    g.beginPath();
    g.arc(Math.random() * W, Math.random() * H, 0.6 + Math.random() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  // formwork seams on the tile edge so they line up when the texture repeats
  g.strokeStyle = 'rgba(15,15,15,0.5)';
  g.lineWidth = 4;
  g.strokeRect(0, 0, W, H);
  g.strokeStyle = 'rgba(240,240,235,0.12)';
  g.lineWidth = 2;
  g.strokeRect(5, 5, W - 10, H - 10);
  // tie-rod holes
  for (const [x, y] of [[150, 128], [W - 150, 128], [150, H - 128], [W - 150, H - 128]]) {
    const gr = g.createRadialGradient(x, y, 2, x, y, 13);
    gr.addColorStop(0, 'rgba(10,10,10,0.9)');
    gr.addColorStop(0.7, 'rgba(40,40,40,0.55)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - 14, y - 14, 28, 28);
  }
  concreteCanvas = c;
  return c;
}

function finish(tex, repX, repY) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Concrete texture sized so one formwork panel is ~2.4m x 1.2m. */
export function concreteTexture(widthM, heightM) {
  return finish(new THREE.CanvasTexture(getConcreteCanvas()), widthM / 2.4, heightM / 1.2);
}

/** Dark polished concrete for the floor. */
export function floorTexture(repX, repY) {
  const S = 1024;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#1b1b1b';
  g.fillRect(0, 0, S, S);
  blotches(g, S, S, 140, 'rgba(0,0,0,0.22)', 'rgba(120,120,118,0.07)');
  grain(g, S, S, 12);
  // saw-cut control joints
  g.strokeStyle = 'rgba(0,0,0,0.75)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, S, S);
  return finish(new THREE.CanvasTexture(c), repX, repY);
}

// --- Fabric weave, used as a bump map on garments ---------------------------
let fabricBump = null;
export function getFabricBump() {
  if (fabricBump) return fabricBump;
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      const v = 110 + ((x / 2 + y / 2) % 2) * 30 + Math.random() * 30;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 2, 2);
    }
  }
  fabricBump = new THREE.CanvasTexture(c);
  fabricBump.wrapS = fabricBump.wrapT = THREE.RepeatWrapping;
  fabricBump.repeat.set(10, 10);
  return fabricBump;
}

// --- Text on a canvas: chest prints, signage, poster ------------------------
const printCache = new Map();
/** Transparent wordmark print for garment chests. */
export function wordmarkTexture(text, fill) {
  const key = text + fill;
  if (printCache.has(key)) return printCache.get(key);
  const [c, g] = makeCanvas(512, 128);
  g.font = '800 96px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fill;
  g.fillText(text, 256, 68, 492);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  printCache.set(key, tex);
  return tex;
}

/** Opaque sign: a few lines of text on a flat background. */
export function signTexture({ w = 512, h = 256, bg = '#0a0a0a', lines = [] }) {
  const [c, g] = makeCanvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  for (const l of lines) {
    g.font = `${l.weight ?? 800} ${l.size}px ${l.mono ? 'Menlo, Consolas, monospace' : '"Helvetica Neue", Helvetica, Arial, sans-serif'}`;
    g.textAlign = l.align ?? 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = l.color ?? '#f2f2ee';
    if (l.rect) g.fillRect(...l.rect);
    else g.fillText(l.text, l.x, l.y, l.maxW);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Face of a banded banknote bundle (top of each cash brick). */
export function banknoteTexture() {
  const [c, g] = makeCanvas(256, 112);
  g.fillStyle = '#5f9a57';
  g.fillRect(0, 0, 256, 112);
  g.strokeStyle = '#2f5f2c';
  g.lineWidth = 5;
  g.strokeRect(9, 9, 238, 94);
  g.fillStyle = '#3d7438';
  g.beginPath();
  g.ellipse(128, 56, 30, 38, 0, 0, Math.PI * 2);
  g.fill();
  g.font = '800 30px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillStyle = '#254d23';
  g.fillText('100', 20, 34);
  g.fillText('100', 180, 82);
  // paper band
  g.fillStyle = '#efefe6';
  g.fillRect(96, 0, 64, 112);
  g.fillStyle = '#a6ff00';
  g.fillRect(96, 48, 64, 16);
  grain(g, 256, 112, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// --- The yellow room -----------------------------------------------------------
/** Faded yellow wallpaper with a faint repeating motif. One tile = ~1m. */
export function wallpaperTexture(repX, repY) {
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#c9b455';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(150,128,40,0.5)';
  g.lineWidth = 2;
  for (let x = 0; x < S; x += 32) {
    for (let y = (x / 32) % 2 ? 16 : 0; y < S; y += 32) {
      g.beginPath(); // small chevron
      g.moveTo(x + 8, y + 20);
      g.lineTo(x + 16, y + 10);
      g.lineTo(x + 24, y + 20);
      g.stroke();
    }
  }
  for (let x = 0; x < S; x += 32) {
    g.fillStyle = 'rgba(120,100,30,0.10)';
    g.fillRect(x, 0, 1, S);
  }
  blotches(g, S, S, 14, 'rgba(90,70,10,0.10)', 'rgba(255,240,170,0.08)');
  grain(g, S, S, 10);
  return finish(new THREE.CanvasTexture(c), repX, repY);
}

/** Damp, worn office carpet. */
export function carpetTexture(repX, repY) {
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#8a7a41';
  g.fillRect(0, 0, S, S);
  blotches(g, S, S, 22, 'rgba(50,40,10,0.16)', 'rgba(190,170,90,0.08)');
  grain(g, S, S, 34);
  return finish(new THREE.CanvasTexture(c), repX, repY);
}

/** Suspended ceiling tiles. One tile of texture = one 0.6m ceiling tile. */
export function ceilingTileTexture(repX, repY) {
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#d2c99c';
  g.fillRect(0, 0, S, S);
  grain(g, S, S, 16);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = 'rgba(110,100,60,0.35)';
    g.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5);
  }
  g.strokeStyle = 'rgba(80,72,40,0.7)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, S, S);
  return finish(new THREE.CanvasTexture(c), repX, repY);
}

/** White-to-black vertical ramp for additive light beams. */
export function beamTexture() {
  const [c, g] = makeCanvas(8, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.35, '#555555');
  gr.addColorStop(1, '#000000');
  g.fillStyle = gr;
  g.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
