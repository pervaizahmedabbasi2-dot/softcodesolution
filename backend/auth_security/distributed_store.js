import { BoundedMap } from './surge_shield.js';

/**
 * Shared Redis (Upstash REST) security store with automatic BoundedMap fallback.
 * Enables cross-replica single-use anti-replay nonces and shared IP rate-limits
 * when running multiple auto-scaled server instances behind Cloudflare or Cloud Armor.
 *
 * Zero extra npm packages required; uses strict timeout so an external Redis outage
 * never hangs authentication requests.
 */
export class DistributedSecurityStore {
  constructor(options = {}) {
    this.redisUrl = String(options.redisUrl ?? process.env.UPSTASH_REDIS_REST_URL ?? '').trim().replace(/\/+$/, '');
    this.redisToken = String(options.redisToken ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? '').trim();
    this.timeoutMs = Math.max(150, Number(options.timeoutMs) || 700);
    this.keyPrefix = String(options.keyPrefix || 'scs:sec').replace(/:+$/, '');

    this.localNonces = new BoundedMap(options.maxLocalNonces || 100000);
    this.localRate = new BoundedMap(options.maxLocalRates || 50000);
    this.fetchFn = options.fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

    // Periodic local pruning so idle memory stays tiny
    this._pruneTimer = setInterval(() => this.pruneLocal(), 60000);
    if (typeof this._pruneTimer.unref === 'function') {
      this._pruneTimer.unref();
    }
  }

  isDistributedEnabled() {
    return Boolean(this.redisUrl && this.redisToken && this.fetchFn);
  }

  pruneLocal(now = Date.now()) {
    for (const [nonce, exp] of Array.from(this.localNonces.entries())) {
      if (exp < now) this.localNonces.delete(nonce);
    }
    for (const [key, hits] of Array.from(this.localRate.entries())) {
      const recent = hits.filter((ts) => ts > now - 60000);
      if (recent.length === 0) this.localRate.delete(key);
      else if (recent.length !== hits.length) this.localRate.set(key, recent);
    }
  }

  async _redisCommand(commandArgs) {
    if (!this.isDistributedEnabled()) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const resp = await this.fetchFn(this.redisUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.redisToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(commandArgs),
        signal: controller.signal
      });
      if (!resp.ok) return null;
      const data = await resp.json().catch(() => null);
      if (!data || data.error) return null;
      return data.result;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async _redisPipeline(commands) {
    if (!this.isDistributedEnabled()) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const resp = await this.fetchFn(`${this.redisUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.redisToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(commands),
        signal: controller.signal
      });
      if (!resp.ok) return null;
      const data = await resp.json().catch(() => null);
      if (!Array.isArray(data)) return null;
      return data;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Atomically claims a challenge nonce once across all replicas.
   * Returns true if fresh & claimed, false if already used (replay attack).
   */
  async consumeNonceOnce(nonce, ttlMs) {
    const cleanNonce = String(nonce || '').trim();
    if (!cleanNonce) return false;
    const now = Date.now();
    const existingExp = this.localNonces.get(cleanNonce);
    if (existingExp && existingExp >= now) {
      return false;
    }

    if (this.isDistributedEnabled()) {
      const redisKey = `${this.keyPrefix}:nonce:${cleanNonce}`;
      const result = await this._redisCommand(['SET', redisKey, '1', 'PX', String(Math.max(1000, ttlMs)), 'NX']);
      if (result === null) {
        // Either already exists in Redis OR Redis timed out; check GET quickly only if needed
        // Upstash returns { result: null } when NX fails (duplicate nonce) and our helper returns null on network error.
        // Distinguish via explicit check using NX with pipeline:
        const verify = await this._redisCommand(['EXISTS', redisKey]);
        if (verify === 1) {
          this.localNonces.set(cleanNonce, now + ttlMs);
          return false;
        }
        // Network error fallback -> enforce locally
      } else if (result === 'OK') {
        this.localNonces.set(cleanNonce, now + ttlMs);
        return true;
      }
    }

    this.localNonces.set(cleanNonce, now + ttlMs);
    return true;
  }

  /**
   * Checks whether a nonce is already used without consuming it (fast local check).
   */
  hasLocalNonce(nonce) {
    const exp = this.localNonces.get(String(nonce || ''));
    return Boolean(exp && exp >= Date.now());
  }

  /**
   * Sliding/fixed-window rate limit counter shared across all replicas when Redis is configured.
   */
  async checkRateLimit(bucket, ip, maxPerWindow, windowSec = 60) {
    const safeBucket = String(bucket || 'auth').replace(/[^a-z0-9_-]/gi, '');
    const safeIp = String(ip || '127.0.0.1').slice(0, 64);
    const localKey = `${safeBucket}:${safeIp}`;

    if (this.isDistributedEnabled()) {
      const slot = Math.floor(Date.now() / (windowSec * 1000));
      const redisKey = `${this.keyPrefix}:rl:${safeBucket}:${safeIp}:${slot}`;
      const piped = await this._redisPipeline([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, String(windowSec + 5)]
      ]);
      const count = Number(piped?.[0]?.result);
      if (Number.isFinite(count) && count > 0) {
        return {
          allowed: count <= maxPerWindow,
          count,
          source: 'redis'
        };
      }
    }

    const now = Date.now();
    const cutoff = now - windowSec * 1000;
    const recent = (this.localRate.get(localKey) || []).filter((ts) => ts > cutoff);
    if (recent.length >= maxPerWindow) {
      return { allowed: false, count: recent.length, source: 'memory' };
    }
    recent.push(now);
    this.localRate.set(localKey, recent);
    return { allowed: true, count: recent.length, source: 'memory' };
  }

  /**
   * Optional Cloudflare Turnstile server-side verification when TURNSTILE_SECRET_KEY is configured.
   */
  async verifyTurnstileToken(token, remoteIp) {
    const secret = String(process.env.TURNSTILE_SECRET_KEY || '').trim();
    if (!secret) return { ok: true, skipped: true };
    if (!token || !this.fetchFn) {
      return { ok: false, code: 'TURNSTILE_REQUIRED', message: 'Edge bot verification token missing. Please retry.' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const resp = await this.fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret,
          response: String(token),
          remoteip: String(remoteIp || '')
        }),
        signal: controller.signal
      });
      const data = await resp.json().catch(() => null);
      if (data?.success) return { ok: true, skipped: false };
      return { ok: false, code: 'TURNSTILE_FAILED', message: 'Edge human verification failed. Please retry.' };
    } catch {
      // Fail-open to local PoW + HMAC + Argon2id guard only if Turnstile upstream times out
      return { ok: true, skipped: true, fallback: true };
    } finally {
      clearTimeout(timer);
    }
  }
}
