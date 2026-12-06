import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { LocalStrategy } from './strategies/local.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { VerificationCode } from './verification-code.entity';
import { RefreshToken } from './refresh-token.entity';
import { SmsService, MockSmsService } from './sms.service';
import { FarapayamakSmsService } from './farapayamak.sms.service';
import { jwtConfig } from '../../config/jwt.config';

@Module({
  imports: [
    UsersModule,
    PermissionsModule,
    PassportModule,
    TypeOrmModule.forFeature([VerificationCode, RefreshToken]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: jwtConfig,
      inject: [ConfigService],
    }),
  ],
  providers: [
    AuthService,
    LocalStrategy,
    JwtStrategy,
    {
      provide: SmsService,
      useFactory: (config: ConfigService) => {
        const provider = config
          .get<string>('SMS_PROVIDER')
          ?.trim()
          .toLowerCase();
        const hasFaraPayamakCredentials = Boolean(
          config.get<string>('FARAPAYAMAK_USERNAME')?.trim() &&
          config.get<string>('FARAPAYAMAK_PASSWORD')?.trim(),
        );

        // `farapayamak` always wins; when no provider is chosen explicitly,
        // configured credentials are enough to use the real SMS gateway.
        if (
          provider === 'farapayamak' ||
          (!provider && hasFaraPayamakCredentials)
        ) {
          return new FarapayamakSmsService(config);
        }

        return new MockSmsService();
      },
      inject: [ConfigService],
    },
  ],
  controllers: [AuthController],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
