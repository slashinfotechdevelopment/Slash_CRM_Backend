import { Throttle } from '@nestjs/throttler';
import { authRoutes, sendOtpThrottle } from '../routes/auth.routes';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthSignInService } from '../services/auth-sign-in.service';
import { AuthSessionService } from '../services/auth-session.service';
import { AuthProfileService } from '../services/auth-profile.service';
import { SendOtpDto } from '../dto/send-otp.dto';
import { VerifyOtpDto } from '../dto/verify-otp.dto';
import { BootstrapSuperAdminDto } from '../dto/bootstrap-super-admin.dto';
import { RefreshTokenDto } from '../dto/refresh-token.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Public } from '../decorators/public.decorator';
import type { JwtPayload } from '../types/auth-session.types';

@ApiTags('Authentication')
@Controller(authRoutes.prefix)
export class AuthController {
  constructor(
    private readonly authSignInService: AuthSignInService,
    private readonly authSessionService: AuthSessionService,
    private readonly authProfileService: AuthProfileService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post(authRoutes.bootstrapSuperAdminPath)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'One-time initial bootstrap to create the system Super Admin',
    description:
      'Creates the initial Super Admin account and sends an email verification code. This endpoint is permanently disabled after the first Super Admin is created.',
  })
  @ApiResponse({
    status: 201,
    description: 'Super Admin initialized successfully. Verification OTP sent.',
  })
  @ApiResponse({
    status: 403,
    description: 'Super Admin already initialized.',
  })
  async bootstrapSuperAdmin(
    @Body() dto: BootstrapSuperAdminDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const data = await this.authSignInService.bootstrapSuperAdmin(
      dto,
      ip,
      userAgent,
    );
    return {
      success: true,
      message:
        'Super Admin initialized successfully. A verification code has been sent to your email. Please verify your email to complete setup.',
      data,
    };
  }

  @Public()
  @Throttle(sendOtpThrottle)
  @Post(authRoutes.sendOtpPath)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request a 6-digit OTP for login or email verification',
    description:
      'Generates a single-use 6-digit OTP and delivers it via Hostinger SMTP. Enforces 60-second resend cooldown.',
  })
  @ApiResponse({
    status: 200,
    description: 'OTP dispatched successfully.',
  })
  @ApiResponse({
    status: 429,
    description: 'Resend cooldown active.',
  })
  async sendOtp(
    @Body() dto: SendOtpDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const result = await this.authSignInService.sendOtp(dto, ip, userAgent);
    return {
      success: true,
      message: result.message,
    };
  }

  @Public()
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @Post(authRoutes.verifyOtpPath)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify 6-digit OTP and issue JWT access token and refresh token',
    description:
      'Validates OTP with max 5 attempts limit and constant-time comparison. Upon success, creates a session and returns auth tokens.',
  })
  @ApiResponse({
    status: 200,
    description: 'OTP verified successfully. Tokens issued.',
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid or expired OTP code.',
  })
  async verifyOtp(
    @Body() dto: VerifyOtpDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const data = await this.authSessionService.verifyOtp(dto, ip, userAgent);
    return {
      success: true,
      message: 'Authentication successful.',
      data,
    };
  }

  @Public()
  @Post(authRoutes.refreshPath)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate refresh token and issue new access token',
    description:
      'Validates active refresh token session and rotates the token safely.',
  })
  @ApiResponse({
    status: 200,
    description: 'Tokens rotated successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid or expired refresh token.',
  })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const data = await this.authSessionService.refreshTokens(dto, ip, userAgent);
    return {
      success: true,
      message: 'Tokens rotated successfully.',
      data,
    };
  }

  @Post(authRoutes.logoutPath)
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Logout current session',
    description: 'Revokes the current active session in database.',
  })
  @ApiResponse({
    status: 200,
    description: 'Current session revoked successfully.',
  })
  async logout(
    @CurrentUser() user: JwtPayload,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const result = await this.authSessionService.logout(
      user.sub,
      user.sessionId,
      ip,
      userAgent,
    );
    return {
      success: true,
      message: result.message,
    };
  }

  @Post(authRoutes.logoutAllPath)
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Logout from all devices',
    description: 'Revokes all active sessions for the authenticated user.',
  })
  @ApiResponse({
    status: 200,
    description: 'All user sessions revoked successfully.',
  })
  async logoutAll(
    @CurrentUser() user: JwtPayload,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const result = await this.authSessionService.logoutAll(user.sub, ip, userAgent);
    return {
      success: true,
      message: result.message,
    };
  }

  @Get(authRoutes.getMePath)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Get current authenticated user profile and permissions',
    description:
      'Fetches the user details, assigned roles, and effective permission keys.',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile retrieved successfully.',
  })
  async getMe(@CurrentUser() user: JwtPayload) {
    const data = await this.authProfileService.getMe(user.sub);
    return {
      success: true,
      message: 'Profile retrieved successfully.',
      data,
    };
  }
}

