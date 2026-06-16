import { Injectable, signal, computed, effect } from '@angular/core';
import { CartItem, PizzaSize, Topping } from './pizza-order.models';
import { PIZZA_SIZES, PIZZA_TOPPINGS } from './pizza-data';
import { OfferResolver } from './offer-resolver';

@Injectable({ providedIn: 'root' })
export class PizzaOrderService {

  // ── Static Data ───────────────────────────────────────────
  readonly sizes: PizzaSize[]   = PIZZA_SIZES;
  readonly toppings: Topping[]  = PIZZA_TOPPINGS;
  readonly vegToppings    = PIZZA_TOPPINGS.filter(t => t.category === 'veg');
  readonly nonVegToppings = PIZZA_TOPPINGS.filter(t => t.category !== 'veg');

  // ── State Signals ─────────────────────────────────────────
  currentStep        = signal(0);
  selectedSize       = signal<PizzaSize | null>(null);
  selectedToppingIds = signal<string[]>([]);
  editingItemId      = signal<number | null>(null);
  cart               = signal<CartItem[]>([]);
  appliedOffers      = signal<number[]>([]);
  manualMode         = signal(false);
  private _nextId       = signal(1);
  private _cartSnapshot = signal<CartItem[]>([]);

  lastOrder            = signal<CartItem[]>([]);
  lastDiscount         = signal(0);
  lastTotal            = signal(0);
  lastAppliedOffers    = signal<number[]>([]);
  lastOfferItemMap     = signal<Map<number, number | null>>(new Map());
  lastIncludedToppings = signal<Map<number, string[]>>(new Map());
  lastAfterOfferPrice  = signal<Map<number, number | null>>(new Map());
  lastOfferExplanation = signal('');

  constructor() {
    this._loadCart();

    effect(() => {
      try {
        localStorage.setItem('pizzacraft_cart',       JSON.stringify(this.cart()));
        localStorage.setItem('pizzacraft_offers',     JSON.stringify(this.appliedOffers()));
        localStorage.setItem('pizzacraft_nextId',     String(this._nextId()));
        localStorage.setItem('pizzacraft_step',       String(this.currentStep()));
        localStorage.setItem('pizzacraft_sizeId',     this.selectedSize()?.id ?? '');
        localStorage.setItem('pizzacraft_toppingIds', JSON.stringify(this.selectedToppingIds()));
        localStorage.setItem('pizzacraft_editingId',  this.editingItemId() !== null ? String(this.editingItemId()) : '');
      } catch { /* storage unavailable */ }
    });

    // Auto-apply best offers when cart items are added/removed/edited
    effect(() => {
      const currentCart  = this.cart();
      const previousCart = this._cartSnapshot();
      const cartChanged  = currentCart.length !== previousCart.length ||
        currentCart.some((item, idx) => !previousCart[idx] || item.id !== previousCart[idx].id);

      if (!cartChanged) return;
      this._cartSnapshot.set([...currentCart]);

      if (currentCart.length === 0) {
        this.appliedOffers.set([]);
        this.manualMode.set(false);
        return;
      }

      if (!this.manualMode()) {
        this.appliedOffers.set(this._getOptimalOffers());
        return;
      }

      // Manual mode: prune offers that lost eligibility
      const r = new OfferResolver(currentCart, []);
      this.appliedOffers.update(offers => offers.filter(o =>
        (o === 1 && r.isOffer1Eligible) || (o === 2 && r.isOffer2Eligible) || (o === 3 && r.isOffer3Eligible)
      ));
    });
  }

