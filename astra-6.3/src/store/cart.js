// ---------------------------------------------------------------------------
// Cart state. Plain objects persisted to localStorage; emits 'change' so any
// UI can re-render. No backend.
// ---------------------------------------------------------------------------
import { PRODUCTS } from '../config.js';

const KEY = 'rawsoul-cart-v1';

export class Cart extends EventTarget {
  constructor() {
    super();
    this.lines = this.load();
  }

  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      // drop anything that no longer matches the catalogue
      return raw.filter(line => {
        if (!line || !Object.hasOwn(PRODUCTS, line.productId)) return false;
        const { productId, colorKey, qty, size, key } = line;
        const item = PRODUCTS[productId];
        return item.colors.includes(colorKey) && item.sizes.includes(size)
          && Number.isSafeInteger(qty) && qty > 0 && key === `${productId}|${colorKey}|${size}`;
      });
    } catch {
      return [];
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.lines));
    } catch {
      /* storage unavailable (private mode) — cart still works for the session */
    }
    this.dispatchEvent(new Event('change'));
  }

  add(productId, colorKey, size, qty = 1) {
    const key = `${productId}|${colorKey}|${size}`;
    const line = this.lines.find((l) => l.key === key);
    if (line) line.qty += qty;
    else this.lines.push({ key, productId, colorKey, size, qty });
    this.save();
  }

  setQty(key, qty) {
    if (qty <= 0) return this.remove(key);
    const line = this.lines.find((l) => l.key === key);
    if (line) line.qty = qty;
    this.save();
  }

  remove(key) {
    this.lines = this.lines.filter((l) => l.key !== key);
    this.save();
  }

  clear() {
    this.lines = [];
    this.save();
  }

  get count() {
    return this.lines.reduce((n, l) => n + l.qty, 0);
  }

  get total() {
    return this.lines.reduce((n, l) => n + l.qty * PRODUCTS[l.productId].price, 0);
  }
}
