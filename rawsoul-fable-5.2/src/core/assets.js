// ---------------------------------------------------------------------------
// Scanned PBR textures + HDRIs (all CC0, from polyhaven.com), loaded once
// behind the boot screen. Everything else in the world is built in code.
//
//   maps('concrete', 1 / 3)  → { map, normalMap, aoMap, roughnessMap } with the
//                              given repeat; clones share one GPU upload.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const BASE = import.meta.env.BASE_URL;

// key → [file stem, maps on disk]
const SETS = {
  concrete: ['concrete_wall_008', ['diff', 'nor', 'arm']],
  floor: ['garage_floor', ['diff', 'nor', 'arm']],
  asphalt: ['asphalt_02', ['diff', 'nor', 'arm']],
  deck: ['box_profile_metal_sheet', ['diff', 'nor', 'arm']],
  plate: ['metal_plate', ['diff', 'nor', 'arm']],
  jersey: ['cotton_jersey', ['nor', 'rough']],
  fleece: ['knitted_fleece', ['nor', 'rough']],
  boucle: ['wool_boucle', ['nor', 'rough']],
  wool: ['caban', ['nor', 'rough']],
  crepe: ['crepe_satin', ['nor', 'rough']],
  denim: ['denim_fabric', ['nor', 'rough']],
  leather: ['leather_white', ['nor', 'rough']],
  carpet: ['dirty_carpet', ['diff', 'nor', 'rough']],
  wallpaper: ['decrepit_wallpaper', ['diff', 'nor', 'rough']],
};
const HDRIS = { city: 'shanghai_bund_1k.hdr', studio: 'studio_small_08_1k.hdr' };

const store = {};
/** Equirectangular HDR textures: hdr.city (street reflections), hdr.studio (product viewer). */
export const hdr = {};

export async function loadAssets(onProgress = () => {}) {
  const loader = new THREE.TextureLoader();
  const jobs = [];
  for (const [key, [stem, kinds]] of Object.entries(SETS)) {
    store[key] = {};
    for (const kind of kinds) {
      jobs.push(
        loader.loadAsync(`${BASE}tex/${stem}_${kind}.jpg`).then((t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 8;
          if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
          store[key][kind] = t;
        }),
      );
    }
  }
  const hdrLoader = new HDRLoader();
  for (const [key, file] of Object.entries(HDRIS)) {
    jobs.push(
      hdrLoader.loadAsync(`${BASE}hdri/${file}`).then((t) => {
        t.mapping = THREE.EquirectangularReflectionMapping;
        hdr[key] = t;
      }),
    );
  }
  let done = 0;
  for (const j of jobs) j.then(() => onProgress(++done / jobs.length));
  await Promise.all(jobs);
}

/**
 * Material maps for one scanned surface.
 * @param repX,repY  texture repeats per UV unit (world builders keep UVs in metres)
 * @param metal      also wire the metalness channel of the ARM map
 */
export function maps(key, repX = 1, repY = repX, { metal = false, diff = true } = {}) {
  const s = store[key];
  if (!s) return {};
  const mk = (t) => {
    const c = t.clone();
    c.repeat.set(repX, repY);
    return c;
  };
  const out = {};
  if (s.diff && diff) out.map = mk(s.diff);
  if (s.nor) out.normalMap = mk(s.nor);
  if (s.arm) {
    const arm = mk(s.arm);
    out.aoMap = arm;
    out.roughnessMap = arm;
    if (metal) out.metalnessMap = arm;
  }
  if (s.rough) out.roughnessMap = mk(s.rough);
  return out;
}