  private _loadCart(): void {
    try {
      const cart       = localStorage.getItem('pizzacraft_cart');
      const offers     = localStorage.getItem('pizzacraft_offers');
      const nextId     = localStorage.getItem('pizzacraft_nextId');
      const step       = localStorage.getItem('pizzacraft_step');
      const sizeId     = localStorage.getItem('pizzacraft_sizeId');
      const toppingIds = localStorage.getItem('pizzacraft_toppingIds');
      const editingId  = localStorage.getItem('pizzacraft_editingId');

      if (cart)       this.cart.set(JSON.parse(cart));
      if (offers)     this.appliedOffers.set(JSON.parse(offers));
      if (nextId)     this._nextId.set(Number(nextId));

      if (sizeId) {
        const size = this.sizes.find(sz => sz.id === sizeId);
        if (size) this.selectedSize.set(size);
      }
      if (toppingIds) this.selectedToppingIds.set(JSON.parse(toppingIds));
      if (editingId)  this.editingItemId.set(Number(editingId));

      if (step) {
        let s = Number(step);
        if (s === 4) s = 0;                                              // don't restore confirmation page
        if (s === 2 && !this.selectedSize()) s = 1;                     // builder needs a size
        if (s === 3 && this.cart().length === 0) s = 1;                 // empty cart → size selector
        this.currentStep.set(s);
      }
    } catch { /* storage unavailable or corrupted */ }
  }

  // ── Core Computed Signals ─────────────────────────────────

  /** Single resolver instance per cart/offers change — all offer queries share it. */
  private resolver = computed(() => new OfferResolver(this.cart(), this.appliedOffers()));

  selectedToppings = computed(() =>
    this.selectedToppingIds()
      .map(id => this.toppings.find(t => t.id === id))
      .filter((t): t is Topping => !!t)
  );

  currentToppingPrice = computed(() =>
    this.selectedToppings().reduce((s, t) => s + t.price, 0)
  );

  currentPizzaTotal = computed(() => {
    const sz = this.selectedSize();
    return sz ? sz.price + this.currentToppingPrice() : 0;
  });

  currentEffectiveToppingCount = computed(() =>
    this.selectedToppings().reduce((s, t) => s + (['pepperoni', 'bbq-chicken'].includes(t.id) ? 2 : 1), 0)
  );

  // ── Offer Eligibility ─────────────────────────────────────

  offer1Eligible = computed(() => this.resolver().isOffer1Eligible);
  offer1Count    = computed(() => this.resolver().offer1Count);
  offer2Eligible = computed(() => this.resolver().isOffer2Eligible);
  offer2Count    = computed(() => this.resolver().offer2Count);
  offer3Eligible = computed(() => this.resolver().isOffer3Eligible);
  offer3Count    = computed(() => this.resolver().offer3Count);

  // ── Pricing ───────────────────────────────────────────────

  subtotal   = computed(() => this.cart().reduce((s, i) => s + i.itemPrice, 0));
  discount   = computed(() => this.resolver().calculateDiscount());
  finalTotal = computed(() => Math.max(0, this.subtotal() - this.discount()));

  lastSubtotal = computed(() => this.lastOrder().reduce((s, i) => s + i.itemPrice, 0));

  // ── Public Offer API ──────────────────────────────────────

  getEffectiveCount(item: CartItem): number {
    return OfferResolver.effectiveCount(item);
  }

  isOfferApplied(offer: number): boolean {
    return this.appliedOffers().includes(offer);
  }

  getOfferNumberForItem(item: CartItem): number | null {
    return this.resolver().getOfferNumber(item);
  }

  isOfferItem(item: CartItem): boolean {
    return this.resolver().getOfferNumber(item) !== null;
  }

  getIncludedToppingIdsForItem(item: CartItem): string[] {
    return this.resolver().getIncludedToppingIds(item);
  }

  getExcludedToppingIdsForItem(item: CartItem): string[] {
    return this.resolver().getExcludedToppingIds(item);
  }

  /** Returns offer-3 topping groups regardless of whether offer 3 is currently applied. */
  getOffer3IncludedToppingIds(item: CartItem): string[] {
    if (!item || item.size.id !== 'large') return [];
    return this.resolver().getOffer3ToppingGroups(item).includedIds;
  }

  getOffer3ExcludedToppingIds(item: CartItem): string[] {
    if (!item || item.size.id !== 'large') return [];
    return this.resolver().getOffer3ToppingGroups(item).excludedIds;
  }

