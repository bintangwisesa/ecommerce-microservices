import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { UserClientService } from '../user-client/user-client.service';

@Controller('health')
export class HealthController {
  constructor(private readonly userClient: UserClientService) {}

  @Get()
  async check() {
    const userService = await this.userClient.checkHealth();
    const body = {
      status: userService.status === 'up' ? 'ok' : 'degraded',
      service: 'product-service',
      timestamp: new Date().toISOString(),
      dependencies: { userService },
    };
    if (userService.status === 'down') {
      throw new ServiceUnavailableException(body);
    }
    return body;
  }
}