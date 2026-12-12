// ---------------------------------------------------------------------------
// RAWSOUL v2 — entry point. Loads the scanned assets, builds the world behind
// the boot screen, then runs the same small state machine as v1:
//
//   loading → intro → transition → paused ⇄ playing ⇄ modal / cart / popup
//
//   core/assets.js      CC0 PBR scans + HDRIs
//   core/post.js        AO, bloom, tone map, lens
//   core/quality.js     tiers + automatic step-down
//   world/boutique.js   store, street, lights, secrets
//   world/reflect.js    wet-floor planar reflection
//   world/garments.js   procedural clothing
//   controls/*, interaction.js, ui/*, store/*, intro.js, audio.js
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';

import { PRODUCTS, COLORS, formatPrice } from './config.js';
import { loadAssets, hdr } from './core/assets.js';
import { pickQuality, stepDown } from './core/quality.js';
import { createPost } from './core/post.js';
import { buildBoutique } from './world/boutique.js';
import { createWetGround, REFL } from './world/reflect.js';
import { FX_TIME } from './world/materials.js';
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

const $ = (id) => document.getElementById(id);
// resolves on the next frame, or after a short timeout if the tab is hidden (rAF paused)
const nextFrame = () => new Promise((r) => {
  requestAnimationFrame(r);
  setTimeout(r, 120);
});
document.body.classList.toggle('is-touch', IS_TOUCH);
if (IS_TOUCH) document.querySelector('.modal__viewer-hint').textContent = 'DRAG TO ROTATE · PINCH TO ZOOM';

// ---------------------------------------------------------------------------
// Renderer, scene, camera
// ---------------------------------------------------------------------------
const canvas = $('scene');
let q = pickQuality(IS_TOUCH);

function createRenderer() {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch (error) {
    $('loader-status').textContent = 'WEBGL 2 UNAVAILABLE — ENABLE HARDWARE ACCELERATION';
    throw error;
  }
}
const renderer = createRenderer();
renderer.setPixelRatio(q.pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// The store is static, so shadow maps are rendered on demand instead of every frame.
renderer.shadowMap.autoUpdate = false;

const FOG = 0x04060a;
const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.FogExp2(FOG, 0.021);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.08, 120);

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------
let state = 'loading';
let world, player, interaction, intro, touch, avatar, post, wet;
let cityEnv, storeEnv;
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
    audio.score?.cue([76, 81]);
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
    audio.score?.cue([69, 72, 76, 83, 88]);
    rollMoney(1200); // balance drops by what was spent
    setState('popup');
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
  $('secrets-count').textContent = `${found.size}/${SECRETS.length}`;
  el.querySelectorAll('i').forEach((pip, i) => pip.classList.toggle('is-on', i < found.size));
  el.classList.remove('is-bump');
  void el.offsetWidth; // restart the blink
  el.classList.add('is-bump');
  post?.pulse(1);
  if (found.size < SECRETS.length) return;
  // give the last secret a moment to play out, then wait until the visitor is back on the floor
  const tryShow = () => {
    if (state !== 'playing' && state !== 'paused') return setTimeout(tryShow, 400);
    setState('popup');
    if (isLocked()) document.exitPointerLock();
    audio.score?.cue([64, 69, 76, 81, 84]);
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
    moneyEl.classList.toggle('is-rolling', t < 1);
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
    if (world.fitting.toggle(player.pos)) {
      audio.score?.door();
      if (!IS_TOUCH) showHover(item);
    } else toast('STEP OUT OF THE DOORWAY FIRST');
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
  audio.score?.air(audio.ctx.currentTime, 2400, 360, .32, .09);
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
  $('intro-sound').setAttribute('aria-pressed',String(!audio.muted));
  $('intro-sound-label').textContent=audio.muted?'SOUND OFF':'SOUND ON';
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
  if (state === 'intro') {
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') return intro.campaign.show(intro.campaign.index+(e.code === 'ArrowLeft'?-1:1));
    if (e.code === 'Enter' || e.code === 'Space') {
      if(e.target.closest('[data-browse], #intro-sound')) return;
      return enter();
    }
  }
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
      if (cartPanel.isOpen) return cartPanel.close();
      congrats.hide();
      resume();
    } else if (state === 'playing' && freeLook) setState('paused');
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
  const half = Math.min(hoverLabel.offsetWidth / 2 + 8, innerWidth / 2);
  hoverLabel.style.left = `${THREE.MathUtils.clamp(e.clientX, half, innerWidth-half)}px`;
  hoverLabel.style.top = `${Math.min(innerHeight - 80, e.clientY + 24)}px`;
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
  audio.score?.enter();
  world.setInterior(true);
  timer.reset();
  intro.start();
}
window.addEventListener('pointerdown', e => {
  if (!e.target.closest('[data-browse], #intro-sound')) enter();
});
for(const button of document.querySelectorAll('[data-browse]')) {
  button.addEventListener('click', () => {
    if(state !== 'intro') return;
    intro.campaign.show(intro.campaign.index + Number(button.dataset.browse));
  });
}
$('intro-sound').addEventListener('click',toggleSound);
// Wheel entry can be accepted before the browser grants audio activation.
for (const event of ['pointerdown', 'keydown', 'touchend']) {
  window.addEventListener(event, () => {
    if (audio.ctx?.state === 'suspended') audio.start();
  });
}
window.addEventListener('wheel', enter, { passive: true });
window.addEventListener('pointermove', (e) => {
  if (!intro) return;
  intro.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  intro.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
});

