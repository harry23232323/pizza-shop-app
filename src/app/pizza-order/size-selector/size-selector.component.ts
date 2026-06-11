import { Component, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { PizzaOrderService } from '../pizza-order.service';

@Component({
  selector: 'app-size-selector',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './size-selector.component.html',
  styleUrl: './size-selector.component.scss'
})
export class SizeSelectorComponent {
  readonly svc = inject(PizzaOrderService);
}
