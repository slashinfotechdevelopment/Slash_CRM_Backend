import * as crypto from 'crypto';

/**
   * Hashes a raw refresh token using SHA-256 before storage.
   * Plain tokens are never stored in the database.
   */
export function hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

/**
   * Generates a cryptographically strong random refresh token string.
   */
export function generateRawRefreshToken(): string {
    return crypto.randomBytes(40).toString('hex');
  }
