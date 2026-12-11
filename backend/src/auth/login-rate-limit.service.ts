import { HttpException, HttpStatus, Injectable } from "@nestjs/common";

/** Per-process fixed-window limiter. For multiple backend instances use Redis. */
@Injectable()
export class LoginRateLimitService {
  private readonly windows = new Map<string, { count: number; expiresAt: number }>();
  private readonly maxAttempts = 3;
  private readonly windowMs = 60_000;

  check(ip: string, username: string): void {
    const normalizedName = username.trim().toLowerCase();
    const keys = [`ip:${ip}`, `account:${normalizedName}`];
    const now = Date.now();
    // Reject without incrementing if either limit is already exhausted.
    for (const key of keys) {
      const entry = this.windows.get(key);
      if (entry && entry.expiresAt > now && entry.count >= this.maxAttempts) {
        throw new HttpException(
          "Too many login attempts. Please try again in a minute.",
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    for (const key of keys) {
      const entry = this.windows.get(key);
      if (!entry || entry.expiresAt <= now) {
        this.windows.set(key, { count: 1, expiresAt: now + this.windowMs });
      } else {
        entry.count += 1;
      }
    }
    if (this.windows.size > 10_000) {
      for (const [key, entry] of this.windows) {
        if (entry.expiresAt <= now) this.windows.delete(key);
      }
    }
  }
}
