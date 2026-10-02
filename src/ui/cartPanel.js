// ---------------------------------------------------------------------------
// Cart UI: the always-visible counter button and the slide-in summary panel.
// Renders from the Cart store and re-renders on its 'change' event.
// ---------------------------------------------------------------------------
import { PRODUCTS, COLORS, formatPrice } from '../config.js';

const $ = (id) => document.getElementById(id);
const cssHex = (hex) => '#' + hex.toString(16).padStart(6, '0');

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export class CartPanel {
  /**
   * @param cart    Cart store
   * @param onOpen  () => void
   * @param onClose () => void
   * @param outfit  Outfit store — shown as "your look" with take-off buttons
   */
  constructor(cart, { onOpen, onClose, outfit }) {
    this.cart = cart;
    this.outfit = outfit;
    this.el = $('cart');
    this.isOpen = false;
    this.receipt = null; // set after a (placeholder) checkout
    this.onOpen = onOpen;
    this.onClose = onClose;

    $('cart-btn').addEventListener('click', () => this.toggle());
    $('cart-close').addEventListener('click', () => this.close());
    $('checkout-btn').addEventListener('click', () => this.checkout());
    cart.addEventListener('change', () => this.render());
    outfit.addEventListener('change', () => this.renderLook());
    $('look-clear').addEventListener('click', () => outfit.clear());
    this.renderLook();
    this.render();
  }

  toggle() {
    this.isOpen ? this.close() : this.open();
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.receipt = null;
    this.render();
    this.el.classList.add('is-open');
    this.el.setAttribute('aria-hidden', 'false');
    this.onOpen();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.remove('is-open');
    this.el.setAttribute('aria-hidden', 'true');
    this.onClose();
  }

  /** Placeholder checkout: logs the order and shows a confirmation. */
  checkout() {
    if (!this.cart.lines.length) return;
    const order = {
      id: 'RS-' + Date.now().toString(36).toUpperCase(),
      placedAt: new Date().toISOString(),
      total: this.cart.total,
      lines: this.cart.lines.map((l) => ({
        product: PRODUCTS[l.productId].name,
        colour: COLORS[l.colorKey].name,
        size: l.size,
        qty: l.qty,
        unitPrice: PRODUCTS[l.productId].price,
      })),
    };
    console.log('[RAWSOUL] order placed (demo — no payment taken)', order);
    this.receipt = order;
    this.cart.clear(); // triggers render()
  }

  /** What the visitor is currently wearing. */
  renderLook() {
    const items = this.outfit.items;
    $('look').classList.toggle('hidden', items.length === 0);
    $('look-lines').replaceChildren(
      ...items.map(({ slot, productId, colorKey }) => {
        const row = el('div', 'look__row');
        const dot = el('i');
        dot.style.background = cssHex(COLORS[colorKey].hex);
        const name = el('div', '', PRODUCTS[productId].name.toUpperCase());
        name.append(el('small', '', COLORS[colorKey].name.toUpperCase()));
        const off = el('button', 'line__remove', 'TAKE OFF');
        off.addEventListener('click', () => this.outfit.remove(slot));
        row.append(dot, name, off);
        return row;
      }),
    );
  }

  render() {
    const { cart } = this;
    $('cart-count').textContent = cart.count;
    $('cart-total').textContent = formatPrice(cart.total);
    $('checkout-btn').disabled = cart.lines.length === 0;

    const wrap = $('cart-lines');
    if (!cart.lines.length) {
      const empty = el('div', 'cart__empty');
      if (this.receipt) {
        empty.append(
          el('b', '', 'ORDER RECEIVED'),
          `REF ${this.receipt.id}`,
          el('br'),
          `TOTAL ${formatPrice(this.receipt.total)}`,
          el('br'),
          'DEMO CHECKOUT — NO PAYMENT WAS TAKEN.',
        );
      } else {
        empty.append(el('b', '', 'NOTHING HERE'), 'WALK THE FLOOR. CLICK AN ITEM.');
      }
      wrap.replaceChildren(empty);
      return;
    }

    wrap.replaceChildren(
      ...cart.lines.map((l) => {
        const p = PRODUCTS[l.productId];
        const row = el('div', 'line');

        const swatch = el('div', 'line__swatch');
        swatch.style.background = cssHex(COLORS[l.colorKey].hex);

        const mid = el('div');
        mid.append(el('div', 'line__name', p.name.toUpperCase()));
        mid.append(el('div', 'line__meta', `${COLORS[l.colorKey].name.toUpperCase()} / ${l.size}`));
        const qty = el('div', 'line__qty');
        const minus = el('button', '', '−');
        minus.setAttribute('aria-label', 'Decrease quantity');
        minus.addEventListener('click', () => cart.setQty(l.key, l.qty - 1));
        const plus = el('button', '', '+');
        plus.setAttribute('aria-label', 'Increase quantity');
        plus.addEventListener('click', () => cart.setQty(l.key, l.qty + 1));
        qty.append(minus, el('span', '', String(l.qty)), plus);
        mid.append(qty);

        const right = el('div', 'line__right');
        right.append(el('div', 'line__price', formatPrice(p.price * l.qty)));
        const remove = el('button', 'line__remove', 'REMOVE');
        remove.addEventListener('click', () => cart.remove(l.key));
        right.append(remove);

        row.append(swatch, mid, right);
        return row;
      }),
    );
  }
}
