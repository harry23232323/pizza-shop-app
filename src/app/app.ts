import { Component } from '@angular/core';
import { PizzaOrderComponent } from './pizza-order/pizza-order.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [PizzaOrderComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {}
