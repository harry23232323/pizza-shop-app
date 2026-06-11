import { Component, inject } from '@angular/core';
import { PizzaOrderService } from '../pizza-order/pizza-order.service';

@Component({
  selector: 'app-home',
  standalone: true,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss'
})
export class HomeComponent {
  readonly svc = inject(PizzaOrderService);

  scrollToDeals(): void {
    document.getElementById('deals')?.scrollIntoView({ behavior: 'smooth' });
  }
}
