import { Injectable, signal, computed, effect } from '@angular/core';
import { CartItem, PizzaSize, Topping } from './pizza-order.models';

@Injectable({ providedIn: 'root' })
export class PizzaOrderService {

  // ── Static Data ───────────────────────────────────────────
  readonly sizes: PizzaSize[] = [
    { id: 'small',  name: 'Small',       price: 5, inches: '8 inches',  emojiSize: '2.8rem' },
    { id: 'medium', name: 'Medium',      price: 7, inches: '10 inches', emojiSize: '3.6rem' },
    { id: 'large',  name: 'Large',       price: 8, inches: '12 inches', emojiSize: '4.4rem' },
    { id: 'xl',     name: 'Extra Large', price: 9, inches: '14 inches', emojiSize: '5.2rem' },
  ];

  readonly toppings: Topping[] = [
    { id: 'tomatoes',    name: 'Tomatoes',        price: 1.00, category: 'veg'     },
    { id: 'onions',      name: 'Onions',           price: 0.50, category: 'veg'     },
    { id: 'bell-pepper', name: 'Bell Pepper',      price: 1.00, category: 'veg'     },
    { id: 'mushrooms',   name: 'Mushrooms',        price: 1.20, category: 'veg'     },
    { id: 'pineapple',   name: 'Pineapple',        price: 0.75, category: 'veg'     },
    { id: 'sausage',     name: 'Sausage',          price: 1.00, category: 'non-veg' },
    { id: 'pepperoni',   name: 'Pepperoni',        price: 2.00, category: 'non-veg' },
    { id: 'bbq-chicken', name: 'Barbecue Chicken', price: 3.00, category: 'non-veg' },
  ];

  readonly vegToppings    = this.toppings.filter(t => t.category === 'veg');
  readonly nonVegToppings = this.toppings.filter(t => t.category !== 'veg');

  // ── State Signals ─────────────────────────────────────────
  currentStep        = signal(0);
  selectedSize       = signal<PizzaSize | null>(null);
  selectedToppingIds = signal<string[]>([]);
  editingItemId      = signal<number | null>(null);
  cart               = signal<CartItem[]>([]);
  appliedOffers      = signal<number[]>([]);
  manualMode         = signal(false);
  private _nextId    = signal(1);
  private _cartSnapshot = signal<CartItem[]>([]);

  lastOrder    = signal<CartItem[]>([]);
  lastDiscount = signal(0);
  lastTotal    = signal(0);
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
      const currentCart = this.cart();
      const previousCart = this._cartSnapshot();
      
      // Check if cart has actually changed (different items or lengths)
      const cartChanged = currentCart.length !== previousCart.length ||
        currentCart.some((item, idx) => !previousCart[idx] || item.id !== previousCart[idx].id);
      
      if (cartChanged) {
        this._cartSnapshot.set([...currentCart]);
        if (currentCart.length === 0) {
          this.appliedOffers.set([]);
          this.manualMode.set(false);
        } else if (!this.manualMode()) {
          this.appliedOffers.set(this._getOptimalOffers());
        } else {
          // Manual mode: prune offers that lost eligibility when cart changed
          const e1 = currentCart.some(i => i.size.id === 'medium' && i.toppings.length >= 2);
          const e2 = currentCart.filter(i => i.size.id === 'medium' && i.toppings.length >= 4).length >= 2;
          const e3 = currentCart.some(i => i.size.id === 'large' && this._effectiveCount(i) >= 4);
          this.appliedOffers.update(offers => offers.filter(o =>
            (o === 1 && e1) || (o === 2 && e2) || (o === 3 && e3)
          ));
        }
      }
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

