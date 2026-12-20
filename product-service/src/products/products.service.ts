import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductResponseDto } from './dto/product-response.dto';
import {
  UserClientService,
  UserData,
} from '../user-client/user-client.service';
import { plainToInstance } from 'class-transformer';

export interface Product {
  id: number;
  name: string;
  slug: string;
  price: number;
  stock: number;
  description?: string;
  createdBy: number;
  createdAt: Date;
}

export type CreatorSource =
  'user-service' | 'cache' | 'not-found' | 'unavailable';
export type ProductWithCreator = ProductResponseDto & {
  creator: UserData | null;
  creatorSource: CreatorSource;
};

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  private products: Product[] = [
    {
      id: 1,
      name: 'Laptop',
      slug: 'laptop',
      price: 15000000,
      stock: 10,
      description: 'Laptop gaming',
      createdBy: 1,
      createdAt: new Date(),
    },
  ];
  private nextId = 2;

  constructor(private readonly userClientService: UserClientService) {}

  private toDto(p: Product): ProductResponseDto {
    return plainToInstance(ProductResponseDto, p, {
      excludeExtraneousValues: true,
    });
  }

  private async resolveCreator(
    userId: number,
  ): Promise<{ creator: UserData | null; source: CreatorSource }> {
    try {
      const lookup = await this.userClientService.findUserLookup(userId);
      if (!lookup) return { creator: null, source: 'not-found' };
      return { creator: lookup.user, source: lookup.source };
    } catch (e: any) {
      this.logger.warn(`Detail user ${userId} tidak tersedia: ${e?.message}`);
      return { creator: null, source: 'unavailable' };
    }
  }

  async findAll(): Promise<ProductWithCreator[]> {
    const ids = [...new Set(this.products.map((p) => p.createdBy))];
    const resolved = new Map(
      await Promise.all(
        ids.map(async (id) => [id, await this.resolveCreator(id)] as const),
      ),
    );
    return this.products.map((p) => {
      const r = resolved.get(p.createdBy)!;
      return { ...this.toDto(p), creator: r.creator, creatorSource: r.source };
    });
  }

  async findOne(id: number): Promise<ProductWithCreator> {
    const product = this.products.find((p) => p.id === id);
    if (!product) {
      throw new NotFoundException(`Produk dengan ID ${id} tidak ditemukan`);
    }
    const r = await this.resolveCreator(product.createdBy);
    return {
      ...this.toDto(product),
      creator: r.creator,
      creatorSource: r.source,
    };
  }

  async create(
    createProductDto: CreateProductDto,
  ): Promise<ProductResponseDto> {
    const userExists = await this.userClientService.validateUserExists(
      createProductDto.createdBy,
    );
    if (!userExists) {
      throw new BadRequestException(
        `User dengan ID ${createProductDto.createdBy} tidak ditemukan`,
      );
    }
    const product: Product = {
      id: this.nextId++,
      ...createProductDto,
      createdAt: new Date(),
    };
    this.products.push(product);
    return this.toDto(product);
  }

  async update(
    id: number,
    updateProductDto: UpdateProductDto,
  ): Promise<ProductResponseDto> {
    const index = this.products.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new NotFoundException(`Produk dengan ID ${id} tidak ditemukan`);
    }
    this.products[index] = { ...this.products[index], ...updateProductDto };
    return this.toDto(this.products[index]);
  }

  async decreaseStock(
    id: number,
    quantity: number,
  ): Promise<ProductResponseDto> {
    const product = this.products.find((p) => p.id === id);
    if (!product) {
      throw new NotFoundException(`Produk dengan ID ${id} tidak ditemukan`);
    }
    if (product.stock < quantity) {
      throw new BadRequestException(
        `Stok tidak mencukupi. Tersedia ${product.stock}, diminta ${quantity}`,
      );
    }
    product.stock -= quantity;
    this.logger.log(
      `Stok produk ${id} berkurang ${quantity}, sisa ${product.stock}`,
    );
    return this.toDto(product);
  }

  async remove(id: number): Promise<void> {
    const index = this.products.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new NotFoundException(`Produk dengan ID ${id} tidak ditemukan`);
    }
    this.products.splice(index, 1);
  }
}
