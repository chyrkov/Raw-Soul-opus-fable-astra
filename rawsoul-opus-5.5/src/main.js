// ---------------------------------------------------------------------------
// RAWSOUL — entry point. Boots the renderer, builds the world behind a loading
// screen, then runs a small state machine:
//
//   loading → intro → transition → paused ⇄ playing ⇄ modal / cart
//
// Each system lives in its own module and can be changed independently:
//   world/boutique.js   room, fixtures, stock, lights
//   world/garments.js   procedural clothing
//   controls/*          first-person + touch input
//   interaction.js      hover / click picking
//   ui/*                product modal, 3D viewer, cart panel
//   store/cart.js       cart state
//   intro.js            3D type, melt, doors
//   audio.js            generated ambience
// ---------------------------------------------------------------------------
import { inject } from '@vercel/analytics';
import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { PRODUCTS, COLORS, formatPrice } from './config.js';
import { buildBoutique } from './world/boutique.js';
import { Player } from './controls/player.js';
import { TouchControls, IS_TOUCH } from './controls/touch.js';
import { Interaction } from './interaction.js';
import { Intro } from './intro.js';
import { Cart } from './store/cart.js';
import { CartPanel } from './ui/cartPanel.js';
import { ProductModal } from './ui/modal.js';
import { Ambient } from './audio.js';
import { Outfit } from './outfit.js';
import { Wallet } from './store/wallet.js';
import { Congrats } from './ui/congrats.js';
import { Avatar, AVATAR_LAYER } from './world/avatar.js';

// Initialize Vercel Web Analytics
inject();

const $ = (id) => document.getElementById(id);
// resolves on the next frame, or after a short timeout if the tab is hidden (rAF paused)
const nextFrame = () => new Promise((r) => {
  requestAnimationFrame(r);
  setTimeout(r, 120);
});
document.body.classList.toggle('is-touch', IS_TOUCH);

// ---------------------------------------------------------------------------
// Renderer, scene, camera, post-processing
// ---------------------------------------------------------------------------
const canvas = $('scene');
const PIXEL_RATIO = Math.min(window.devicePixelRatio, 1.5); // cap for mid-range GPUs

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(PIXEL_RATIO);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// The store is static, so shadow maps are rendered on demand instead of every frame.
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x040404);
scene.fog = new THREE.FogExp2(0x040404, 0.016);
{
  // soft image-based reflections for chrome, gloss and the polished floor
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();
}

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.08, 120);

const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(window.innerWidth * PIXEL_RATIO, window.innerHeight * PIXEL_RATIO, {
    type: THREE.HalfFloatType,
    samples: 4, // MSAA, since the canvas itself is not antialiased
  }),
);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.5, 1.25));
composer.addPass(new OutputPass());

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------
let state = 'loading';
let world, player, interaction, intro, touch, avatar;
let inStore = false;
let wasInYellow = false;
let partyOn = false;

// Yellow room sound: tube hum normally; once the button is hit, a beat (muffled from outside).
function syncYellowAudio() {
  audio.setHum(wasInYellow && !partyOn ? 1 : 0);
  audio.setParty(partyOn ? (wasInYellow ? 1 : 0.3) : 0);
}

const cart = new Cart();
const audio = new Ambient();
const outfit = new Outfit(); // what the visitor is trying on
const wallet = new Wallet(); // starts at 0 — see the cash pallet behind the counter

const hud = $('hud');
const pauseEl = $('pause');
const hoverLabel = $('hover-label');
const crosshair = $('crosshair');

function setState(next) {
  state = next;
  player?.setEnabled(next === 'playing');
  pauseEl.classList.toggle('hidden', !(next === 'paused' && !IS_TOUCH));
  $('touch-ui').classList.toggle('hidden', !(IS_TOUCH && next === 'playing'));
  crosshair.classList.toggle('hidden', next !== 'playing');
  if (next !== 'playing') showHover(null);
}

function showHover(item) {
  crosshair.classList.toggle('is-hot', !!item);
  hoverLabel.classList.toggle('is-on', !!item);
  if (!item) return;
  if (item.userData.tooltip) return hoverLabel.replaceChildren(item.userData.tooltip);
  if (item.userData.link) {
    hoverLabel.replaceChildren(
      item.userData.link.label,
      Object.assign(document.createElement('small'), { textContent: 'CLICK · OPENS IN A NEW TAB' }),
    );
    return;
  }
  const p = PRODUCTS[item.userData.productId];
  hoverLabel.replaceChildren(
    `${p.name.toUpperCase()} — ${formatPrice(p.price)}`,
    Object.assign(document.createElement('small'), {
      textContent: `${COLORS[item.userData.colorKey].name.toUpperCase()} · CLICK TO INSPECT`,
    }),
  );
}

