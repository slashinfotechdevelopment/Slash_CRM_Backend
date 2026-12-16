import type { Request } from 'express';

export interface JwtPayload {
  sub: string;
  email: string;
  userCode: string;
  userType: string;
  roles: string[];
  sessionId: string;
}

export interface AuthResponseData {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    userCode: string;
    name: string;
    email: string;
    userType: string;
  };
}

export type AuthenticatedRequest = Request & { user: JwtPayload };