function applySize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(q.pixelRatio);
  renderer.setSize(w, h);
  post?.setSize(w, h, q.pixelRatio);
  wet?.setSize(w * q.pixelRatio, h * q.pixelRatio, q.floorRefl || 0.25);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  intro?.frame();
}
window.addEventListener('resize', applySize);

/** Drop one quality tier (called when the frame rate cannot be held). */
function lowerQuality() {
  const next = stepDown(q);
  if (!next) return false;
  q = next;
  for (const target of [post.composer.renderTarget1, post.composer.renderTarget2]) {
    target.dispose();
    target.samples = q.msaa;
  }
  for(const mirror of world.mirrors) {
    const { width, height } = mirror.geometry.parameters;
    const scale = q.mirror / Math.max(width,height);
    const rt = mirror.getRenderTarget();
    rt.samples = q.msaa;
    rt.setSize(Math.round(width * scale),Math.round(height * scale));
  }
  world.dust.geometry.setDrawRange(0, q.dust);
  world.dust.material.uniforms.uSize.value = 9*q.pixelRatio;
  world.rain.geometry.instanceCount = q.rain;
  world.root.traverse(o => {
    if(!o.isSpotLight || !o.castShadow) return;
    if (q.name === 'low' && Math.abs(o.position.x) === 3.4) {
      o.visible = false;
      o.shadow.dispose();
    } else if(o.shadow.mapSize.x !== q.shadow) {
      o.shadow.mapSize.set(q.shadow, q.shadow);
      o.shadow.dispose();
      o.shadow.map = null;
    }
  });
  renderer.shadowMap.needsUpdate = true;
  post.gtao.enabled = q.ao;
  wet.setEnabled(q.floorRefl > 0);
  applySize();
  console.info(`[RAWSOUL] quality → ${q.name}`);
  return true;
}

// ---------------------------------------------------------------------------
// Boot: build everything behind the loading screen
// ---------------------------------------------------------------------------
async function progress(value, label) {
  $('loader-fill').style.width = `${Math.round(value * 100)}%`;
  $('loader-pct').textContent = `${String(Math.round(value * 100)).padStart(3, '0')}%`;
  if (label) $('loader-status').textContent = label;
  // yield twice so the bar actually paints before the next heavy step
  await nextFrame();
  await nextFrame();
}

/** Capture the lit store into a reflection probe: the source of its ambient bounce and gloss. */
function captureStoreProbe(pmrem) {
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.1, 60, cubeRT);
  cubeCam.position.set(0, 2.3, 0.5);
  REFL.paused = true;
  world.street.visible = false;
  world.dust.visible = false;
  scene.environment = null;
  renderer.shadowMap.needsUpdate = true;
  let env = null;
  for (let bounce = 0; bounce < 2; bounce++) {
    cubeCam.update(renderer, scene);
    env?.dispose();
    env = pmrem.fromCubemap(cubeRT.texture).texture;
    scene.environment = env;
    scene.environmentIntensity = 1;
  }
  cubeRT.dispose();
  world.street.visible = true;
  world.dust.visible = true;
  REFL.paused = false;
  return env;
}