let toastTimer;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 1800);
}

// ---------------------------------------------------------------------------
// Pointer lock (desktop)
// ---------------------------------------------------------------------------
const isLocked = () => document.pointerLockElement === canvas;

// Fallback for environments where pointer lock is refused (embedded previews,
// iframes, some browsers): walk with WASD, hold the mouse button and drag to
// look, click an item directly with the cursor.
let freeLook = false;
const cursor = { ndc: new THREE.Vector2(), down: false, moved: 0 };

function enableFreeLook() {
  freeLook = true;
  document.body.classList.add('is-free');
  setState('playing');
  toast('DRAG TO LOOK · CLICK AN ITEM');
}

function lock() {
  if (IS_TOUCH || freeLook) return setState('playing');
  try {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  } catch {
    /* handled by the timeout below */
  }
  // If the browser did not grant the lock, never leave the visitor stuck.
  setTimeout(() => {
    if (state === 'paused' && !isLocked()) enableFreeLook();
  }, 250);
}

document.addEventListener('pointerlockchange', () => {
  if (isLocked() && state === 'paused') setState('playing');
  else if (!isLocked() && state === 'playing') setState('paused');
});

pauseEl.addEventListener('click', lock);

/** Leave a UI layer (modal / cart) and go back to walking. */
function resume() {
  if (!inStore) return;
  if (IS_TOUCH) return setState('playing');
  setState('paused');
  lock();
}

// ---------------------------------------------------------------------------
// UI: product modal, cart, sound
// ---------------------------------------------------------------------------
const modal = new ProductModal({
  onAdd: ({ productId, colorKey, size }) => {
    cart.add(productId, colorKey, size);
    toast(`${PRODUCTS[productId].name.toUpperCase()} ADDED TO CART`);
  },
  onClose: resume,
  outfit,
  onTry: ({ productId }) => toast(`WEARING ${PRODUCTS[productId].name.toUpperCase()} — FIND A MIRROR`),
});

const cartPanel = new CartPanel(cart, {
  onOpen: () => {
    setState('cart');
    if (isLocked()) document.exitPointerLock();
  },
  onClose: () => {
    congrats.hide();
    resume();
  },
  outfit,
  wallet,
  onOrder: (order) => {
    rollMoney(1200); // balance drops by what was spent
    congrats.show(order, wallet.balance);
  },
});

// "Continue shopping" closes the popup and the cart, and drops back into the store.
const congrats = new Congrats({
  onContinue: () => {
    if (cartPanel.isOpen) return cartPanel.close();
    congrats.hide(); // the "all secrets found" popup, shown over the store itself
    resume();
  },
});

// Secrets: the money, the gift and the disco ball. Counted in the HUD; finding all three
// earns its own congratulations popup. Session-only, like the things themselves.
const SECRETS = ['money', 'gift', 'disco'];
const found = new Set();
function foundSecret(id) {
  if (found.has(id)) return;
  found.add(id);
  const el = $('secrets');
  el.textContent = `SECRETS ${found.size}/${SECRETS.length}`;
  el.classList.remove('is-bump');
  void el.offsetWidth; // restart the blink
  el.classList.add('is-bump');
  if (found.size < SECRETS.length) return;
  // give the last secret a moment to play out, then wait until the visitor is back on the floor
  const tryShow = () => {
    if (state !== 'playing' && state !== 'paused') return setTimeout(tryShow, 400);
    setState('popup');
    if (isLocked()) document.exitPointerLock();
    congrats.showSecrets(SECRETS.length);
  };
  setTimeout(tryShow, 2600);
}

// Balance readout (top right). It rolls towards the wallet's balance whenever that changes.
const moneyEl = $('money');
const fmtMoney = (n) => `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} USD`;
let moneyShown = 0;
let moneyRaf;
function rollMoney(duration) {
  const from = moneyShown;
  const to = wallet.balance;
  const start = performance.now();
  cancelAnimationFrame(moneyRaf);
  const run = (now) => {
    const t = Math.min((now - start) / duration, 1);
    moneyShown = from + (to - from) * t;
    moneyEl.textContent = fmtMoney(moneyShown);
    if (t < 1) moneyRaf = requestAnimationFrame(run);
  };
  moneyRaf = requestAnimationFrame(run);
}

