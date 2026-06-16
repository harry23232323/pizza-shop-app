import { CartItem } from './pizza-order.models';

const PREMIUM_TOPPINGS = new Set(['pepperoni', 'bbq-chicken']);
const CURRENCY_FMT = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/**
 * Pure utility that resolves all offer-related queries for a given cart + applied-offers snapshot.
 * Instantiate once per change (e.g. inside a computed signal) and reuse across multiple queries.
 */
export class OfferResolver {
  readonly offer2Pairs: CartItem[][];
  readonly offer1Items: CartItem[];
  readonly offer3Items: CartItem[];

  private readonly usedInOffer2: Set<number>;

  constructor(
    private readonly cart: CartItem[],
    private readonly applied: number[]
  ) {
    this.offer2Pairs  = this._buildOffer2Pairs();
    this.usedInOffer2 = this._buildUsedInOffer2();
    this.offer1Items  = this._buildOffer1Items();
    this.offer3Items  = cart.filter(i => i.size.id === 'large' && OfferResolver.effectiveCount(i) >= 4);
  }

  // ── Eligibility ──────────────────────────────────────────

  get isOffer1Eligible(): boolean {
    return this.cart.some(i => i.size.id === 'medium' && i.toppings.length >= 2);
  }

  get isOffer2Eligible(): boolean {
    return this.cart.filter(i => i.size.id === 'medium' && i.toppings.length >= 4).length >= 2;
  }

  get isOffer3Eligible(): boolean {
    return this.cart.some(i => i.size.id === 'large' && OfferResolver.effectiveCount(i) >= 4);
  }

  get offer1Count(): number { return this.offer1Items.length; }
  get offer2Count(): number { return this.offer2Pairs.length; }
  get offer3Count(): number { return this.offer3Items.length; }

  // ── Item Classification ───────────────────────────────────

  getOfferNumber(item: CartItem): number | null {
    if (this.applied.includes(1) && this._isOffer1Item(item)) return 1;
    if (this.applied.includes(2) && this._isOffer2Item(item)) return 2;
    if (this.applied.includes(3) && this._isOffer3Item(item)) return 3;
    return null;
  }

  // ── Topping Coverage ──────────────────────────────────────

  getIncludedToppingIds(item: CartItem): string[] {
    const offer = this.getOfferNumber(item);
    if (offer === 1) return item.toppings.slice(0, 2).map(t => t.id);
    if (offer === 2) return item.toppings.slice(0, 4).map(t => t.id);
    if (offer === 3) return this.getOffer3ToppingGroups(item).includedIds;
    return [];
  }

  getExcludedToppingIds(item: CartItem): string[] {
    const included = new Set(this.getIncludedToppingIds(item));
    return item.toppings.map(t => t.id).filter(id => !included.has(id));
  }

  /** Returns offer-3 topping groups regardless of whether offer 3 is currently applied. */
  getOffer3ToppingGroups(item: CartItem): { includedIds: string[]; excludedIds: string[] } {
    let remaining = 4;
    const sorted = [...item.toppings]
      .map(t => ({ id: t.id, price: t.price, eff: PREMIUM_TOPPINGS.has(t.id) ? 2 : 1 }))
      .sort((a, b) => b.price / b.eff - a.price / a.eff);

    const included = new Set<string>();
    for (const t of sorted) {
      if (t.eff <= remaining) { included.add(t.id); remaining -= t.eff; }
      if (remaining <= 0) break;
    }
    return {
      includedIds: item.toppings.map(t => t.id).filter(id => included.has(id)),
      excludedIds: item.toppings.map(t => t.id).filter(id => !included.has(id)),
    };
  }

  // ── Pricing ───────────────────────────────────────────────

  calculateDiscount(): number {
    let total = 0;

    if (this.applied.includes(2)) {
      for (const [item1, item2] of this.offer2Pairs) {
        total += Math.max(0, item1.itemPrice - this._offer2Price(item1));
        total += Math.max(0, item2.itemPrice - this._offer2Price(item2));
      }
    }
    if (this.applied.includes(1)) {
      for (const item of this.offer1Items) {
        total += Math.max(0, item.itemPrice - this._offer1Price(item));
      }
    }
    if (this.applied.includes(3)) {
      for (const item of this.offer3Items) {
        total += this._offer3Discount(item);
      }
    }

    return total;
  }

  getAfterOfferPrice(item: CartItem): number | null {
    const offer = this.getOfferNumber(item);
    if (offer === 1) return this._offer1Price(item);
    if (offer === 2) return this._offer2Price(item);
    if (offer === 3) return Math.max(0, item.itemPrice - this._offer3Discount(item));
    return null;
  }

  // ── Per-offer Savings ─────────────────────────────────────

  getOffer1Savings(): number {
    if (!this.applied.includes(1)) return 0;
    return this.offer1Items.reduce((s, i) => s + Math.max(0, i.itemPrice - this._offer1Price(i)), 0);
  }

