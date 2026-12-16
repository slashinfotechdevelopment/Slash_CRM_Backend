import type { ThrottlerStorage } from '@nestjs/throttler';
import { performance } from 'node:perf_hooks';

type Counter = { expirations: number[]; first: number; blockedUntil: number };

export class BoundedThrottleStorage implements ThrottlerStorage {
  private readonly counters = new Map<string, Counter>();
  private sweepAt = 0;

  constructor(private readonly capacity = 65_536, private readonly clock = () => performance.now()) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number) {
    const now = this.clock();
    if (now >= this.sweepAt) {
      for (const [entry, counter] of this.counters) {
        if (counter.blockedUntil <= now && (counter.expirations.at(-1) ?? 0) <= now) this.counters.delete(entry);
      }
      this.sweepAt = now + 10_000;
    }

    let counter = this.counters.get(key);
    if (!counter) {
      if (this.counters.size >= this.capacity) {
        return { totalHits: limit, timeToExpire: 10, isBlocked: true, timeToBlockExpire: 10 };
      }
      counter = { expirations: [], first: 0, blockedUntil: 0 };
      this.counters.set(key, counter);
    }

    let denied = counter.blockedUntil > now;
    if (!denied) {
      while (counter.first < counter.expirations.length && counter.expirations[counter.first] <= now) counter.first++;
      if (counter.first > 0 && counter.first * 2 >= counter.expirations.length) {
        counter.expirations = counter.expirations.slice(counter.first);
        counter.first = 0;
      }
      denied = counter.expirations.length - counter.first >= limit;
      if (denied) {
        if (blockDuration > 0) counter.blockedUntil = now + blockDuration;
      } else {
        counter.expirations.push(now + ttl);
      }
    }

    const hits = counter.expirations.length - counter.first;
    const firstExpiry = Math.max(1, Math.ceil(((counter.expirations[counter.first] ?? now) - now) / 1000));
    const cooldown = Math.max(0, Math.ceil((counter.blockedUntil - now) / 1000));
    return {
      totalHits: hits + Number(denied),
      timeToExpire: firstExpiry,
      isBlocked: denied,
      timeToBlockExpire: denied ? cooldown || firstExpiry : 0,
    };
  }
}
