import { Component, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { PizzaOrderService } from '../pizza-order.service';

@Component({
  selector: 'app-order-confirmation',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './order-confirmation.component.html',
  styleUrl: './order-confirmation.component.scss'
})
export class OrderConfirmationComponent {
  readonly svc = inject(PizzaOrderService);
}
