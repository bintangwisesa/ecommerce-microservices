import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ProductClientService } from '../product-client/product-client.service';
import { CreateOrderDto } from './dto/create-order.dto';

export interface Order {
  id: number;
  userId: number;
  productId: number;
  productName: string;
  quantity: number;
  totalPrice: number;
  status: 'CONFIRMED';
  createdAt: Date;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);
  private orders: Order[] = [];
  private nextId = 1;

  constructor(private readonly productClient: ProductClientService) {}

  async create(dto: CreateOrderDto): Promise<Order> {
    // 1. Validasi produk (404 / 503 / 504 / 502 ditangani ProductClientService)
    const product = await this.productClient.getProduct(dto.productId);

    // 2. Validasi stok
    if (product.stock < dto.quantity) {
      throw new BadRequestException(
        `Stok tidak mencukupi. Tersedia ${product.stock}, diminta ${dto.quantity}`,
      );
    }

    // 3. Kurangi stok via Product Service
    await this.productClient.decreaseStock(dto.productId, dto.quantity);

    // 4. Simpan order
    const order: Order = {
      id: this.nextId++,
      userId: dto.userId,
      productId: product.id,
      productName: product.name,
      quantity: dto.quantity,
      totalPrice: product.price * dto.quantity,
      status: 'CONFIRMED',
      createdAt: new Date(),
    };
    this.orders.push(order);
    this.logger.log(
      `Order #${order.id} dibuat (produk ${order.productId} x${order.quantity})`,
    );
    return order;
  }

  findAll(): Order[] {
    return this.orders;
  }

  findOne(id: number): Order {
    const order = this.orders.find((o) => o.id === id);
    if (!order)
      throw new NotFoundException(`Order dengan ID ${id} tidak ditemukan`);
    return order;
  }
}
