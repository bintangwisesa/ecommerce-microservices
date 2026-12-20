import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';

export interface UserData {
  id: number;
  name: string;
  email: string;
  role: string;
}

export type UserSource = 'user-service' | 'cache';
export interface UserLookup {
  user: UserData;
  source: UserSource;
}
export interface DependencyHealth {
  status: 'up' | 'down';
  responseTimeMs: number;
  error?: string;
}

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;
const CACHE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class UserClientService {
  private readonly logger = new Logger(UserClientService.name);
  private readonly cache = new Map<
    number,
    { user: UserData; cachedAt: number }
  >();

  constructor(private readonly httpService: HttpService) {}

  private sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private unwrap<T>(body: any): T {
    return body &&
      typeof body === 'object' &&
      'data' in body &&
      'statusCode' in body
      ? body.data
      : body;
  }

  private async getWithRetry<T>(path: string): Promise<T> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const start = Date.now();
      try {
        this.logger.log(
          `[REQUEST] GET ${path} (percobaan ${attempt}/${MAX_ATTEMPTS})`,
        );
        const res = await firstValueFrom(this.httpService.get(path));
        this.logger.log(
          `[RESPONSE] GET ${path} -> ${res.status} (${Date.now() - start}ms)`,
        );
        return this.unwrap<T>(res.data);
      } catch (e) {
        const err = e as AxiosError;
        const ms = Date.now() - start;
        if (err.response) {
          this.logger.warn(
            `[RESPONSE] GET ${path} -> ${err.response.status} (${ms}ms)`,
          );
          throw err;
        }
        this.logger.warn(
          `[ERROR] GET ${path} gagal: ${err.code ?? err.message} (${ms}ms)`,
        );
        if (attempt === MAX_ATTEMPTS) throw err;
        await this.sleep(RETRY_DELAY_MS);
      }
    }
    throw new Error('unreachable');
  }

  private toHttpException(err: AxiosError): HttpException {
    const code = err.code;
    if (
      ['ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'EAI_AGAIN'].includes(
        code ?? '',
      )
    ) {
      return new HttpException(
        'User Service sedang tidak tersedia',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
      return new HttpException(
        'User Service timeout',
        HttpStatus.GATEWAY_TIMEOUT,
      );
    }
    return new HttpException(
      'Gagal berkomunikasi dengan User Service',
      HttpStatus.BAD_GATEWAY,
    );
  }

  async findUserLookup(userId: number): Promise<UserLookup | null> {
    try {
      const raw = await this.getWithRetry<UserData>(`/users/${userId}`);
      const user: UserData = {
        id: raw.id,
        name: raw.name,
        email: raw.email,
        role: raw.role,
      };
      this.cache.set(userId, { user, cachedAt: Date.now() });
      return { user, source: 'user-service' };
    } catch (e) {
      const err = e as AxiosError;

      if (err.response?.status === 404) {
        this.logger.warn(`User dengan ID ${userId} tidak ditemukan`);
        this.cache.delete(userId);
        return null;
      }

      const httpEx = this.toHttpException(err);
      const cached = this.cache.get(userId);
      const fallbackAllowed = httpEx.getStatus() !== HttpStatus.BAD_GATEWAY;
      if (
        fallbackAllowed &&
        cached &&
        Date.now() - cached.cachedAt < CACHE_TTL_MS
      ) {
        this.logger.warn(
          `[FALLBACK] User Service gagal, memakai data cache untuk user ${userId}`,
        );
        return { user: cached.user, source: 'cache' };
      }

      this.logger.error(`Error saat memanggil User Service: ${err.message}`);
      throw httpEx;
    }
  }

  async findUserById(userId: number): Promise<UserData | null> {
    const lookup = await this.findUserLookup(userId);
    return lookup ? lookup.user : null;
  }

  async validateUserExists(userId: number): Promise<boolean> {
    return (await this.findUserById(userId)) !== null;
  }

  async checkHealth(): Promise<DependencyHealth> {
    const start = Date.now();
    try {
      const res = await firstValueFrom(
        this.httpService.get('/users', {
          timeout: 2000,
          validateStatus: () => true,
        }),
      );
      const responseTimeMs = Date.now() - start;
      return res.status < 500
        ? { status: 'up', responseTimeMs }
        : { status: 'down', responseTimeMs, error: `HTTP ${res.status}` };
    } catch (e) {
      const err = e as AxiosError;
      return {
        status: 'down',
        responseTimeMs: Date.now() - start,
        error: err.code ?? err.message,
      };
    }
  }
}
