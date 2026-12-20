import {
  Injectable,
  Logger,
  HttpException,
  HttpStatus,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';

export interface ProductData {
  id: number;
  name: string;
  price: number;
  stock: number;
}

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;

@Injectable()
export class ProductClientService {
  private readonly logger = new Logger(ProductClientService.name);

  constructor(private readonly httpService: HttpService) {}

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }

  private unwrap<T>(body: any): T {
    return body &&
      typeof body === 'object' &&
      'data' in body &&
      'statusCode' in body
      ? body.data
      : body;
  }

  private async request<T>(
    method: 'get' | 'patch',
    path: string,
    data?: unknown,
  ): Promise<T> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const start = Date.now();
      const label = `${method.toUpperCase()} ${path}`;
      try {
        this.logger.log(
          `[REQUEST] ${label} (percobaan ${attempt}/${MAX_ATTEMPTS})`,
        );
        const res = await firstValueFrom(
          this.httpService.request({ method, url: path, data }),
        );
        this.logger.log(
          `[RESPONSE] ${label} -> ${res.status} (${Date.now() - start}ms)`,
        );
        return this.unwrap<T>(res.data);
      } catch (e) {
        const err = e as AxiosError;
        const ms = Date.now() - start;
        if (err.response) {
          this.logger.warn(
            `[RESPONSE] ${label} -> ${err.response.status} (${ms}ms)`,
          );
          throw err;
        }
        this.logger.warn(
          `[ERROR] ${label} gagal: ${err.code ?? err.message} (${ms}ms)`,
        );
        const retryable = method === 'get' || err.code === 'ECONNREFUSED';
        if (!retryable || attempt === MAX_ATTEMPTS) throw err;
        await this.sleep(RETRY_DELAY_MS);
      }
    }
    throw new Error('unreachable');
  }

  private toHttpException(err: AxiosError, productId: number): HttpException {
    const status = err.response?.status;
    const upstreamMsg = (err.response?.data as any)?.message;

    if (status === 404)
      return new NotFoundException(
        `Produk dengan ID ${productId} tidak ditemukan`,
      );
    if (status === 400)
      return new BadRequestException(
        upstreamMsg ?? 'Permintaan ditolak Product Service',
      );

    if (
      ['ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'EAI_AGAIN'].includes(
        err.code ?? '',
      )
    ) {
      return new HttpException(
        'Product Service sedang tidak tersedia',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
      return new HttpException(
        'Product Service timeout',
        HttpStatus.GATEWAY_TIMEOUT,
      );
    }
    return new HttpException(
      'Gagal berkomunikasi dengan Product Service',
      HttpStatus.BAD_GATEWAY,
    );
  }

  async getProduct(productId: number): Promise<ProductData> {
    try {
      return await this.request<ProductData>('get', `/products/${productId}`);
    } catch (e) {
      throw this.toHttpException(e as AxiosError, productId);
    }
  }

  async decreaseStock(
    productId: number,
    quantity: number,
  ): Promise<ProductData> {
    try {
      return await this.request<ProductData>(
        'patch',
        `/products/${productId}/stock/decrease`,
        { quantity },
      );
    } catch (e) {
      throw this.toHttpException(e as AxiosError, productId);
    }
  }
}
