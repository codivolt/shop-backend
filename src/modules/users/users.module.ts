import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { User } from './users.entity';
import { ReferralTier } from './referral-tier.entity';
import { RefreshToken } from '../auth/refresh-token.entity';
import { VerificationCode } from '../auth/verification-code.entity';
import { AddressesModule } from '../addresses/addresses.module';
import { Store } from '../stores/store.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      ReferralTier,
      RefreshToken,
      VerificationCode,
      Store,
    ]),
    AddressesModule,
  ],
  providers: [UsersService],
  controllers: [UsersController],
  exports: [UsersService],
})
export class UsersModule {}
