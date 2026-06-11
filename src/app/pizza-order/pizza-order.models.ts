export interface PizzaSize {
  id: string;
  name: string;
  price: number;
  inches: string;
  emojiSize: string;
}

export interface Topping {
  id: string;
  name: string;
  price: number;
  category: 'veg' | 'non-veg';
}

export interface CartItem {
  id: number;
  size: PizzaSize;
  toppings: Topping[];
  itemPrice: number;
}
