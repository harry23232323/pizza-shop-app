import { PizzaSize, Topping } from './pizza-order.models';

export const PIZZA_SIZES: PizzaSize[] = [
  { id: 'small',  name: 'Small',       price: 5, inches: '8 inches',  emojiSize: '2.8rem' },
  { id: 'medium', name: 'Medium',      price: 7, inches: '10 inches', emojiSize: '3.6rem' },
  { id: 'large',  name: 'Large',       price: 8, inches: '12 inches', emojiSize: '4.4rem' },
  { id: 'xl',     name: 'Extra Large', price: 9, inches: '14 inches', emojiSize: '5.2rem' },
];

export const PIZZA_TOPPINGS: Topping[] = [
  { id: 'tomatoes',    name: 'Tomatoes',        price: 1.00, category: 'veg'     },
  { id: 'onions',      name: 'Onions',           price: 0.50, category: 'veg'     },
  { id: 'bell-pepper', name: 'Bell Pepper',      price: 1.00, category: 'veg'     },
  { id: 'mushrooms',   name: 'Mushrooms',        price: 1.20, category: 'veg'     },
  { id: 'pineapple',   name: 'Pineapple',        price: 0.75, category: 'veg'     },
  { id: 'sausage',     name: 'Sausage',          price: 1.00, category: 'non-veg' },
  { id: 'pepperoni',   name: 'Pepperoni',        price: 2.00, category: 'non-veg' },
  { id: 'bbq-chicken', name: 'Barbecue Chicken', price: 3.00, category: 'non-veg' },
];
