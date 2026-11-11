// ---------------------------------------------------------------------------
// Try-on state: what the visitor is currently wearing, one item per body slot.
// Session-only (a reload starts with nothing on); emits 'change' for the avatar and the UI.
// ---------------------------------------------------------------------------
/** Which body slot each product occupies. */
export const SLOT = {
  cap: 'head',
  tee: 'top',
  hoodie: 'top',
  knit: 'top',
  dress: 'top',
  coat: 'outer',
  puffer: 'outer',
  trousers: 'bottom',
  sneaker: 'feet',
  bag: 'hand',
};
export const SLOT_ORDER = ['head', 'outer', 'top', 'bottom', 'feet', 'hand'];

export class Outfit extends EventTarget {
  constructor() {
    super();
    this.slots = {}; // every visit starts with nothing on
  }

  save() {
    this.dispatchEvent(new Event('change'));
  }

  isWearing(productId, colorKey) {
    const it = this.slots[SLOT[productId]];
    return !!it && it.productId === productId && it.colorKey === colorKey;
  }

  wear(productId, colorKey) {
    const slot = SLOT[productId];
    this.slots[slot] = { productId, colorKey };
    // a dress is a full-length piece: it replaces trousers, and vice versa
    if (productId === 'dress') delete this.slots.bottom;
    if (slot === 'bottom' && this.slots.top?.productId === 'dress') delete this.slots.top;
    this.save();
  }

  remove(slot) {
    delete this.slots[slot];
    this.save();
  }

  clear() {
    this.slots = {};
    this.save();
  }

  /** Worn items in head-to-toe order: [{ slot, productId, colorKey }] */
  get items() {
    return SLOT_ORDER.filter((s) => this.slots[s]).map((slot) => ({ slot, ...this.slots[slot] }));
  }
}
