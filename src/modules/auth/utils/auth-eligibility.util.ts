import { Prisma } from '../../../generated/prisma/client';
import { OtpPurpose, RecordStatus } from '../../../generated/prisma/enums';

export const activeLoginIdentity: Prisma.UserWhereInput = { status: RecordStatus.ACTIVE, deletedAt: null,
  authenticationRetiredAt: null, userType: { status: RecordStatus.ACTIVE, code: { in: ['SUPER_ADMIN', 'EMPLOYEE'] } } };

type Candidate = { status: RecordStatus; deletedAt: Date | null; authenticationRetiredAt: Date | null;
  userType: { status: RecordStatus; code: string } | null };

export function canAuthenticate<T extends Candidate>(user: T | null): user is T & { userType: NonNullable<T['userType']> } {
  return Boolean(user && user.status === RecordStatus.ACTIVE && !user.deletedAt && !user.authenticationRetiredAt &&
    user.userType?.status === RecordStatus.ACTIVE && (user.userType.code === 'SUPER_ADMIN' || user.userType.code === 'EMPLOYEE'));
}

export function resolveOtpPurpose(
  requested: OtpPurpose | undefined,
  identity: { emailVerifiedAt: Date | null } | null,
): OtpPurpose {
  return requested ?? (identity && !identity.emailVerifiedAt ? OtpPurpose.EMAIL_VERIFICATION : OtpPurpose.LOGIN);
}