  // ── Computed Signals ──────────────────────────────────────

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
    this.selectedToppings().reduce(
      (s, t) => s + (['pepperoni', 'bbq-chicken'].includes(t.id) ? 2 : 1), 0
    )
  );

  // ── Offer Eligibility ─────────────────────────────────────

  offer1Eligible = computed(() =>
    this.cart().some(i => i.size.id === 'medium' && i.toppings.length >= 2)
  );

  // Effective count: excludes items already consumed by Offer 2
  offer1Count = computed(() => this._getOffer1Items().length);

  offer2Eligible = computed(() =>
    this.cart().filter(i => i.size.id === 'medium' && i.toppings.length >= 4).length >= 2
  );

  offer2Count = computed(() =>
    Math.floor(this.cart().filter(i => i.size.id === 'medium' && i.toppings.length >= 4).length / 2)
  );

  offer3Eligible = computed(() =>
    this.cart().some(i => i.size.id === 'large' && this._effectiveCount(i) >= 4)
  );

  offer3Count = computed(() =>
    this.cart().filter(i => i.size.id === 'large' && this._effectiveCount(i) >= 4).length
  );

  // ── Pricing ───────────────────────────────────────────────

  subtotal = computed(() =>
    this.cart().reduce((s, i) => s + i.itemPrice, 0)
  );

  discount = computed((): number => {
    const offers = this.appliedOffers();
    const c = this.cart();
    let total = 0;

    if (offers.includes(2)) {
      // Offer 2: Apply to all pairs of Medium + 4+ toppings items (PRIORITY)
      const offer2Items = c.filter(i => i.size.id === 'medium' && i.toppings.length >= 4);
      const pairs = Math.floor(offer2Items.length / 2);
      for (let p = 0; p < pairs; p++) {
        const item1 = offer2Items[p * 2];
        const item2 = offer2Items[p * 2 + 1];
        
        // For each pizza: charge $4.50 for pizza with first 4 toppings, full price for excess
        const excessCost1 = item1.toppings.slice(4).reduce((s, t) => s + t.price, 0);
        const excessCost2 = item2.toppings.slice(4).reduce((s, t) => s + t.price, 0);
        
        const offerPrice1 = 4.5 + excessCost1;
        const offerPrice2 = 4.5 + excessCost2;
        
        total += Math.max(0, item1.itemPrice - offerPrice1);
        total += Math.max(0, item2.itemPrice - offerPrice2);
      }
    }

    if (offers.includes(1)) {
      // Offer 1: Apply to Medium + 2+ toppings items (that are NOT used for Offer 2)
      const usedInOffer2 = new Set<number>();
      if (offers.includes(2)) {
        const offer2Items = c.filter(i => i.size.id === 'medium' && i.toppings.length >= 4);
        const pairs = Math.floor(offer2Items.length / 2);
        for (let p = 0; p < pairs; p++) {
          usedInOffer2.add(offer2Items[p * 2].id);
          usedInOffer2.add(offer2Items[p * 2 + 1].id);
        }
      }
      
      const offer1Items = c.filter(i => 
        i.size.id === 'medium' && 
        i.toppings.length >= 2 && 
        !usedInOffer2.has(i.id)
      );
      for (const item of offer1Items) {
        // Charge $5 for the pizza with first 2 toppings, full price for excess
        const excessToppingsCost = item.toppings.slice(2).reduce((s, t) => s + t.price, 0);
        const offerItemPrice = 5 + excessToppingsCost;
        total += Math.max(0, item.itemPrice - offerItemPrice);
      }
    }

    if (offers.includes(3)) {
      // Offer 3: Apply 50% discount to base + up to 4 effective toppings
      const offer3Items = c.filter(i => i.size.id === 'large' && this._effectiveCount(i) >= 4);
      for (const item of offer3Items) {
        total += this._computeOffer3DiscountForItem(item);
      }
    }

    return total;
  });

  finalTotal = computed(() => Math.max(0, this.subtotal() - this.discount()));

  lastSubtotal = computed(() =>
    this.lastOrder().reduce((s, i) => s + i.itemPrice, 0)
  );

  // ── Private Helpers ───────────────────────────────────────

  private _effectiveCount(item: CartItem): number {
    return item.toppings.reduce(
      (s, t) => s + (['pepperoni', 'bbq-chicken'].includes(t.id) ? 2 : 1), 0
    );
  }

  private _getOffer2ItemPairs(): CartItem[][] {
    const offer2Items = this.cart().filter(i => i.size.id === 'medium' && i.toppings.length >= 4);
    const pairs: CartItem[][] = [];
    for (let i = 0; i < offer2Items.length - 1; i += 2) {
      pairs.push([offer2Items[i], offer2Items[i + 1]]);
    }
    return pairs;
  }

  private _getUsedInOffer2(): Set<number> {
    const used = new Set<number>();
    if (this.appliedOffers().includes(2)) {
      const pairs = this._getOffer2ItemPairs();
      for (const pair of pairs) {
        for (const item of pair) {
          used.add(item.id);
        }
      }
    }
    return used;
  }

  private _getOffer1Items(): CartItem[] {
    // Get Medium + 2+ pizzas that are NOT used for Offer 2
    const usedInOffer2 = this._getUsedInOffer2();
    return this.cart().filter(i => 
      i.size.id === 'medium' && 
      i.toppings.length >= 2 && 
      !usedInOffer2.has(i.id)
    );
  }

  private _getOffer1ItemsIfOffer2Applied(): CartItem[] {
    // What Offer 1 items remain assuming Offer 2 IS applied — used for conflict detection
    const usedByOffer2 = new Set<number>(
      this._getOffer2ItemPairs().flat().map(i => i.id)
    );
    return this.cart().filter(i =>
      i.size.id === 'medium' && i.toppings.length >= 2 && !usedByOffer2.has(i.id)
    );
  }

  private _getOffer3Items(): CartItem[] {
    return this.cart().filter(i => i.size.id === 'large' && this._effectiveCount(i) >= 4);
  }

  private _isOffer1Item(item: CartItem): boolean {
    const offers = this.appliedOffers();
    if (!offers.includes(1)) return false;
    
    const usedInOffer2 = this._getUsedInOffer2();
    return item.size.id === 'medium' && 
           item.toppings.length >= 2 && 
           !usedInOffer2.has(item.id);
  }

  private _isOffer2Item(item: CartItem): boolean {
    const offers = this.appliedOffers();
    if (!offers.includes(2)) return false;
    
    const pairs = this._getOffer2ItemPairs();
    return pairs.some(pair => pair.some(i => i.id === item.id));
  }

  private _isOffer3Item(item: CartItem): boolean {
    const offers = this.appliedOffers();
    if (!offers.includes(3)) return false;
    
    return item.size.id === 'large' && 
           this._effectiveCount(item) >= 4 && 
           this._getOffer3Items().some(i => i.id === item.id);
  }

  private _fmt(n: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
  }

  private _calculateDiscount(offers: number[]): number {
    const c = this.cart();
    let total = 0;

    if (offers.includes(2)) {
      // Offer 2: Apply to all pairs of Medium + 4+ toppings items
      const offer2Items = c.filter(i => i.size.id === 'medium' && i.toppings.length >= 4);
      const pairs = Math.floor(offer2Items.length / 2);
      for (let p = 0; p < pairs; p++) {
        const item1 = offer2Items[p * 2];
        const item2 = offer2Items[p * 2 + 1];
        
        const excessCost1 = item1.toppings.slice(4).reduce((s, t) => s + t.price, 0);
        const excessCost2 = item2.toppings.slice(4).reduce((s, t) => s + t.price, 0);
        
        const offerPrice1 = 4.5 + excessCost1;
        const offerPrice2 = 4.5 + excessCost2;
        
        total += Math.max(0, item1.itemPrice - offerPrice1);
        total += Math.max(0, item2.itemPrice - offerPrice2);
      }
    }

    if (offers.includes(1)) {
      // Offer 1: Apply to Medium + 2+ pizzas (not used for Offer 2)
      const usedInOffer2 = new Set<number>();
      if (offers.includes(2)) {
        const offer2Items = c.filter(i => i.size.id === 'medium' && i.toppings.length >= 4);
        const pairs = Math.floor(offer2Items.length / 2);
        for (let p = 0; p < pairs; p++) {
          usedInOffer2.add(offer2Items[p * 2].id);
          usedInOffer2.add(offer2Items[p * 2 + 1].id);
        }
      }
      
      const offer1Items = c.filter(i => 
        i.size.id === 'medium' && 
        i.toppings.length >= 2 && 
        !usedInOffer2.has(i.id)
      );
      for (const item of offer1Items) {
        const excessToppingsCost = item.toppings.slice(2).reduce((s, t) => s + t.price, 0);
        const offerItemPrice = 5 + excessToppingsCost;
        total += Math.max(0, item.itemPrice - offerItemPrice);
      }
    }

    if (offers.includes(3)) {
      // Offer 3: Apply 50% off to base + up to 4 effective toppings (pepperoni/bbq count as 2)
      const offer3Items = c.filter(i => i.size.id === 'large' && this._effectiveCount(i) >= 4);
      for (const item of offer3Items) {
        total += this._computeOffer3DiscountForItem(item);
      }
    }

    return total;
  }

  private _computeOffer3DiscountForItem(item: CartItem): number {
    // capacity in effective topping units
    let remaining = 4;
    // list of toppings with their effective counts
    const tinfo = item.toppings.map(t => ({ id: t.id, price: t.price, eff: ['pepperoni', 'bbq-chicken'].includes(t.id) ? 2 : 1 }));

    // sort by price per effective unit desc to maximize discount value
    tinfo.sort((a, b) => (b.price / b.eff) - (a.price / a.eff));

    let selectedSum = 0;
    for (const t of tinfo) {
      if (t.eff <= remaining) {
        selectedSum += t.price;
        remaining -= t.eff;
      }
      if (remaining <= 0) break;
    }

    // discount applies to base price + selected toppings
    const discountable = item.size.price + selectedSum;
    return 0.5 * discountable;
  }

  private _getOffer3IncludedToppings(item: CartItem): { includedIds: string[]; excludedIds: string[] } {
    // Determine which toppings are included in the 4 effective-unit discount using same greedy selection
    let remaining = 4;
    const tinfo = item.toppings.map(t => ({ id: t.id, price: t.price, eff: ['pepperoni', 'bbq-chicken'].includes(t.id) ? 2 : 1 }));
    // sort by price per effective unit desc
    const sorted = [...tinfo].sort((a, b) => (b.price / b.eff) - (a.price / a.eff));
    const included = new Set<string>();
    for (const t of sorted) {
      if (t.eff <= remaining) {
        included.add(t.id);
        remaining -= t.eff;
      }
      if (remaining <= 0) break;
    }
    const includedIds = item.toppings.map(t => t.id).filter(id => included.has(id));
    const excludedIds = item.toppings.map(t => t.id).filter(id => !included.has(id));
    return { includedIds, excludedIds };
  }

  // Public accessors for templates
  getOffer3IncludedToppingIds(item: CartItem): string[] {
    if (!item || item.size.id !== 'large') return [];
    return this._getOffer3IncludedToppings(item).includedIds;
  }

  getOffer3ExcludedToppingIds(item: CartItem): string[] {
    if (!item || item.size.id !== 'large') return [];
    return this._getOffer3IncludedToppings(item).excludedIds;
  }

  // Generic accessors for templates to show which toppings are covered by the offer
  getIncludedToppingIdsForItem(item: CartItem): string[] {
    const offer = this.getOfferNumberForItem(item);
    if (!offer) return [];
    if (offer === 1 && item.size.id === 'medium') {
      return item.toppings.slice(0, 2).map(t => t.id);
    }
    if (offer === 2 && item.size.id === 'medium') {
      return item.toppings.slice(0, 4).map(t => t.id);
    }
    if (offer === 3 && item.size.id === 'large') {
      return this.getOffer3IncludedToppingIds(item);
    }
    return [];
  }

  getExcludedToppingIdsForItem(item: CartItem): string[] {
    const included = new Set(this.getIncludedToppingIdsForItem(item));
    return item.toppings.map(t => t.id).filter(id => !included.has(id));
  }

  private _getOptimalOffers(include: number[] = [], exclude: number[] = []): number[] {
    // Check eligibility
    const offer1Eligible = this.cart().some(i => i.size.id === 'medium' && i.toppings.length >= 2);
    const offer2Eligible = this.cart().filter(i => i.size.id === 'medium' && i.toppings.length >= 4).length >= 2;
    const offer3Eligible = this.cart().some(i => i.size.id === 'large' && this._effectiveCount(i) >= 4);

    const combinations = [
      [],
      offer1Eligible ? [1] : [],
      offer2Eligible ? [2] : [],
      offer3Eligible ? [3] : [],
      offer1Eligible && offer2Eligible ? [1, 2] : [],
      offer1Eligible && offer3Eligible ? [1, 3] : [],
      offer2Eligible && offer3Eligible ? [2, 3] : [],
      offer1Eligible && offer2Eligible && offer3Eligible ? [1, 2, 3] : [],
    ].filter(combo => combo.length > 0);

    let bestOffers: number[] = [];
    let bestSavings = 0;

    for (const combo of combinations) {
      const includesRequired = include.every(offer => combo.includes(offer));
      const excludesForbidden = exclude.every(offer => !combo.includes(offer));
      if (!includesRequired || !excludesForbidden) continue;

      const savings = this._calculateDiscount(combo);
      if (savings > bestSavings) {
        bestSavings = savings;
        bestOffers = combo;
      }
    }

    return bestOffers;
  }

  // ── Public Methods ────────────────────────────────────────

  getEffectiveCount(item: CartItem): number {
    return this._effectiveCount(item);
  }

  isOfferApplied(offer: number): boolean {
    return this.appliedOffers().includes(offer);
  }

  getOfferNumberForItem(item: CartItem): number | null {
    const offers = this.appliedOffers();
    if (offers.includes(1) && this._isOffer1Item(item)) return 1;
    if (offers.includes(2) && this._isOffer2Item(item)) return 2;
    if (offers.includes(3) && this._isOffer3Item(item)) return 3;
    return null;
  }

  isOfferItem(item: CartItem): boolean {
    return this.getOfferNumberForItem(item) !== null;
  }

  isToppingExtraCharge(item: CartItem, toppingId: string): boolean {
    return this.isOfferItem(item) && !this.getIncludedToppingIdsForItem(item).includes(toppingId);
  }

  getExtraChargeToppingCount(item: CartItem): number {
    return this.isOfferItem(item) ? this.getExcludedToppingIdsForItem(item).length : 0;
  }

  getAfterOfferPrice(item: CartItem): number | null {
    const offers = this.appliedOffers();
    
    if (offers.includes(1) && this._isOffer1Item(item)) {
      // $5 flat for first 2 toppings + full price for excess
      const excessToppingsCost = item.toppings.slice(2).reduce((s, t) => s + t.price, 0);
      return 5 + excessToppingsCost;
    }
    
    if (offers.includes(2) && this._isOffer2Item(item)) {
      // $4.50 per pizza for first 4 toppings + full price for excess
      const excessCost = item.toppings.slice(4).reduce((s, t) => s + t.price, 0);
      return 4.5 + excessCost;
    }
    
    if (offers.includes(3) && this._isOffer3Item(item)) {
      // 50% off base + up to 4 effective toppings; excess toppings charged full
      const discount = this._computeOffer3DiscountForItem(item);
      return Math.max(0, item.itemPrice - discount);
    }
    
    return null;
  }

  getOfferExplanation(): string {
    const offers = this.appliedOffers();
    const c = this.cart();
    const parts: string[] = [];

    // Offer 2 first (has priority)
    if (offers.includes(2)) {
      const pairs = this._getOffer2ItemPairs();
      for (let pairIdx = 0; pairIdx < pairs.length; pairIdx++) {
        const [item1, item2] = pairs[pairIdx];
        const n1 = c.indexOf(item1) + 1;
        const n2 = c.indexOf(item2) + 1;
        
        const excessCost1 = item1.toppings.slice(4).reduce((s, t) => s + t.price, 0);
        const excessCost2 = item2.toppings.slice(4).reduce((s, t) => s + t.price, 0);
        const afterPrice1 = 4.5 + excessCost1;
        const afterPrice2 = 4.5 + excessCost2;
        
        const savings1 = Math.max(0, item1.itemPrice - afterPrice1);
        const savings2 = Math.max(0, item2.itemPrice - afterPrice2);
        const totalSavings = savings1 + savings2;
        
        parts.push(`Pizzas #${n1} & #${n2} (Medium + ${item1.toppings.length} & ${item2.toppings.length} toppings): was ${this._fmt(item1.itemPrice + item2.itemPrice)} → ${this._fmt(afterPrice1 + afterPrice2)} (Save ${this._fmt(totalSavings)})`);
      }
    }

    // Offer 1 (excluding items used for Offer 2)
    if (offers.includes(1)) {
      const items = this._getOffer1Items();
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const n = c.indexOf(item) + 1;
        const excessCost = item.toppings.slice(2).reduce((s, t) => s + t.price, 0);
        const afterPrice = 5 + excessCost;
        const savings = Math.max(0, item.itemPrice - afterPrice);
        parts.push(`Pizza #${n} (Medium + ${item.toppings.length} toppings): was ${this._fmt(item.itemPrice)} → ${this._fmt(afterPrice)} (Save ${this._fmt(savings)})`);
      }
    }

    // Offer 3
    // Offer 3
    if (offers.includes(3)) {
      const items = this._getOffer3Items();
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const n = c.indexOf(item) + 1;
        const discount = this._computeOffer3DiscountForItem(item);
        const afterPrice = Math.max(0, item.itemPrice - discount);
        parts.push(`Pizza #${n} (Large, ${this._effectiveCount(item)} eff. toppings): 50% off base + up to 4 toppings — was ${this._fmt(item.itemPrice)}, now ${this._fmt(afterPrice)}`);
      }
    }

    return parts.join(' | ');
  }

  getOffer1Savings(): number {
    if (!this.appliedOffers().includes(1)) return 0;
    const items = this._getOffer1Items();
    return items.reduce((total, item) => {
      const excessCost = item.toppings.slice(2).reduce((s, t) => s + t.price, 0);
      const afterPrice = 5 + excessCost;
      return total + Math.max(0, item.itemPrice - afterPrice);
    }, 0);
  }

  getOffer2Savings(): number {
    if (!this.appliedOffers().includes(2)) return 0;
    const pairs = this._getOffer2ItemPairs();
    return pairs.reduce((total, [item1, item2]) => {
      const excessCost1 = item1.toppings.slice(4).reduce((s, t) => s + t.price, 0);
      const excessCost2 = item2.toppings.slice(4).reduce((s, t) => s + t.price, 0);
      const afterPrice1 = 4.5 + excessCost1;
      const afterPrice2 = 4.5 + excessCost2;
      return total + Math.max(0, item1.itemPrice - afterPrice1) + Math.max(0, item2.itemPrice - afterPrice2);
    }, 0);
  }

  getOffer3Savings(): number {
    if (!this.appliedOffers().includes(3)) return 0;
    const items = this._getOffer3Items();
    return items.reduce((total, item) => total + this._computeOffer3DiscountForItem(item), 0);
  }

  getToppingNames(toppings: Topping[]): string {
    return toppings.map(t => t.name).join(', ');
  }

  isToppingSelected(id: string): boolean {
    return this.selectedToppingIds().includes(id);
  }

  // ── Navigation ────────────────────────────────────────────

  goHome(): void    { this.currentStep.set(0); }
  startOrder(): void { this.currentStep.set(1); }

  goToCart(): void { this.currentStep.set(3); }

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
    const toppings = this.selectedToppings();
    const itemPrice = size.price + toppings.reduce((s, t) => s + t.price, 0);
    const editId = this.editingItemId();
    if (editId !== null) {
      this.cart.update(c => c.map(i => i.id === editId ? { ...i, size, toppings, itemPrice } : i));
      this.editingItemId.set(null);
    } else {
      this.cart.update(c => [...c, { id: this._nextId(), size, toppings, itemPrice }]);
      this._nextId.update(n => n + 1);
    }
    // Offers will auto-apply via effect
    this.currentStep.set(3);
  }

  // ── Cart Management ───────────────────────────────────────

  removeFromCart(id: number): void {
    this.cart.update(c => c.filter(i => i.id !== id));
    // Offers will auto-apply via effect
  }

  applyOffer(offer: number): void {
    this.manualMode.set(true);
    const current = this.appliedOffers();
    const isApplied = current.includes(offer);

    if (!isApplied) {
      // Applying Offer 1 while Offer 2 consumes all qualifying items → swap
      if (offer === 1 && current.includes(2) && this._getOffer1Items().length === 0) {
        this.appliedOffers.update(o => [...o.filter(x => x !== 2), 1]);
        return;
      }
      // Applying Offer 2 while Offer 1 is active but would leave nothing for Offer 1 → swap
      if (offer === 2 && current.includes(1) && this._getOffer1ItemsIfOffer2Applied().length === 0) {
        this.appliedOffers.update(o => [...o.filter(x => x !== 1), 2]);
        return;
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
    const cart = this.cart();

    const offerItemMap     = new Map<number, number | null>();
    const includedMap      = new Map<number, string[]>();
    const afterOfferPrMap  = new Map<number, number | null>();
    for (const item of cart) {
      offerItemMap.set(item.id, this.getOfferNumberForItem(item));
      includedMap.set(item.id, this.getIncludedToppingIdsForItem(item));
      afterOfferPrMap.set(item.id, this.getAfterOfferPrice(item));
    }

    this.lastOrder.set([...cart]);
    this.lastDiscount.set(this.discount());
    this.lastTotal.set(this.finalTotal());
    this.lastAppliedOffers.set([...this.appliedOffers()]);
    this.lastOfferItemMap.set(offerItemMap);
    this.lastIncludedToppings.set(includedMap);
    this.lastAfterOfferPrice.set(afterOfferPrMap);
    this.lastOfferExplanation.set(this.getOfferExplanation());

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
}
