import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './controllers/auth.controller';
import { AuthSignInService } from './services/auth-sign-in.service';
import { AuthSessionService } from './services/auth-session.service';
import { AuthProfileService } from './services/auth-profile.service';
import { OtpService } from './services/otp.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { DatabaseModule } from '../../database/database.module';
import { EmailModule } from '../../common/email/email.module';
import { AuditModule } from '../../common/audit/audit.module';
import { CommonServicesModule } from '../../common/services/common-services.module';
import { TaskTimerAutoPauseModule } from '../tasks/task-timer-auto-pause.module';
import { authenticationSecrets } from './utils/auth-secret.util';
import { OtpDispatchService } from './services/otp-dispatch.service';
import { OtpDispatchRepository } from './repositories/otp-dispatch.repository';

@Module({
  imports: [
    DatabaseModule,
    EmailModule,
    AuditModule,
    CommonServicesModule,
    TaskTimerAutoPauseModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: authenticationSecrets(configService).jwt,
        signOptions: { expiresIn: '24h' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthSignInService, AuthSessionService, AuthProfileService, OtpService, OtpDispatchService,
    OtpDispatchRepository, JwtAuthGuard],
  exports: [AuthSignInService, AuthSessionService, AuthProfileService, OtpService, JwtAuthGuard, JwtModule],
})
export class AuthModule {}

