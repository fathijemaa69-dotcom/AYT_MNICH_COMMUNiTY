import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  canTransitionStatus,
  getEffectivePlanCode,
  getStripeMode,
  isStripeConfigured,
  VALID_TRANSITIONS,
  verifyStripeSignature,
  type SubscriptionStatus,
} from '../src/server/part11-routes.ts';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function runTest(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, passed: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, error: message });
    console.error(`FAIL  ${name}: ${message}`);
  }
}

function buildStripeSig(payload: string, secret: string, timestamp: number): string {
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`, 'utf8')
    .digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

// 1. Subscription state machine tests
runTest('State machine defines all 8 expected statuses', () => {
  const expected: SubscriptionStatus[] = [
    'FREE',
    'TRIALING',
    'ACTIVE',
    'PAST_DUE',
    'CANCELLED',
    'EXPIRED',
    'SUSPENDED',
    'PAYMENT_FAILED',
  ];
  assert.deepEqual(Object.keys(VALID_TRANSITIONS).sort(), [...expected].sort());
});

runTest('State machine allows valid transitions', () => {
  assert.equal(canTransitionStatus('FREE', 'TRIALING'), true);
  assert.equal(canTransitionStatus('FREE', 'ACTIVE'), true);
  assert.equal(canTransitionStatus('TRIALING', 'ACTIVE'), true);
  assert.equal(canTransitionStatus('TRIALING', 'CANCELLED'), true);
  assert.equal(canTransitionStatus('ACTIVE', 'PAST_DUE'), true);
  assert.equal(canTransitionStatus('ACTIVE', 'CANCELLED'), true);
  assert.equal(canTransitionStatus('ACTIVE', 'SUSPENDED'), true);
  assert.equal(canTransitionStatus('PAST_DUE', 'ACTIVE'), true);
  assert.equal(canTransitionStatus('PAST_DUE', 'PAYMENT_FAILED'), true);
  assert.equal(canTransitionStatus('CANCELLED', 'ACTIVE'), true);
  assert.equal(canTransitionStatus('CANCELLED', 'EXPIRED'), true);
  assert.equal(canTransitionStatus('EXPIRED', 'FREE'), true);
  assert.equal(canTransitionStatus('SUSPENDED', 'ACTIVE'), true);
  assert.equal(canTransitionStatus('PAYMENT_FAILED', 'FREE'), true);
});

runTest('State machine rejects invalid or unknown transitions', () => {
  assert.equal(canTransitionStatus('FREE', 'CANCELLED'), false);
  assert.equal(canTransitionStatus('FREE', 'EXPIRED'), false);
  assert.equal(canTransitionStatus('FREE', 'PAST_DUE'), false);
  assert.equal(canTransitionStatus('TRIALING', 'FREE'), false);
  assert.equal(canTransitionStatus('ACTIVE', 'TRIALING'), false);
  assert.equal(canTransitionStatus('ACTIVE', 'FREE'), false);
  assert.equal(canTransitionStatus('EXPIRED', 'CANCELLED'), false);
  assert.equal(canTransitionStatus('SUSPENDED', 'PAST_DUE'), false);
  assert.equal(canTransitionStatus('UNKNOWN', 'ACTIVE'), false);
  assert.equal(canTransitionStatus('ACTIVE', 'NON_EXISTENT'), false);
});

// 2. Stripe HMAC-SHA256 webhook signature verification tests
const TEST_SECRET = 'whsec_test_unit_verification_secret_123';
const SAMPLE_PAYLOAD = JSON.stringify({ id: 'evt_test_001', type: 'invoice.paid' });

runTest('Webhook verifier accepts valid HMAC-SHA256 signature (string & Buffer)', () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = buildStripeSig(SAMPLE_PAYLOAD, TEST_SECRET, nowSec);
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, header, TEST_SECRET).ok, true);
  assert.equal(verifyStripeSignature(Buffer.from(SAMPLE_PAYLOAD, 'utf8'), header, TEST_SECRET).ok, true);
});

runTest('Webhook verifier accepts rotated multi-v1 header when one matches', () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const validSig = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(`${nowSec}.${SAMPLE_PAYLOAD}`, 'utf8')
    .digest('hex');
  const badSig = '0'.repeat(64);
  const header = `t=${nowSec},v1=${badSig},v1=${validSig}`;
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, header, TEST_SECRET).ok, true);
});

runTest('Webhook verifier rejects tampered payload', () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = buildStripeSig(SAMPLE_PAYLOAD, TEST_SECRET, nowSec);
  const tampered = SAMPLE_PAYLOAD.replace('invoice.paid', 'invoice.voided');
  const res = verifyStripeSignature(tampered, header, TEST_SECRET);
  assert.equal(res.ok, false);
});

runTest('Webhook verifier rejects wrong secret', () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = buildStripeSig(SAMPLE_PAYLOAD, TEST_SECRET, nowSec);
  const res = verifyStripeSignature(SAMPLE_PAYLOAD, header, 'whsec_wrong_secret');
  assert.equal(res.ok, false);
});

runTest('Webhook verifier rejects stale timestamp outside tolerance window', () => {
  const staleSec = Math.floor(Date.now() / 1000) - 600;
  const header = buildStripeSig(SAMPLE_PAYLOAD, TEST_SECRET, staleSec);
  const res = verifyStripeSignature(SAMPLE_PAYLOAD, header, TEST_SECRET, 300);
  assert.equal(res.ok, false);
});

runTest('Webhook verifier rejects missing or malformed header / secret', () => {
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, undefined, TEST_SECRET).ok, false);
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, '', TEST_SECRET).ok, false);
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, 'invalid_header', TEST_SECRET).ok, false);
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, 't=abc,v1=deadbeef', TEST_SECRET).ok, false);
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, 't=1234567890', TEST_SECRET).ok, false);
  assert.equal(verifyStripeSignature(SAMPLE_PAYLOAD, buildStripeSig(SAMPLE_PAYLOAD, TEST_SECRET, Math.floor(Date.now() / 1000)), '').ok, false);
});

// 3. Benefits engine getEffectivePlanCode tests
const HOUR_MS = 60 * 60 * 1000;

runTest('getEffectivePlanCode returns FREE for null/undefined/FREE', () => {
  assert.equal(getEffectivePlanCode(null), 'FREE');
  assert.equal(getEffectivePlanCode(undefined), 'FREE');
  assert.equal(getEffectivePlanCode({ planCode: 'FREE', status: 'FREE' }), 'FREE');
});

runTest('getEffectivePlanCode honors ACTIVE plan within period and 24h grace window', () => {
  const future = new Date(Date.now() + 10 * HOUR_MS);
  const withinGrace = new Date(Date.now() - 12 * HOUR_MS);
  const pastGrace = new Date(Date.now() - 36 * HOUR_MS);

  assert.equal(getEffectivePlanCode({ planCode: 'AYT_PRO', status: 'ACTIVE', currentPeriodEnd: future }), 'AYT_PRO');
  assert.equal(getEffectivePlanCode({ planCode: 'AYT_PRO', status: 'ACTIVE', currentPeriodEnd: withinGrace }), 'AYT_PRO');
  assert.equal(getEffectivePlanCode({ planCode: 'AYT_PRO', status: 'ACTIVE', currentPeriodEnd: pastGrace }), 'FREE');
});

runTest('getEffectivePlanCode honors TRIALING only before trialEnd', () => {
  const activeTrial = new Date(Date.now() + 48 * HOUR_MS);
  const expiredTrial = new Date(Date.now() - HOUR_MS);

  assert.equal(getEffectivePlanCode({ planCode: 'AYT_PLUS', status: 'TRIALING', trialEnd: activeTrial }), 'AYT_PLUS');
  assert.equal(getEffectivePlanCode({ planCode: 'AYT_PLUS', status: 'TRIALING', trialEnd: expiredTrial }), 'FREE');
});

runTest('getEffectivePlanCode retains CANCELLED plan until currentPeriodEnd', () => {
  const stillPaid = new Date(Date.now() + 5 * 24 * HOUR_MS);
  const ended = new Date(Date.now() - HOUR_MS);

  assert.equal(getEffectivePlanCode({ planCode: 'AYT_ELITE', status: 'CANCELLED', currentPeriodEnd: stillPaid }), 'AYT_ELITE');
  assert.equal(getEffectivePlanCode({ planCode: 'AYT_ELITE', status: 'CANCELLED', currentPeriodEnd: ended }), 'FREE');
});

runTest('getEffectivePlanCode downgrades PAST_DUE, PAYMENT_FAILED, SUSPENDED, EXPIRED to FREE', () => {
  const future = new Date(Date.now() + 5 * 24 * HOUR_MS);
  for (const status of ['PAST_DUE', 'PAYMENT_FAILED', 'SUSPENDED', 'EXPIRED']) {
    assert.equal(getEffectivePlanCode({ planCode: 'AYT_ELITE', status, currentPeriodEnd: future }), 'FREE');
  }
});

// 4. Stripe config detection tests (no network calls, restores env)
runTest('isStripeConfigured and getStripeMode report honestly without leaking secrets', () => {
  const originalKey = process.env['STRIPE_SECRET_KEY'];
  try {
    delete process.env['STRIPE_SECRET_KEY'];
    assert.equal(isStripeConfigured(), false);
    assert.equal(getStripeMode(), 'unconfigured');

    process.env['STRIPE_SECRET_KEY'] = 'invalid_placeholder';
    assert.equal(isStripeConfigured(), false);
    assert.equal(getStripeMode(), 'unconfigured');

    process.env['STRIPE_SECRET_KEY'] = 'sk_test_fake_unit_test_only';
    assert.equal(isStripeConfigured(), true);
    assert.equal(getStripeMode(), 'test');

    process.env['STRIPE_SECRET_KEY'] = 'sk_live_fake_unit_test_only';
    assert.equal(isStripeConfigured(), true);
    assert.equal(getStripeMode(), 'live');
  } finally {
    if (originalKey === undefined) {
      delete process.env['STRIPE_SECRET_KEY'];
    } else {
      process.env['STRIPE_SECRET_KEY'] = originalKey;
    }
  }
});

const passed = results.filter((r) => r.passed).length;
const failed = results.filter((r) => !r.passed).length;
console.log(`\nPart 11 test summary: ${passed} passed, ${failed} failed (total ${results.length})`);
if (failed > 0) {
  process.exitCode = 1;
}
