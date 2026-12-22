import { ConfigService } from '@nestjs/config';
import { Injectable, BadRequestException, ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { UserCodeService } from '../../../common/services/user-code.service';
import { OtpService } from './otp.service';
import { OtpDispatchService } from './otp-dispatch.service';
import { SendOtpDto } from '../dto/send-otp.dto';
import { BootstrapSuperAdminDto } from '../dto/bootstrap-super-admin.dto';
import { AuditAction, OtpPurpose, RecordStatus } from '../../../generated/prisma/enums';

@Injectable()
export class AuthSignInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpService: OtpService,
    private readonly auditService: AuditService,
    private readonly userCodeService: UserCodeService,
    private readonly config: ConfigService,
    private readonly dispatch: OtpDispatchService,
  ) {}

  /**
   * Secure Super Admin Bootstrap.
   * Only allows execution if no Super Admin user exists in the database.
   */
  async bootstrapSuperAdmin(dto: BootstrapSuperAdminDto, ipAddress?: string, userAgent?: string): Promise<{ userCode: string; email: string }> {
    const bootstrap = this.config.get<string>('SLASH_ENABLE_ADMIN_BOOTSTRAP');
    if (bootstrap === 'false' || (this.config.get<string>('NODE_ENV') === 'production' && bootstrap !== 'true')) {
      throw new ForbiddenException('Super Admin bootstrap is disabled.');
    }

    const normalizedEmail = dto.email.trim().toLowerCase();
    const newUser = await this.prisma.$transaction(async tx => {
      // Serialize first-account creation with other Super Admin operations.
      const [superAdminUserType] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM user_types WHERE code = 'SUPER_ADMIN' FOR UPDATE
      `;
      if (!superAdminUserType) {
        throw new InternalServerErrorException('SUPER_ADMIN user type not found in database. Please run initial seed.');
      }

      const existingSuperAdmin = await tx.user.findFirst({
        where: { userTypeId: superAdminUserType.id, deletedAt: null },
        select: { id: true },
      });
      if (existingSuperAdmin) {
        throw new ForbiddenException('Super Admin is already initialized. Bootstrap is disabled.');
      }

      const existingEmail = await tx.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });
      if (existingEmail) {
        throw new BadRequestException('A user with this email address already exists.');
      }

      const superAdminRole = await tx.role.findUnique({
        where: { code: 'SUPER_ADMIN' },
        select: { id: true },
      });
      if (!superAdminRole) {
        throw new InternalServerErrorException('SUPER_ADMIN role not found in database. Please run initial seed.');
      }

      const userCode = await this.userCodeService.generateNextCode(
        'SUPER_ADMIN',
        tx,
      );

      const user = await tx.user.create({
        data: {
          userCode,
          userTypeId: superAdminUserType.id,
          name: dto.name,
          email: normalizedEmail,
          phone: dto.phone || null,
          status: RecordStatus.ACTIVE,
          emailVerifiedAt: null, // Must verify email before normal login
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: superAdminRole.id,
        },
      });

      return user;
    });

    // 6. Send email verification OTP
    await this.otpService.requestOtp({
      email: newUser.email,
      purpose: OtpPurpose.EMAIL_VERIFICATION,
      userId: newUser.id,
      ipAddress,
      userAgent,
    });

    // 7. Audit log creation
    await this.auditService.logAudit({
      actorUserId: newUser.id,
      action: AuditAction.CREATE,
      module: 'auth',
      entityType: 'User',
      entityId: newUser.id,
      newValues: {
        id: newUser.id,
        userCode: newUser.userCode,
        name: newUser.name,
        email: newUser.email,
        userType: 'SUPER_ADMIN',
      },
      ipAddress,
      userAgent,
    });

    await this.auditService.logActivity({
      actorUserId: newUser.id,
      action: 'BOOTSTRAP_SUPER_ADMIN',
      module: 'auth',
      entityType: 'User',
      entityId: newUser.id,
      description: `Super Admin account initialized for ${newUser.email} with code ${newUser.userCode}.`,
      ipAddress,
    });

    return {
      userCode: newUser.userCode,
      email: newUser.email,
    };
  }

  /**
   * Request OTP for login or email verification.
   * Consistent response prevents account enumeration attacks.
   */
  async sendOtp(dto: SendOtpDto, ipAddress?: string, userAgent?: string): Promise<{ message: string }> {
    await this.dispatch.enqueue({ email: dto.email.trim().toLowerCase(), purpose: dto.purpose,
      ipAddress, userAgent: userAgent?.slice(0, 500) });
    return { message: 'If your account is eligible, a verification code will be sent.' };
  }
}
