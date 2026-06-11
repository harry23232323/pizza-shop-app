import { Component, inject } from '@angular/core';
import { PizzaOrderService } from './pizza-order.service';
import { SizeSelectorComponent } from './size-selector/size-selector.component';
import { ToppingsSelectorComponent } from './toppings-selector/toppings-selector.component';
import { CartPageComponent } from './cart-page/cart-page.component';
import { OrderConfirmationComponent } from './order-confirmation/order-confirmation.component';
import { HomeComponent } from '../home/home.component';

@Component({
  selector: 'app-pizza-order',
  standalone: true,
  imports: [HomeComponent, SizeSelectorComponent, ToppingsSelectorComponent, CartPageComponent, OrderConfirmationComponent],
  templateUrl: './pizza-order.component.html',
  styleUrl: './pizza-order.component.scss'
})
export class PizzaOrderComponent {
  readonly svc = inject(PizzaOrderService);
}
