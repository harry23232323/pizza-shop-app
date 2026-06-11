import { Component, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { PizzaOrderService } from '../pizza-order.service';
import { OffersCardComponent } from './offers-card/offers-card.component';
import { OrderSummaryComponent } from './order-summary/order-summary.component';

@Component({
  selector: 'app-cart-page',
  standalone: true,
  imports: [CurrencyPipe, OffersCardComponent, OrderSummaryComponent],
  templateUrl: './cart-page.component.html',
  styleUrl: './cart-page.component.scss'
})
export class CartPageComponent {
  readonly svc = inject(PizzaOrderService);
}
