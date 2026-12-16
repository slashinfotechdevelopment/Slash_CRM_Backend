import { BadRequestException } from '@nestjs/common';
import { CreateCorrectionRequestDto } from '../dto/create-correction-request.dto';

export function correctionTimestamps(dto: Pick<CreateCorrectionRequestDto, 'requestedCheckInAt' | 'requestedCheckOutAt'>) {
  const reqIn = dto.requestedCheckInAt ? new Date(dto.requestedCheckInAt) : null;
  const reqOut = dto.requestedCheckOutAt ? new Date(dto.requestedCheckOutAt) : null;

  if (reqIn && isNaN(reqIn.getTime())) {
    throw new BadRequestException('Invalid requestedCheckInAt timestamp format.');
  }
  if (reqOut && isNaN(reqOut.getTime())) {
    throw new BadRequestException('Invalid requestedCheckOutAt timestamp format.');
  }
  if (reqIn && reqOut && reqIn.getTime() >= reqOut.getTime()) {
    throw new BadRequestException(
      'requestedCheckInAt must be strictly before requestedCheckOutAt.',
    );
  }
  return { reqIn, reqOut };
}
