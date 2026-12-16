/**
 * Client-side daily write budget. The site Worker enforces the real limit;
 * this tracker lets the runner stop before it even asks for more work.
 */
export class BudgetTracker {
  constructor({ limit = 6000, state = null, day = null } = {}) {
    this.limit = Math.max(0, Number(limit) || 0);
    this.day = day || new Date().toISOString().slice(0, 10);
    this.writes = state && state.day === this.day ? Math.max(0, Number(state.writes) || 0) : 0;
  }

  rollover(date = new Date()) {
    const day = date.toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.writes = 0;
    }
  }

  remaining() {
    return Math.max(0, this.limit - this.writes);
  }

  /** True when the estimate fits in what is left today. */
  canWrite(estimate = 1) {
    return this.writes + Math.max(0, Number(estimate) || 0) <= this.limit;
  }

  /** Reserve an estimated number of writes. Returns false when over budget. */
  reserve(estimate = 1) {
    const n = Math.max(0, Number(estimate) || 0);
    if (!this.canWrite(n)) return false;
    this.writes += n;
    return true;
  }

  record(actual = 0) {
    this.writes += Math.max(0, Number(actual) || 0);
  }

  snapshot() {
    return { day: this.day, writes: this.writes, limit: this.limit, remaining: this.remaining() };
  }
}
