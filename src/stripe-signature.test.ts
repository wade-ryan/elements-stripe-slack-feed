import test from 'node:test';
import assert from 'node:assert/strict';

import { computeStripeSignatureHeader, verifyStripeSignature } from './stripe-signature.js';

test('accepts a valid Stripe signature header', async () => {
  const payload = JSON.stringify({ id: 'evt_valid' });
  const secret = 'whsec_test_secret';
  const timestamp = 1_762_308_000;
  const header = await computeStripeSignatureHeader(payload, secret, timestamp);

  assert.doesNotThrow(() =>
    verifyStripeSignature({
      payload,
      secret,
      signatureHeader: header,
      toleranceSeconds: 300,
      nowSeconds: timestamp + 30,
    }),
  );
});

test('rejects a Stripe signature with the wrong secret', async () => {
  const payload = JSON.stringify({ id: 'evt_invalid' });
  const header = await computeStripeSignatureHeader(payload, 'whsec_right_secret', 1_762_308_000);

  assert.throws(
    () =>
      verifyStripeSignature({
        payload,
        secret: 'whsec_wrong_secret',
        signatureHeader: header,
        toleranceSeconds: 300,
        nowSeconds: 1_762_308_100,
      }),
    /signature mismatch/i,
  );
});

test('rejects a Stripe signature outside the tolerance window', async () => {
  const payload = JSON.stringify({ id: 'evt_stale' });
  const timestamp = 1_762_308_000;
  const header = await computeStripeSignatureHeader(payload, 'whsec_test_secret', timestamp);

  assert.throws(
    () =>
      verifyStripeSignature({
        payload,
        secret: 'whsec_test_secret',
        signatureHeader: header,
        toleranceSeconds: 300,
        nowSeconds: timestamp + 301,
      }),
    /timestamp outside tolerance/i,
  );
});
