// ---------------------------------------------------------------------------
// Product modal: details, colour + size selection, add-to-cart, and the 3D
// rotate-to-inspect viewer.
// ---------------------------------------------------------------------------
import { thumbnail } from './thumbnail.js';
import { PRODUCTS, COLORS, formatPrice } from '../config.js';
import { Viewer } from './viewer.js';
import { SLOT } from '../outfit.js';

const $ = (id) => document.getElementById(id);
const cssHex = (hex) => '#' + hex.toString(16).padStart(6, '0');

export class ProductModal {
  /**
   * @param onAdd   ({ productId, colorKey, size }) => void
   * @param onClose () => void
   * @param outfit  Outfit store (try-on)
   * @param onTry   ({ productId, colorKey }) => void, after an item is put on
   */
  constructor({ onAdd, onClose, outfit, onTry }) {
    this.outfit = outfit;
    this.el = $('modal');
    this.viewer = null; // created lazily on first open
    this.isOpen = false;
    this.state = null;

    $('modal-close').addEventListener('click', () => this.close());
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close(); // click on the backdrop
    });
    $('p-add').addEventListener('click', () => {
      if (!this.state?.size) return;
      onAdd({ ...this.state });
      const btn = $('p-add');
      btn.textContent = 'ADDED ✓';
      btn.classList.add('is-added');
      clearTimeout(this.addedTimer);
      this.addedTimer = setTimeout(() => this.refreshAddButton(), 1300);
    });
    $('p-try').addEventListener('click', () => {
      const { productId, colorKey, size } = this.state;
      if (!size && !outfit.isWearing(productId, colorKey)) return;
      if (outfit.isWearing(productId, colorKey)) outfit.remove(SLOT[productId]);
      else {
        outfit.wear(productId, colorKey);
        onTry({ productId, colorKey });
      }
      this.refreshTryButton();
    });
    this.onClose = onClose;
  }

  open({ productId, colorKey, variant }) {
    const p = PRODUCTS[productId];
    this.state = {
      productId,
      colorKey,
      variant,
      // one-size products are preselected; otherwise the shopper must choose
      size: p.sizes.length === 1 ? p.sizes[0] : null,
    };
    $('p-tag').textContent = p.category.toUpperCase();
    $('p-name').textContent = p.name;
    $('p-price').textContent = formatPrice(p.price);
    $('p-desc').textContent = p.description;
    this.renderColors();
    this.renderSizes();
    this.refreshAddButton();
    this.refreshTryButton();

    this.el.classList.remove('hidden');
    this.isOpen = true;
    this.viewer ??= new Viewer($('viewer'));
    this.viewer.show(productId, colorKey, variant);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.add('hidden');
    this.onClose();
  }

  renderColors() {
    const p = PRODUCTS[this.state.productId];
    const wrap = $('p-colors');
    wrap.replaceChildren(
      ...p.colors.map((key) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (key === this.state.colorKey ? ' is-on' : '');
        b.style.setProperty('--swatch',cssHex(COLORS[key].hex));
        b.append(thumbnail(this.state.productId,key));
        b.setAttribute('aria-pressed',String(key===this.state.colorKey));
        b.title = COLORS[key].name;
        b.setAttribute('aria-label', COLORS[key].name);
        b.addEventListener('click', () => {
          this.state.colorKey = key;
          this.renderColors();
          this.refreshTryButton();
          this.viewer.show(this.state.productId, key, this.state.variant, true);
        });
        return b;
      }),
    );
    $('p-color-name').textContent = COLORS[this.state.colorKey].name.toUpperCase();
  }

  renderSizes() {
    const p = PRODUCTS[this.state.productId];
    $('p-sizes').replaceChildren(
      ...p.sizes.map((size) => {
        const b = document.createElement('button');
        b.className = 'size' + (size === this.state.size ? ' is-on' : '');
        b.textContent = size;
        b.setAttribute('aria-pressed',String(size===this.state.size));
        b.addEventListener('click', () => {
          this.state.size = size;
          this.renderSizes();
          this.refreshAddButton();
          this.refreshTryButton();
        });
        return b;
      }),
    );
  }

  refreshAddButton() {
    const btn = $('p-add');
    btn.classList.remove('is-added');
    btn.disabled = !this.state.size;
    btn.textContent = this.state.size ? 'ADD TO CART' : 'SELECT A SIZE';
  }

  refreshTryButton() {
    const on = this.outfit.isWearing(this.state.productId, this.state.colorKey);
    const btn = $('p-try');
    btn.textContent = on ? 'TAKE IT OFF' : 'TRY IT ON';
    btn.disabled = !on && !this.state.size; // a size must be picked before trying on
    btn.classList.toggle('is-on', on);
  }

  /** Called from the main loop while the modal is open. */
  render(dt) {
    this.viewer?.render(dt);
  }
}
