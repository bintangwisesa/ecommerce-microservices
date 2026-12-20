import { Expose } from 'class-transformer';

export class ProductResponseDto {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() slug: string;
  @Expose() price: number;
  @Expose() stock: number;
  @Expose() description?: string;
}
