import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ProductClientService } from './product-client.service';

@Module({
  imports: [
    HttpModule.register({
      timeout: Number(process.env.PRODUCT_SERVICE_TIMEOUT ?? 5000),
      maxRedirects: 5,
      baseURL: process.env.PRODUCT_SERVICE_URL ?? 'http://localhost:3002',
    }),
  ],
  providers: [ProductClientService],
  exports: [ProductClientService],
})
export class ProductClientModule {}