  isToppingExtraCharge(item: CartItem, toppingId: string): boolean {
    const r = this.resolver();
    return r.getOfferNumber(item) !== null && !r.getIncludedToppingIds(item).includes(toppingId);
  }

  getExtraChargeToppingCount(item: CartItem): number {
    return this.isOfferItem(item) ? this.resolver().getExcludedToppingIds(item).length : 0;
  }

  getAfterOfferPrice(item: CartItem): number | null {
    return this.resolver().getAfterOfferPrice(item);
  }

  getOfferExplanation(): string {
    return this.resolver().getExplanation();
  }

  getOffer1Savings(): number { return this.resolver().getOffer1Savings(); }
  getOffer2Savings(): number { return this.resolver().getOffer2Savings(); }
  getOffer3Savings(): number { return this.resolver().getOffer3Savings(); }

  getToppingNames(toppings: Topping[]): string {
    return toppings.map(t => t.name).join(', ');
  }

  isToppingSelected(id: string): boolean {
    return this.selectedToppingIds().includes(id);
  }

  // ── Navigation ────────────────────────────────────────────

  goHome(): void     { this.currentStep.set(0); }
  startOrder(): void { this.currentStep.set(1); }
  goToCart(): void   { this.currentStep.set(3); }

  backToSizes(): void {
    this.selectedSize.set(null);
    this.selectedToppingIds.set([]);
    this.currentStep.set(1);
  }

  addAnotherPizza(): void {
    this.selectedSize.set(null);
    this.selectedToppingIds.set([]);
    this.editingItemId.set(null);
    this.currentStep.set(1);
  }

  startEditItem(id: number): void {
    const item = this.cart().find(i => i.id === id);
    if (!item) return;
    this.selectedSize.set(item.size);
    this.selectedToppingIds.set(item.toppings.map(t => t.id));
    this.editingItemId.set(id);
    this.currentStep.set(2);
  }

  cancelEdit(): void {
    this.editingItemId.set(null);
    this.selectedSize.set(null);
    this.selectedToppingIds.set([]);
    this.currentStep.set(3);
  }

  // ── Pizza Building ────────────────────────────────────────

  selectSize(size: PizzaSize): void {
    this.selectedSize.set(size);
    this.selectedToppingIds.set([]);
    this.currentStep.set(2);
  }

  toggleTopping(id: string): void {
    this.selectedToppingIds.update(ids =>
      ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    );
  }

  addToCart(): void {
    const size = this.selectedSize();
    if (!size) return;
    const toppings  = this.selectedToppings();
    const itemPrice = size.price + toppings.reduce((s, t) => s + t.price, 0);
    const editId    = this.editingItemId();

    if (editId !== null) {
      this.cart.update(c => c.map(i => i.id === editId ? { ...i, size, toppings, itemPrice } : i));
      this.editingItemId.set(null);
    } else {
      this.cart.update(c => [...c, { id: this._nextId(), size, toppings, itemPrice }]);
      this._nextId.update(n => n + 1);
    }
    this.currentStep.set(3);
  }

  // ── Cart Management ───────────────────────────────────────

  removeFromCart(id: number): void {
    this.cart.update(c => c.filter(i => i.id !== id));
  }

  applyOffer(offer: number): void {
    this.manualMode.set(true);
    const current   = this.appliedOffers();
    const isApplied = current.includes(offer);

    if (!isApplied) {
      // Applying offer 1 while offer 2 consumes all qualifying items → swap
      if (offer === 1 && current.includes(2) && this.resolver().offer1Items.length === 0) {
        this.appliedOffers.update(o => [...o.filter(x => x !== 2), 1]);
        return;
      }
      // Applying offer 2 while offer 1 would have no items left after → swap
      if (offer === 2 && current.includes(1)) {
        const hypothetical = new OfferResolver(this.cart(), [...current, 2]);
        if (hypothetical.offer1Items.length === 0) {
          this.appliedOffers.update(o => [...o.filter(x => x !== 1), 2]);
          return;
        }
      }
    }

    this.appliedOffers.update(offers =>
      isApplied ? offers.filter(o => o !== offer) : [...offers, offer]
    );
  }

