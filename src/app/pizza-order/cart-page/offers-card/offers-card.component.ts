import { Component, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { PizzaOrderService } from '../../pizza-order.service';

@Component({
  selector: 'app-offers-card',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './offers-card.component.html',
  styleUrl: './offers-card.component.scss'
})
export class OffersCardComponent {
  readonly svc = inject(PizzaOrderService);
}
