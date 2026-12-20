import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { UserClientService } from './user-client.service';

@Module({
  imports: [
    HttpModule.register({
      timeout: Number(process.env.USER_SERVICE_TIMEOUT ?? 5000),
      maxRedirects: 5,
      baseURL: process.env.USER_SERVICE_URL ?? 'http://localhost:3001',
    }),
  ],
  providers: [UserClientService],
  exports: [UserClientService],
})
export class UserClientModule {}