  applyBestOffers(): void {
    this.manualMode.set(false);
    this.appliedOffers.set(this._getOptimalOffers());
  }

  clearCart(): void {
    this.cart.set([]);
    this.appliedOffers.set([]);
    this.manualMode.set(false);
    this.selectedSize.set(null);
    this.selectedToppingIds.set([]);
    this.currentStep.set(1);
  }

  // ── Order Placement ───────────────────────────────────────

  placeOrder(): void {
    const r    = this.resolver();
    const cart = this.cart();

    this.lastOrder.set([...cart]);
    this.lastDiscount.set(this.discount());
    this.lastTotal.set(this.finalTotal());
    this.lastAppliedOffers.set([...this.appliedOffers()]);
    this.lastOfferItemMap.set(new Map(cart.map(i => [i.id, r.getOfferNumber(i)])));
    this.lastIncludedToppings.set(new Map(cart.map(i => [i.id, r.getIncludedToppingIds(i)])));
    this.lastAfterOfferPrice.set(new Map(cart.map(i => [i.id, r.getAfterOfferPrice(i)])));
    this.lastOfferExplanation.set(r.getExplanation());

    this.cart.set([]);
    this.appliedOffers.set([]);
    this.selectedSize.set(null);
    this.selectedToppingIds.set([]);
    this.currentStep.set(4);
  }

  getLastOfferNumberForItem(item: CartItem): number | null {
    return this.lastOfferItemMap().get(item.id) ?? null;
  }

  isLastOfferItem(item: CartItem): boolean {
    return this.getLastOfferNumberForItem(item) !== null;
  }

  getLastIncludedToppingIds(item: CartItem): string[] {
    return this.lastIncludedToppings().get(item.id) ?? [];
  }

  isLastToppingExtraCharge(item: CartItem, toppingId: string): boolean {
    return this.isLastOfferItem(item) && !this.getLastIncludedToppingIds(item).includes(toppingId);
  }

  getLastAfterOfferPrice(item: CartItem): number | null {
    return this.lastAfterOfferPrice().get(item.id) ?? null;
  }

  startNewOrder(): void {
    this.lastOrder.set([]);
    this.lastDiscount.set(0);
    this.lastTotal.set(0);
    this.lastAppliedOffers.set([]);
    this.lastOfferItemMap.set(new Map());
    this.lastIncludedToppings.set(new Map());
    this.lastAfterOfferPrice.set(new Map());
    this.lastOfferExplanation.set('');
    this.currentStep.set(1);
  }

  // ── Private ───────────────────────────────────────────────

  private _getOptimalOffers(include: number[] = [], exclude: number[] = []): number[] {
    const r = new OfferResolver(this.cart(), []);

    const candidates = [
      r.isOffer1Eligible                                             ? [1]       : null,
      r.isOffer2Eligible                                             ? [2]       : null,
      r.isOffer3Eligible                                             ? [3]       : null,
      r.isOffer1Eligible && r.isOffer2Eligible                       ? [1, 2]    : null,
      r.isOffer1Eligible && r.isOffer3Eligible                       ? [1, 3]    : null,
      r.isOffer2Eligible && r.isOffer3Eligible                       ? [2, 3]    : null,
      r.isOffer1Eligible && r.isOffer2Eligible && r.isOffer3Eligible ? [1, 2, 3] : null,
    ].filter((c): c is number[] => c !== null);

    let best: number[] = [];
    let bestSavings = 0;

    for (const combo of candidates) {
      if (!include.every(o => combo.includes(o))) continue;
      if (!exclude.every(o => !combo.includes(o))) continue;
      const savings = new OfferResolver(this.cart(), combo).calculateDiscount();
      if (savings > bestSavings) { bestSavings = savings; best = combo; }
    }

    return best;
  }
}
