import { Component, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { PizzaOrderService } from '../pizza-order.service';

@Component({
  selector: 'app-toppings-selector',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './toppings-selector.component.html',
  styleUrl: './toppings-selector.component.scss'
})
export class ToppingsSelectorComponent {
  readonly svc = inject(PizzaOrderService);
}