async function boot() {
  await progress(0.02, 'LINKING ASSETS');
  await loadAssets((f) => {
    $('loader-fill').style.width = `${Math.round((0.02 + f * 0.48) * 100)}%`;
    $('loader-pct').textContent = `${String(Math.round((0.02 + f * 0.48) * 100)).padStart(3, '0')}%`;
  });

  await progress(0.52, 'LOADING TYPE');
  const fontData = (await import('./assets/helvetiker_bold.typeface.json')).default;
  const font = new FontLoader().parse(fontData);

  await progress(0.58, 'POURING CONCRETE');
  wet = createWetGround(scene, camera, q);
  world = buildBoutique(scene, { font, q, wet });

  await progress(0.74, 'HANGING STOCK');
  player = new Player(camera, canvas, world.colliders);
  try {
    player.invertLook = localStorage.getItem(INVERT_KEY) === '1';
  } catch { /* Storage may be disabled in an embedded preview. */ }
  interaction = new Interaction(camera, world.items, world.blockers, showHover);
  // try-on: the clothes-only avatar is drawn by the mirrors' cameras, never by the player's
  avatar = new Avatar(scene, outfit);
  for (const mirror of world.mirrors) mirror.getReflectionCamera(camera).layers.enable(AVATAR_LAYER);
  if (IS_TOUCH) touch = new TouchControls(player, canvas, (x, y) => state === 'playing' && openProduct(interaction.pickAt(x, y)));

  await progress(0.82, 'METERING LIGHT');
  const pmrem = new THREE.PMREMGenerator(renderer);
  storeEnv = captureStoreProbe(pmrem);
  cityEnv = pmrem.fromEquirectangular(hdr.city).texture;
  const studio = pmrem.fromEquirectangular(hdr.studio).texture;
  pmrem.dispose();
  // out on the street the type reflects the skyline; the probe takes over at the threshold
  scene.environment = cityEnv;
  scene.environmentIntensity = 0.37;

  await progress(0.88, 'SETTING THE STAGE');
  intro = new Intro(scene, camera, {
    studio,
    doors: world.doors,
    spawn: world.spawn,
    onIndoors: () => {
      scene.environment = storeEnv;
      scene.environmentIntensity = 1;
      audio.setRain(true);
    },
    onArrive: () => {
      // Drop all street lights together. This restores the shader variants
      // already used by the store probe in one change instead of two.
      for (const child of world.street.children) if (child.isLight) child.visible = false;
      inStore = true;
      player.spawn(world.spawn, 0);
      hud.classList.remove('hidden');
      renderer.shadowMap.needsUpdate = true;
      setState(IS_TOUCH ? 'playing' : 'paused');
    },
  });
  post = createPost(renderer, scene, camera, q);
  post.scanTransparent(scene);
  applySize();

  await progress(0.94, 'COMPILING SHADERS');
  try {
    // never wait forever: in a background tab the compile poll does not tick
    await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 5000))]);
  } catch {
    /* older drivers: shaders simply compile on first render instead */
  }
  await progress(1, 'READY');
  world.setInterior(false);
  renderer.shadowMap.needsUpdate = false;
  $('loader').classList.add('is-done');
  $('intro-ui').classList.remove('hidden');
  state = 'intro';
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
const timer = new THREE.Timer();
timer.connect(document);
let time = 0;
let zone = '';
let streetGone = false;

function frame(dt) {
  time += dt;
  FX_TIME.value = time;
  if (state === 'loading' || !intro) return;
  wet.uniforms.uTime.value = time;

  if (intro.active) {
    const before = intro.t;
    intro.update(dt, time);
    if (intro.started) audio.score?.walkIn(before, intro.t);
  } else if (!streetGone) {
    // the doors are shut: nothing outside can be seen any more
    streetGone = true;
    world.street.visible = false;
  }
  if (inStore) {
    const {x: x0, z: z0} = player.pos;
    player.update(dt);
    if(state === 'playing') audio.score?.walk(Math.hypot(player.pos.x-x0,player.pos.z-z0),wasInYellow,player.pos.z>6);
    avatar.update(player);
    // the yellow room hums
    const yr = world.yellowRoom;
    const inYellow = player.pos.x < yr.maxX && player.pos.x > yr.minX;
    if (inYellow !== wasInYellow) {
      wasInYellow = inYellow;
      syncYellowAudio();
    }
    const z = world.zoneAt(player.pos);
    if (z !== zone) {
      zone = z;
      hud.classList.toggle('is-unmapped', inYellow);
      $('zone').textContent = z;
      $('zone').classList.toggle('is-alert', z === 'UNMAPPED');
    }
    interaction.update(dt, state === 'playing' && !IS_TOUCH, freeLook ? cursor.ndc : undefined);
  }
  const beatTime = partyOn && audio.party ? audio.ctx.currentTime - audio.party.origin : time;
  world.update(time, dt, beatTime);

  if (state === 'modal') {
    // the boutique frame stays frozen behind the modal; only the viewer renders
    modal.render(dt);
    return;
  }
  post.render(dt, time);
}

// frame-rate watchdog: averaged over a few seconds of actual walking
const perf = { t: 0, n: 0, drops: 0 };
function watch(rawDt) {
  if (q.forced || state !== 'playing' || perf.drops >= 2 || document.hidden) return;
  perf.t += rawDt;
  perf.n++;
  if (perf.t < 4) return;
  const fps = perf.n / perf.t;
  perf.t = perf.n = 0;
  if (fps < 38 && lowerQuality()) perf.drops++;
}

function tick() {
  requestAnimationFrame(tick);
  timer.update();
  const raw = timer.getDelta();
  watch(raw);
  // Shader stalls and tab switches must never jump past the melt or doorway.
  frame(Math.min(raw, state === 'transition' ? .10 : .05));
}

// HUD clock
setInterval(() => {
  const d = new Date();
  $('clock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}, 1000);

boot().catch((err) => {
  console.error(err);
  $('loader-status').textContent = 'FAILED TO LOAD — SEE CONSOLE';
});
tick();

if (import.meta.env.DEV) {
  // handy for poking at the scene from the console during development
  window.__rawsoul = { audio, scene, camera, renderer, cart, get world() { return world; }, get player() { return player; }, get intro() { return intro; }, get state() { return state; }, get interaction() { return interaction; }, get post() { return post; }, get q() { return q; }, outfit, wallet, stealMoney, foundSecret, setState, openProduct, enter, lowerQuality,
    // advance the simulation manually (useful when the tab is hidden and rAF is paused)
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) frame(dt); } };
}
