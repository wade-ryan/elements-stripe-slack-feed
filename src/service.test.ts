import test from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from './service.js';
import { createLedger } from './storage.js';
import { computeStripeSignatureHeader } from './stripe-signature.js';

const stripeSecret = 'whsec_test_secret';
const adminToken = 'admin-test-token';

test('accepts a live invoice event, persists it, and posts one Slack payload', async () => {
  const deliveries: string[] = [];
  const ledger = createLedger({ filename: ':memory:' });
  const app = createApp({
    stripeWebhookSecret: stripeSecret,
    adminToken,
    ledger,
    slackDeliverer: async (message) => {
      deliveries.push(message.text);
    },
    now: () => 1_762_308_030,
  });

  const payload = JSON.stringify({
    id: 'evt_invoice_paid',
    type: 'invoice.paid',
    livemode: true,
    account: 'acct_live',
    created: 1_762_308_000,
    data: {
      object: {
        id: 'in_123',
        object: 'invoice',
        total: 12_500,
        currency: 'usd',
        customer_name: 'Acme Dental',
        hosted_invoice_url: 'https://stripe.test/invoice/in_123',
        payment_intent: 'pi_123',
      },
    },
  });

  const header = await computeStripeSignatureHeader(payload, stripeSecret, 1_762_308_000);
  const response = await app.handle(
    new Request('http://localhost/webhooks/stripe/transactions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': header,
      },
      body: payload,
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(deliveries.length, 1);

  const stored = ledger.getByStripeEventId('evt_invoice_paid');
  assert.equal(stored?.canonicalType, 'invoice_paid');
  assert.equal(stored?.slackDeliveryStatus, 'sent');
  assert.equal(stored?.slackAttemptCount, 1);
});

test('rejects test-mode events before delivery', async () => {
  const ledger = createLedger({ filename: ':memory:' });
  const app = createApp({
    stripeWebhookSecret: stripeSecret,
    adminToken,
    ledger,
    slackDeliverer: async () => {
      throw new Error('should not be called');
    },
    now: () => 1_762_308_030,
  });

  const payload = JSON.stringify({
    id: 'evt_test_mode',
    type: 'payment_intent.succeeded',
    livemode: false,
    account: 'acct_test',
    created: 1_762_308_000,
    data: {
      object: {
        id: 'pi_test',
        object: 'payment_intent',
        amount: 5_000,
        currency: 'usd',
      },
    },
  });

  const header = await computeStripeSignatureHeader(payload, stripeSecret, 1_762_308_000);
  const response = await app.handle(
    new Request('http://localhost/webhooks/stripe/transactions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': header,
      },
      body: payload,
    }),
  );

  assert.equal(response.status, 202);
  assert.equal(ledger.getByStripeEventId('evt_test_mode'), null);
});

test('replays a failed Slack delivery through the admin endpoint', async () => {
  let shouldFail = true;
  const deliveries: string[] = [];
  const ledger = createLedger({ filename: ':memory:' });
  const app = createApp({
    stripeWebhookSecret: stripeSecret,
    adminToken,
    ledger,
    slackDeliverer: async (message) => {
      if (shouldFail) {
        throw new Error('slack unavailable');
      }

      deliveries.push(message.text);
    },
    now: () => 1_762_308_030,
  });

  const payload = JSON.stringify({
    id: 'evt_payout_paid',
    type: 'payout.paid',
    livemode: true,
    account: 'acct_live',
    created: 1_762_308_000,
    data: {
      object: {
        id: 'po_123',
        object: 'payout',
        amount: 25_000,
        currency: 'usd',
        arrival_date: 1_762_394_400,
        status: 'paid',
      },
    },
  });

  const header = await computeStripeSignatureHeader(payload, stripeSecret, 1_762_308_000);
  const firstResponse = await app.handle(
    new Request('http://localhost/webhooks/stripe/transactions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': header,
      },
      body: payload,
    }),
  );

  assert.equal(firstResponse.status, 202);
  assert.equal(ledger.getByStripeEventId('evt_payout_paid')?.slackDeliveryStatus, 'failed');

  shouldFail = false;

  const replayResponse = await app.handle(
    new Request('http://localhost/admin/replay-failed', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    }),
  );

  assert.equal(replayResponse.status, 200);
  assert.equal(deliveries.length, 1);
  assert.equal(ledger.getByStripeEventId('evt_payout_paid')?.slackDeliveryStatus, 'sent');
  assert.equal(ledger.getByStripeEventId('evt_payout_paid')?.slackAttemptCount, 2);
});

test('summarizes Stripe discovery payloads from the helper artifact shape', async () => {
  const { summarizeStripeEventsPayload } = await import('./summarize-discovery.js');

  const summary = summarizeStripeEventsPayload({
    body: {
      data: [
        { type: 'invoice.paid' },
        { type: 'invoice.paid' },
        { type: 'charge.refunded' },
      ],
    },
  });

  assert.equal(summary.totalEvents, 3);
  assert.deepEqual(summary.eventTypes, [
    { type: 'invoice.paid', count: 2 },
    { type: 'charge.refunded', count: 1 },
  ]);
});
