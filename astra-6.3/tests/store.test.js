import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Cart } from '../src/store/cart.js';
import { Wallet } from '../src/store/wallet.js';
import { Outfit } from '../src/outfit.js';
import { PRODUCTS } from '../src/config.js';
import { Score } from '../src/score.js';
import { stepDown } from '../src/core/quality.js';

test('cart merges matching variants and restores valid lines only', () => {
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
  });
  const cart = new Cart();
  cart.add('hoodie', 'pink', 'M');
  cart.add('hoodie', 'pink', 'M');
  cart.add('hoodie', 'pink', 'S');
  cart.add('hoodie', 'black', 'M');
  assert.equal(cart.lines.length, 3);
  assert.equal(cart.count, 4);
  assert.equal(cart.total, 3560);
  cart.setQty(cart.lines[0].key, 0);
  assert.equal(new Cart().total, 1780);
  const key = 'rawsoul-cart-v1';
  const lines = JSON.parse(values.get(key));
  values.set(key, JSON.stringify([...lines, null, {...lines[0], qty: -1}, {...lines[0], colorKey:'red'}]));
  assert.deepEqual(new Cart().lines, cart.lines);
  cart.clear();
  assert.equal(new Cart().count, 0);
});

test('purchases need funds and the balance resets between visits', () => {
  const wallet = new Wallet();
  const price = PRODUCTS.hoodie.price;
  assert.equal(wallet.balance, 0);
  assert.equal(wallet.spend(price), false);
  wallet.add(1_000_000);
  assert.equal(wallet.spend(price), true);
  assert.equal(wallet.balance, 999_110);
  assert.equal(new Wallet().balance, 0);
});

test('try-on replaces the same slot and respects dress and trouser exclusions', () => {
  const outfit = new Outfit();
  outfit.wear('tee', 'white');
  outfit.wear('coat', 'concrete');
  outfit.wear('trousers', 'black');
  outfit.wear('dress', 'white');
  assert.deepEqual(outfit.items.map(item => item.productId), ['coat','dress']);
  outfit.wear('trousers', 'bone');
  outfit.wear('puffer', 'pink');
  assert.deepEqual(outfit.items.map(item => item.productId), ['puffer','trousers']);
  assert.equal(new Outfit().items.length, 0);
  outfit.clear();
  assert.equal(outfit.items.length, 0);
});

test('the quality ladder bottoms out at low', () => {
  globalThis.window = { devicePixelRatio: 2 };
  const medium = stepDown({name:'high'});
  const low = stepDown(medium);
  assert.equal(medium.pixelRatio, 1.25);
  assert.equal(low.msaa, 0);
  assert.equal(low.floorRefl, 0);
  assert.equal(stepDown(low), null);
});

test('entrance cues fire once across uneven frames', () => {
  const calls = [];
  const score = Object.assign(Object.create(Score.prototype), {
    ctx: { currentTime: 0 },
    door() { calls.push('hinge'); },
    sole(t, soft, wet) { calls.push(wet ? 'wet' : 'dry'); },
  });
  let before = 0;
  for (const after of [.1, .75, .83, 2.3, 2.35, 3.18, 3.19, 3.6, 4.65, 5.39, 7.59, 7.8]) {
    score.walkIn(before, after);
    before = after;
  }
  assert.deepEqual(calls, ['hinge', 'wet', 'wet', 'wet', 'wet', 'wet', 'dry', 'dry', 'hinge']);
});

test('all available colours have local studio previews for the picker and cart', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const [id, product] of Object.entries(PRODUCTS)) {
    for (const key of product.colors) {
      const file = new URL(`../src/ui/thumbs/${id}-${key}.webp`, import.meta.url);
      const data = await readFile(file);
      assert.equal(data.toString('ascii', 8, 12), 'WEBP', file.pathname);
    }
  }
});
