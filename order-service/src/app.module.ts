import { Module } from '@nestjs/common';
import { OrdersModule } from './orders/orders.module';
import { ProductClientModule } from './product-client/product-client.module';

@Module({
  imports: [OrdersModule, ProductClientModule],
})
export class AppModule {}
