import { UnauthorizedException } from '@nestjs/common';

export function invalidVerificationCode() {
  return new UnauthorizedException('Invalid or expired verification code.');
}
