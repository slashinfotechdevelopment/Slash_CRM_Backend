import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsNotEmpty, IsOptional } from 'class-validator';
import { OtpPurpose } from '../../../generated/prisma/enums';

export class SendOtpDto {
  @ApiProperty({
    description: 'User email address',
    example: 'admin@slashinfotech.com',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @IsNotEmpty({ message: 'Email is required' })
  email!: string;

  @ApiPropertyOptional({
    enum: OtpPurpose,
    description: 'Omit to use the OTP purpose appropriate for the current sign-in.',
  })
  @IsOptional()
  @IsEnum(OtpPurpose, {
    message: 'Purpose must be either LOGIN or EMAIL_VERIFICATION',
  })
  purpose?: OtpPurpose;
}

