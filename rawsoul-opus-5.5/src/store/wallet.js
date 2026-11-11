// ---------------------------------------------------------------------------
// The visitor's money. Starts at zero every visit; the only income is the cash
// pallet behind the counter. Emits 'change' so the HUD and cart can react.
// ---------------------------------------------------------------------------
export class Wallet extends EventTarget {
  constructor() {
    super();
    this.balance = 0;
  }

  add(amount) {
    this.balance += amount;
    this.dispatchEvent(new Event('change'));
  }

  canAfford(amount) {
    return this.balance >= amount;
  }

  spend(amount) {
    if (!this.canAfford(amount)) return false;
    this.balance -= amount;
    this.dispatchEvent(new Event('change'));
    return true;
  }
}
