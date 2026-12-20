import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { UserClientModule } from '../user-client/user-client.module';

@Module({
  imports: [UserClientModule],
  controllers: [HealthController],
})
export class HealthModule {}
