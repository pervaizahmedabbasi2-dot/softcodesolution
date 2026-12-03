import os from 'os';

export class SurgeBusyError extends Error {
  constructor(code = 'AUTH_SURGE_BUSY', status = 429, message = 'Authentication surge shield active. Please retry shortly.') {
    super(message);
    this.name = 'SurgeBusyError';
    this.code = code;
    this.status = status;
  }
}

/**
 * BoundedMap caps memory usage under spoofed-IP or nonce-flood DDoS attacks.
 * Oldest entries (FIFO insertion order) are evicted in O(1) when maxSize is reached.
 */
export class BoundedMap extends Map {
  constructor(maxSize = 50000) {
    super();
    this.maxSize = Math.max(100, Number(maxSize) || 50000);
  }

  set(key, value) {
    if (this.has(key)) {
      this.delete(key);
    } else if (this.size >= this.maxSize) {
      const oldestKey = this.keys().next().value;
      if (oldestKey !== undefined) {
        this.delete(oldestKey);
      }
    }
    return super.set(key, value);
  }
}

/**
 * Argon2ConcurrencyGuard bounds simultaneous 256MB Argon2id operations so
 * even a massive login/unlock flood can never trigger an Out-Of-Memory crash.
 * Excess bursts are queued briefly up to maxQueue and shed in <1ms with 429.
 */
export class Argon2ConcurrencyGuard {
  constructor(options = {}) {
    const totalMemMb = Math.floor(os.totalmem() / (1024 * 1024));
    const memPerOpMb = Math.max(16, Math.round((Number(process.env.ARGON2_MEMORY_KB) || 262144) / 1024));
    const safeAutoLimit = Math.max(2, Math.min(8, Math.floor((totalMemMb * 0.55) / memPerOpMb)));

    this.maxConcurrent = Math.max(1, Number(options.maxConcurrent ?? process.env.ARGON2_MAX_CONCURRENT) || safeAutoLimit);
    this.maxQueue = Math.max(1, Number(options.maxQueue ?? process.env.ARGON2_MAX_QUEUE) || 64);
    this.queueTimeoutMs = Math.max(500, Number(options.queueTimeoutMs ?? process.env.ARGON2_QUEUE_TIMEOUT_MS) || 8000);
    this.active = 0;
    this.queue = [];
    this.totalExecuted = 0;
    this.totalShed = 0;
  }

  async run(fn) {
    if (this.active < this.maxConcurrent) {
      return this._execute(fn);
    }

    if (this.queue.length >= this.maxQueue) {
      this.totalShed += 1;
      throw new SurgeBusyError(
        'AUTH_SURGE_BUSY',
        429,
        'Authentication server is absorbing high traffic. Please retry in a few seconds.'
      );
    }

    await new Promise((resolve, reject) => {
      const entry = {
        resolve,
        reject,
        settled: false,
        timer: null
      };

      entry.timer = setTimeout(() => {
        if (entry.settled) return;
        entry.settled = true;
        const idx = this.queue.indexOf(entry);
        if (idx !== -1) this.queue.splice(idx, 1);
        this.totalShed += 1;
        reject(new SurgeBusyError('AUTH_QUEUE_TIMEOUT', 503, 'Authentication queue timeout under heavy load. Please retry.'));
      }, this.queueTimeoutMs);

      if (typeof entry.timer.unref === 'function') {
        entry.timer.unref();
      }

      this.queue.push(entry);
    });

    return this._execute(fn);
  }

  async _execute(fn) {
    this.active += 1;
    this.totalExecuted += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      while (this.queue.length > 0) {
        const next = this.queue.shift();
        if (next && !next.settled) {
          next.settled = true;
          clearTimeout(next.timer);
          next.resolve();
          break;
        }
      }
    }
  }

  getStats() {
    return {
      active: this.active,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
      maxQueue: this.maxQueue,
      totalExecuted: this.totalExecuted,
      totalShed: this.totalShed
    };
  }
}

/**
 * O(1) fixed-memory circular ring buffer tracking global auth requests/sec across ALL IPs.
 * When global surge exceeds threshold, requires single-use Proof-of-Work before Argon2id runs.
 */
export class AuthSurgeShield {
  constructor(options = {}) {
    this.windowSeconds = Math.max(2, Number(options.windowSeconds) || 10);
    this.surgeThreshold = Math.max(5, Number(options.surgeThreshold ?? process.env.SCS_AUTH_SURGE_THRESHOLD) || 60);
    this.buckets = new Uint32Array(this.windowSeconds);
    this.bucketStamps = new Int32Array(this.windowSeconds);
    this.nowFn = options.nowFn || (() => Date.now());
  }

  recordHit() {
    const sec = Math.floor(this.nowFn() / 1000);
    const idx = sec % this.windowSeconds;
    if (this.bucketStamps[idx] !== sec) {
      this.bucketStamps[idx] = sec;
      this.buckets[idx] = 0;
    }
    this.buckets[idx] += 1;
    return this.getWindowCount(sec);
  }

  getWindowCount(currentSec = Math.floor(this.nowFn() / 1000)) {
    let total = 0;
    const minSec = currentSec - this.windowSeconds + 1;
    for (let i = 0; i < this.windowSeconds; i++) {
      if (this.bucketStamps[i] >= minSec && this.bucketStamps[i] <= currentSec) {
        total += this.buckets[i];
      }
    }
    return total;
  }

  isSurgeActive() {
    if (process.env.SCS_REQUIRE_BOT_DEFENSE === 'true') return true;
    return this.getWindowCount() >= this.surgeThreshold;
  }
}

export const sharedArgon2Guard = new Argon2ConcurrencyGuard();
