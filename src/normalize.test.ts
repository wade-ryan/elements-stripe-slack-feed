import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeStripeEvent } from './normalize.js';

test('maps invoice.paid into a canonical invoice payment notification', () => {
  const normalized = normalizeStripeEvent({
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

  assert.deepEqual(normalized, {
    stripeEventId: 'evt_invoice_paid',
    livemode: true,
    stripeAccountId: 'acct_live',
    eventType: 'invoice.paid',
    canonicalType: 'invoice_paid',
    canonicalKey: 'invoice:in_123:paid',
    objectId: 'in_123',
    customerLabel: 'Acme Dental',
    amount: 12500,
    currency: 'usd',
    status: 'paid',
    occurredAt: '2025-11-05T02:00:00.000Z',
    dashboardUrl: 'https://dashboard.stripe.com/invoices/in_123',
    slackTitle: 'Invoice paid',
    ignored: false,
  });
});

test('maps invoice.payment_succeeded to the same canonical invoice payment key', () => {
  const normalized = normalizeStripeEvent({
    id: 'evt_invoice_payment_succeeded',
    type: 'invoice.payment_succeeded',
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
      },
    },
  });

  assert.equal(normalized?.canonicalType, 'invoice_paid');
  assert.equal(normalized?.canonicalKey, 'invoice:in_123:paid');
  assert.equal(normalized?.status, 'paid');
});

test('ignores payment_intent.succeeded events tied to an invoice to prevent duplicate Slack posts', () => {
  const normalized = normalizeStripeEvent({
    id: 'evt_pi_from_invoice',
    type: 'payment_intent.succeeded',
    livemode: true,
    account: 'acct_live',
    created: 1_762_308_000,
    data: {
      object: {
        id: 'pi_123',
        object: 'payment_intent',
        amount: 9_900,
        currency: 'usd',
        invoice: 'in_123',
        metadata: {
          account_name: 'Acme Dental',
        },
      },
    },
  });

  assert.equal(normalized?.ignored, true);
  assert.equal(normalized?.canonicalKey, 'invoice:in_123:paid');
});

test('maps charge.refunded into a refund notification', () => {
  const normalized = normalizeStripeEvent({
    id: 'evt_refund',
    type: 'charge.refunded',
    livemode: true,
    account: 'acct_live',
    created: 1_762_308_000,
    data: {
      object: {
        id: 'ch_123',
        object: 'charge',
        amount_refunded: 4_200,
        currency: 'usd',
        billing_details: {
          name: 'Acme Dental',
        },
        payment_intent: 'pi_987',
      },
    },
  });

  assert.equal(normalized?.canonicalType, 'charge_refunded');
  assert.equal(normalized?.amount, 4200);
  assert.equal(normalized?.status, 'refunded');
  assert.equal(normalized?.dashboardUrl, 'https://dashboard.stripe.com/payments/pi_987');
});
