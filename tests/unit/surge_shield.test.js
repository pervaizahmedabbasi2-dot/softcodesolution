import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Argon2ConcurrencyGuard,
  AuthSurgeShield,
  BoundedMap,
  SurgeBusyError
} from '../../backend/auth_security/surge_shield.js';

test('BoundedMap caps tracked IP/nonce entries under spoofed-IP floods', () => {
  const map = new BoundedMap(100);
  for (let i = 0; i < 500; i++) {
    map.set(`10.0.${Math.floor(i / 255)}.${i % 255}`, i);
  }
  assert.equal(map.size, 100);
  assert.equal(map.has('10.0.0.0'), false, 'Oldest entries must be evicted');
  assert.equal(map.has('10.0.1.244'), true, 'Newest entries must remain tracked');
});

test('Argon2ConcurrencyGuard bounds active slots, queues bursts, and sheds excess requests with 429', async () => {
  const guard = new Argon2ConcurrencyGuard({ maxConcurrent: 2, maxQueue: 2, queueTimeoutMs: 2000 });
  let peakActive = 0;

  const holdSlot = () =>
    guard.run(async () => {
      peakActive = Math.max(peakActive, guard.active);
      await new Promise((r) => setTimeout(r, 60));
      return 'ok';
    });

  // 2 active + 2 queued succeed; 5th & 6th must immediately shed with AUTH_SURGE_BUSY (429)
  const results = await Promise.allSettled([
    holdSlot(),
    holdSlot(),
    holdSlot(),
    holdSlot(),
    holdSlot(),
    holdSlot()
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');

  assert.equal(peakActive, 2, 'Never exceed maxConcurrent Argon2 slots');
  assert.equal(fulfilled.length, 4, 'Active + queued slots must complete');
  assert.equal(rejected.length, 2, 'Overflow beyond maxQueue must shed immediately');
  for (const r of rejected) {
    assert.ok(r.reason instanceof SurgeBusyError);
    assert.equal(r.reason.status, 429);
    assert.equal(r.reason.code, 'AUTH_SURGE_BUSY');
  }
});

test('AuthSurgeShield tracks global hits in O(1) ring buffer and activates PoW mode on surge', () => {
  let fakeNowMs = 1000000;
  const shield = new AuthSurgeShield({ windowSeconds: 10, surgeThreshold: 5, nowFn: () => fakeNowMs });

  assert.equal(shield.isSurgeActive(), false);
  for (let i = 0; i < 4; i++) shield.recordHit();
  assert.equal(shield.isSurgeActive(), false);

  shield.recordHit(); // 5th hit in 10s window
  assert.equal(shield.isSurgeActive(), true);

  // After window expires, surge automatically clears
  fakeNowMs += 11000;
  assert.equal(shield.getWindowCount(), 0);
  assert.equal(shield.isSurgeActive(), false);
});
