import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_INTERESTING_EVENT_TYPES,
  aggregateDiscoveryPages,
  extractStripeEvents,
} from './transaction-discovery.js';

test('extracts Stripe events from helper request artifacts', () => {
  const events = extractStripeEvents({
    body: {
      data: [{ id: 'evt_1', type: 'invoice.paid' }],
    },
    next_page_starting_after: 'evt_1',
  });

  assert.equal(events.length, 1);
  assert.equal(events[0]?.type, 'invoice.paid');
});

test('aggregates interesting transaction types across multiple pages', () => {
  const summary = aggregateDiscoveryPages(
    [
      {
        body: {
          data: [
            { id: 'evt_1', type: 'billing_portal.session.created' },
            { id: 'evt_2', type: 'invoice.paid' },
            { id: 'evt_3', type: 'payment_intent.succeeded' },
          ],
          has_more: true,
        },
        next_page_starting_after: 'evt_3',
      },
      {
        body: {
          data: [
            { id: 'evt_4', type: 'invoice.paid' },
            { id: 'evt_5', type: 'charge.refunded' },
          ],
          has_more: false,
        },
      },
    ],
    DEFAULT_INTERESTING_EVENT_TYPES,
  );

  assert.equal(summary.pagesScanned, 2);
  assert.equal(summary.totalEventsScanned, 5);
  assert.deepEqual(summary.interestingEventCounts, {
    'payment_intent.succeeded': 1,
    'payment_intent.payment_failed': 0,
    'invoice.paid': 2,
    'invoice.payment_succeeded': 0,
    'invoice.payment_failed': 0,
    'charge.refunded': 1,
    'charge.dispute.created': 0,
    'charge.dispute.closed': 0,
    'payout.paid': 0,
    'payout.failed': 0,
  });
  assert.deepEqual(summary.interestingEvents.map((event) => event.id), ['evt_2', 'evt_3', 'evt_4', 'evt_5']);
  assert.equal(summary.lastCursor, 'evt_3');
});
