// One-time pairing codes (plan C6). The board asks for a code via /internal/pair-code and shows
// it (6 digits) plus a QR with a 128-bit nonce. Either one, used once within 10 minutes, buys a
// 256-bit token.
//
// Brute force: failures are counted globally (on a LAN, IP addresses are cheap). After 5
// failures within a minute, every attempt is refused for a minute, and a code is burned after
// 10 wrong guesses in total. Worst case an attacker gets 10 guesses at 1:1,000,000.
import {randomBytes, randomInt, timingSafeEqual} from 'node:crypto';
import {LIMITS, type PairCodeResponse} from '@luach/contract';

interface ActiveCode {
  code: string;
  nonce: string;
  expiresAt: number;
  failures: number;
}

export type PairResult = {ok: true} | {ok: false; code: 'PAIR_INVALID'} | {ok: false; code: 'PAIR_RATE_LIMIT'; retryAfterSec: number};

export class Pairing {
  private active: ActiveCode | null = null;
  private failures: number[] = [];
  private lockedUntil = 0;

  constructor(private readonly clock: () => number) {}

  issue(): PairCodeResponse {
    const now = this.clock();
    this.active = {
      code: String(randomInt(0, 1_000_000)).padStart(6, '0'),
      nonce: randomBytes(16).toString('base64url'),
      expiresAt: now + LIMITS.pairCodeTtlMs,
      failures: 0,
    };
    return {code: this.active.code, nonce: this.active.nonce, expiresAt: new Date(this.active.expiresAt).toISOString()};
  }

  /** Checks and consumes the code. The caller mints the token only on {ok: true}. */
  redeem(attempt: {code?: string | undefined; nonce?: string | undefined}): PairResult {
    const now = this.clock();
    if (now < this.lockedUntil) {
      return {ok: false, code: 'PAIR_RATE_LIMIT', retryAfterSec: Math.ceil((this.lockedUntil - now) / 1000)};
    }
    const a = this.active;
    const match = a !== null && now < a.expiresAt && (
      (attempt.code !== undefined && safeEqual(attempt.code, a.code))
      || (attempt.nonce !== undefined && safeEqual(attempt.nonce, a.nonce)));
    if (match) {
      this.active = null; // single use
      return {ok: true};
    }
    this.failures = this.failures.filter((t) => now - t < LIMITS.pairWindowMs);
    this.failures.push(now);
    if (a) {
      a.failures++;
      if (a.failures >= LIMITS.pairMaxFailuresPerCode || now >= a.expiresAt) this.active = null;
    }
    if (this.failures.length >= LIMITS.pairMaxFailuresPerWindow) {
      this.lockedUntil = now + LIMITS.pairLockoutMs;
      this.failures = [];
    }
    return {ok: false, code: 'PAIR_INVALID'};
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