// The cash pallet: coins sound + the balance racing up by a million.
function stealMoney(stack) {
  // the cash is gone for good; only the empty pallet is left behind
  interaction.remove(stack);
  stack.visible = false;
  renderer.shadowMap.needsUpdate = true;
  audio.coins();
  wallet.add(1_000_000);
  foundSecret('money');
  rollMoney(2000);
}

function openProduct(item) {
  if (!item) return;
  if (item.userData.action === 'steal') return stealMoney(item);
  if (item.userData.action === 'party') {
    audio.click();
    partyOn = world.party.toggle();
    foundSecret('disco');
    syncYellowAudio();
    return;
  }
  if (item.userData.action === 'door') {
    if (world.fitting.toggle(player.pos)) showHover(item); // refresh the open / close tooltip
    else toast('STEP OUT OF THE DOORWAY FIRST');
    return;
  }
  if (item.userData.link) {
    // wall buttons: open the link in a new tab (called from a click, so not blocked)
    window.open(item.userData.link.url, '_blank', 'noopener,noreferrer');
    if (item.userData.once) {
      // one-time pickups (the gift) are gone once claimed
      interaction.remove(item);
      item.visible = false;
      foundSecret('gift');
    }
    if (isLocked()) document.exitPointerLock();
    return;
  }
  setState('modal');
  if (isLocked()) document.exitPointerLock();
  modal.open(item.userData);
}

// Invert look (both axes). Remembered between visits.
const INVERT_KEY = 'rawsoul-invert-look';
function toggleInvert() {
  player.invertLook = !player.invertLook;
  try {
    localStorage.setItem(INVERT_KEY, player.invertLook ? '1' : '0');
  } catch {
    /* ignore */
  }
  toast(`MOUSE LOOK ${player.invertLook ? 'INVERTED' : 'NORMAL'}`);
}

const soundBtn = $('sound-btn');
function syncSoundButton() {
  soundBtn.textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON';
  soundBtn.setAttribute('aria-pressed', String(!audio.muted));
}
function toggleSound() {
  audio.start(); // no-op if already running
  audio.toggle();
  syncSoundButton();
}
soundBtn.addEventListener('click', toggleSound);
syncSoundButton();

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (state === 'intro' && (e.code === 'Enter' || e.code === 'Space')) return enter();
  if (e.code === 'KeyM' && state !== 'loading') return toggleSound();
  if (e.code === 'KeyI' && player) return toggleInvert();
  if (e.code === 'KeyC') {
    if (state === 'playing' || state === 'paused') cartPanel.open();
    else if (state === 'cart') cartPanel.close();
  }
  if (e.code === 'KeyE' && state === 'playing') openProduct(interaction.hovered);
  if (e.code === 'Escape') {
    if (state === 'modal') modal.close();
    else if (state === 'cart') cartPanel.close();
    else if (state === 'popup') {
      congrats.hide();
      resume();
    }
    else if (state === 'playing' && freeLook) setState('paused');
    return;
  }
  // any other key dismisses the "click to walk" screen
  if (state === 'paused' && e.code !== 'KeyC' && e.code !== 'KeyI' && !e.metaKey && !e.ctrlKey && !e.altKey) lock();
});

// free-look fallback: drag to look, click to inspect, hover with the cursor
canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !freeLook) return;
  cursor.down = true;
  cursor.moved = 0;
});
window.addEventListener('mousemove', (e) => {
  cursor.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  if (!freeLook) return;
  hoverLabel.style.left = `${e.clientX}px`;
  hoverLabel.style.top = `${e.clientY + 24}px`;
  if (cursor.down && state === 'playing') {
    player.look(-e.movementX, -e.movementY, 0.004); // "grab the world" drag
    cursor.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
  }
});
window.addEventListener('mouseup', () => {
  if (!cursor.down) return;
  cursor.down = false;
  if (freeLook && state === 'playing' && cursor.moved < 6) openProduct(interaction.cast(cursor.ndc));
});

