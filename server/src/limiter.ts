/**
 * Counts attempts per key inside a time window, in memory. A restart clears it and a second
 * server would count separately, so move to Redis or Postgres before running more than one.
 */
export class AttemptLimiter {
  private counts = new Map<string, { n: number; until: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Counts this attempt first, then answers. Returns false once the key is over its limit. */
  hit(key: string): boolean {
    const now = Date.now();
    if (this.counts.size > 10_000) this.sweep(now);
    const entry = this.counts.get(key);
    if (!entry || now > entry.until) {
      this.counts.set(key, { n: 1, until: now + this.windowMs });
      return true;
    }
    entry.n += 1;
    return entry.n <= this.max;
  }

  reset(key: string) {
    this.counts.delete(key);
  }

  private sweep(now: number) {
    for (const [key, entry] of this.counts) if (now > entry.until) this.counts.delete(key);
  }
}