  getOffer2Savings(): number {
    if (!this.applied.includes(2)) return 0;
    return this.offer2Pairs.reduce((s, [i1, i2]) =>
      s + Math.max(0, i1.itemPrice - this._offer2Price(i1))
        + Math.max(0, i2.itemPrice - this._offer2Price(i2)), 0);
  }

  getOffer3Savings(): number {
    if (!this.applied.includes(3)) return 0;
    return this.offer3Items.reduce((s, i) => s + this._offer3Discount(i), 0);
  }

  // ── Explanation String ────────────────────────────────────

  getExplanation(): string {
    const parts: string[] = [];

    if (this.applied.includes(2)) {
      for (const [item1, item2] of this.offer2Pairs) {
        const n1     = this.cart.indexOf(item1) + 1;
        const n2     = this.cart.indexOf(item2) + 1;
        const after1 = this._offer2Price(item1);
        const after2 = this._offer2Price(item2);
        const saved  = Math.max(0, item1.itemPrice - after1) + Math.max(0, item2.itemPrice - after2);
        parts.push(
          `Pizzas #${n1} & #${n2} (Medium + ${item1.toppings.length} & ${item2.toppings.length} toppings): ` +
          `was ${CURRENCY_FMT.format(item1.itemPrice + item2.itemPrice)} → ${CURRENCY_FMT.format(after1 + after2)} (Save ${CURRENCY_FMT.format(saved)})`
        );
      }
    }

    if (this.applied.includes(1)) {
      for (const item of this.offer1Items) {
        const n     = this.cart.indexOf(item) + 1;
        const after = this._offer1Price(item);
        const saved = Math.max(0, item.itemPrice - after);
        parts.push(
          `Pizza #${n} (Medium + ${item.toppings.length} toppings): ` +
          `was ${CURRENCY_FMT.format(item.itemPrice)} → ${CURRENCY_FMT.format(after)} (Save ${CURRENCY_FMT.format(saved)})`
        );
      }
    }

    if (this.applied.includes(3)) {
      for (const item of this.offer3Items) {
        const n     = this.cart.indexOf(item) + 1;
        const after = Math.max(0, item.itemPrice - this._offer3Discount(item));
        parts.push(
          `Pizza #${n} (Large, ${OfferResolver.effectiveCount(item)} eff. toppings): ` +
          `50% off base + up to 4 toppings — was ${CURRENCY_FMT.format(item.itemPrice)}, now ${CURRENCY_FMT.format(after)}`
        );
      }
    }

    return parts.join(' | ');
  }

  // ── Static Helper ─────────────────────────────────────────

  /** Counts effective toppings: pepperoni and bbq-chicken each count as 2. */
  static effectiveCount(item: CartItem): number {
    return item.toppings.reduce((s, t) => s + (PREMIUM_TOPPINGS.has(t.id) ? 2 : 1), 0);
  }

  // ── Private Builders ──────────────────────────────────────

  private _buildOffer2Pairs(): CartItem[][] {
    const eligible = this.cart.filter(i => i.size.id === 'medium' && i.toppings.length >= 4);
    const pairs: CartItem[][] = [];
    for (let i = 0; i + 1 < eligible.length; i += 2) pairs.push([eligible[i], eligible[i + 1]]);
    return pairs;
  }

  private _buildUsedInOffer2(): Set<number> {
    if (!this.applied.includes(2)) return new Set();
    const used = new Set<number>();
    for (const pair of this.offer2Pairs) for (const item of pair) used.add(item.id);
    return used;
  }

  private _buildOffer1Items(): CartItem[] {
    return this.cart.filter(i =>
      i.size.id === 'medium' && i.toppings.length >= 2 && !this.usedInOffer2.has(i.id)
    );
  }

  // ── Private Classifiers ───────────────────────────────────

  private _isOffer1Item(item: CartItem): boolean {
    return item.size.id === 'medium' && item.toppings.length >= 2 && !this.usedInOffer2.has(item.id);
  }

  private _isOffer2Item(item: CartItem): boolean {
    return this.offer2Pairs.some(pair => pair.some(i => i.id === item.id));
  }

  private _isOffer3Item(item: CartItem): boolean {
    return item.size.id === 'large' && OfferResolver.effectiveCount(item) >= 4;
  }

  // ── Private Pricing ───────────────────────────────────────

  private _offer1Price(item: CartItem): number {
    return 5 + item.toppings.slice(2).reduce((s, t) => s + t.price, 0);
  }

  private _offer2Price(item: CartItem): number {
    return 4.5 + item.toppings.slice(4).reduce((s, t) => s + t.price, 0);
  }

  private _offer3Discount(item: CartItem): number {
    let remaining = 4;
    const sorted = [...item.toppings]
      .map(t => ({ price: t.price, eff: PREMIUM_TOPPINGS.has(t.id) ? 2 : 1 }))
      .sort((a, b) => b.price / b.eff - a.price / a.eff);

    let selected = 0;
    for (const t of sorted) {
      if (t.eff <= remaining) { selected += t.price; remaining -= t.eff; }
      if (remaining <= 0) break;
    }
    return 0.5 * (item.size.price + selected);
  }
}