// click an item under the crosshair
document.addEventListener('mousedown', (e) => {
  if (e.button === 0 && state === 'playing' && isLocked()) openProduct(interaction.hovered);
});

// intro: click anywhere, scroll, or press Enter
function enter() {
  if (state !== 'intro') return;
  state = 'transition';
  $('intro-ui').classList.add('is-out');
  audio.start();
  intro.start();
}
window.addEventListener('pointerdown', enter);
window.addEventListener('wheel', enter, { passive: true });
window.addEventListener('pointermove', (e) => {
  if (!intro) return;
  intro.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  intro.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  intro?.frame();
});

// ---------------------------------------------------------------------------
// Boot: build everything behind the loading screen
// ---------------------------------------------------------------------------
async function progress(value, label) {
  $('loader-fill').style.width = `${Math.round(value * 100)}%`;
  $('loader-pct').textContent = `${Math.round(value * 100)}%`;
  $('loader-status').textContent = label;
  // yield twice so the bar actually paints before the next heavy step
  await nextFrame();
  await nextFrame();
}

async function boot() {
  await progress(0.08, 'LOADING TYPE');
  const fontData = (await import('./assets/helvetiker_bold.typeface.json')).default;
  const font = new FontLoader().parse(fontData);

  await progress(0.3, 'POURING CONCRETE');
  world = buildBoutique(scene, { font });

  await progress(0.62, 'HANGING STOCK');
  player = new Player(camera, canvas, world.colliders);
  player.invertLook = localStorage.getItem(INVERT_KEY) === '1';
  interaction = new Interaction(camera, world.items, world.blockers, showHover);
  // try-on: the clothes-only avatar is drawn by the mirrors' cameras, never by the player's
  avatar = new Avatar(scene, outfit);
  for (const mirror of world.mirrors) mirror.getReflectionCamera(camera).layers.enable(AVATAR_LAYER);
  if (IS_TOUCH) touch = new TouchControls(player, canvas, (x, y) => state === 'playing' && openProduct(interaction.pickAt(x, y)));

  await progress(0.78, 'SETTING THE STAGE');
  intro = new Intro(scene, camera, {
    font,
    doors: world.doors,
    spawn: world.spawn,
    onArrive: () => {
      inStore = true;
      player.spawn(world.spawn, 0);
      hud.classList.remove('hidden');
      renderer.shadowMap.needsUpdate = true;
      setState(IS_TOUCH ? 'playing' : 'paused');
    },
  });

  await progress(0.9, 'COMPILING SHADERS');
  try {
    await renderer.compileAsync(scene, camera);
  } catch {
    /* older drivers: shaders simply compile on first render instead */
  }
  renderer.shadowMap.needsUpdate = true;

  await progress(1, 'READY');
  $('loader').classList.add('is-done');
  $('intro-ui').classList.remove('hidden');
  state = 'intro';
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
const timer = new THREE.Timer();
let time = 0;

function frame(dt) {
  time += dt;
  if (state === 'loading') return;

  if (intro.active) intro.update(dt, time);
  if (inStore) {
    player.update(dt);
    avatar.update(player);
    // the yellow room hums
    const yr = world.yellowRoom;
    const inYellow = player.pos.x < yr.maxX && player.pos.x > yr.minX;
    if (inYellow !== wasInYellow) {
      wasInYellow = inYellow;
      syncYellowAudio();
    }
    interaction.update(dt, state === 'playing' && !IS_TOUCH, freeLook ? cursor.ndc : undefined);
  }
  world.update(time, dt);

  if (state === 'modal') {
    // the boutique frame stays frozen behind the modal; only the viewer renders
    modal.render(dt);
    return;
  }
  composer.render(dt);
}

function tick() {
  requestAnimationFrame(tick);
  timer.update();
  frame(Math.min(timer.getDelta(), 0.05));
}

boot().catch((err) => {
  console.error(err);
  $('loader-status').textContent = 'FAILED TO LOAD — SEE CONSOLE';
});
tick();

if (import.meta.env.DEV) {
  // handy for poking at the scene from the console during development
  window.__rawsoul = { scene, camera, renderer, cart, get world() { return world; }, get player() { return player; }, get intro() { return intro; }, get state() { return state; }, get interaction() { return interaction; }, outfit, wallet, stealMoney, foundSecret, setState, openProduct, enter,
    // advance the simulation manually (useful when the tab is hidden and rAF is paused)
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) frame(dt); } };
}
