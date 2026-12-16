/**
 * Deadlock and transaction lock conflict retry helper.
 * Handles MySQL error 1213 (Deadlock found) and 1205 (Lock wait timeout exceeded).
 */
export async function withDeadlockRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 50,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: any) {
      attempt++;
      const isDeadlockOrTimeout =
        err?.code === 'P2034' ||
        err?.meta?.code === '1213' ||
        err?.meta?.code === '1205' ||
        err?.message?.includes('Deadlock') ||
        err?.message?.includes('Lock wait timeout') ||
        (typeof err?.code === 'string' && err.code.includes('1213'));

      if (isDeadlockOrTimeout && attempt <= maxRetries) {
        const jitter = Math.floor(Math.random() * 50);
        await new Promise((resolve) =>
          setTimeout(resolve, baseDelayMs * attempt + jitter),
        );
        continue;
      }
      throw err;
    }
  }
}
