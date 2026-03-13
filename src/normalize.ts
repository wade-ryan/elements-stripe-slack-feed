import type { NormalizedEvent, StripeEvent } from './types.js';

const DASHBOARD_BASE = 'https://dashboard.stripe.com';

export function normalizeStripeEvent(event: StripeEvent): NormalizedEvent | null {
  switch (event.type) {
    case 'invoice.paid':
    case 'invoice.payment_succeeded':
      return normalizeInvoiceEvent(event, 'invoice_paid', 'paid', 'Invoice paid');
    case 'invoice.payment_failed':
      return normalizeInvoiceEvent(event, 'invoice_payment_failed', 'payment_failed', 'Invoice payment failed');
    case 'payment_intent.succeeded':
      return normalizePaymentIntentEvent(event, 'payment_succeeded', 'succeeded', 'Payment succeeded');
    case 'payment_intent.payment_failed':
      return normalizePaymentIntentEvent(event, 'payment_failed', 'failed', 'Payment failed');
    case 'charge.refunded':
      return normalizeRefundEvent(event);
    case 'charge.dispute.created':
      return normalizeDisputeEvent(event, 'dispute_opened', 'opened', 'Dispute opened');
    case 'charge.dispute.closed':
      return normalizeDisputeEvent(event, 'dispute_closed', 'closed', 'Dispute closed');
    case 'payout.paid':
      return normalizePayoutEvent(event, 'payout_paid', 'paid', 'Payout paid');
    case 'payout.failed':
      return normalizePayoutEvent(event, 'payout_failed', 'failed', 'Payout failed');
    default:
      return null;
  }
}

function normalizeInvoiceEvent(
  event: StripeEvent,
  canonicalType: string,
  status: string,
  slackTitle: string,
): NormalizedEvent {
  const invoice = event.data.object;
  const invoiceId = stringOrFallback(invoice.id, event.id);

  return {
    stripeEventId: event.id,
    livemode: event.livemode,
    stripeAccountId: event.account ?? 'primary',
    eventType: event.type,
    canonicalType,
    canonicalKey: `invoice:${invoiceId}:${status}`,
    objectId: invoiceId,
    customerLabel: stringOrNull(invoice.customer_name) ?? customerFromMetadata(invoice.metadata),
    amount: numberOrNull(invoice.total),
    currency: stringOrNull(invoice.currency),
    status,
    occurredAt: new Date(event.created * 1000).toISOString(),
    dashboardUrl: `${DASHBOARD_BASE}/invoices/${invoiceId}`,
    slackTitle,
    ignored: false,
  };
}

function normalizePaymentIntentEvent(
  event: StripeEvent,
  canonicalType: string,
  status: string,
  slackTitle: string,
): NormalizedEvent {
  const paymentIntent = event.data.object;
  const paymentIntentId = stringOrFallback(paymentIntent.id, event.id);
  const invoiceId = stringOrNull(paymentIntent.invoice);
  const customerLabel =
    customerFromMetadata(paymentIntent.metadata) ??
    stringOrNull(paymentIntent.description) ??
    stringOrNull(paymentIntent.customer);

  if (invoiceId) {
    return {
      stripeEventId: event.id,
      livemode: event.livemode,
      stripeAccountId: event.account ?? 'primary',
      eventType: event.type,
      canonicalType,
      canonicalKey: `invoice:${invoiceId}:paid`,
      objectId: paymentIntentId,
      customerLabel,
      amount: numberOrNull(paymentIntent.amount),
      currency: stringOrNull(paymentIntent.currency),
      status,
      occurredAt: new Date(event.created * 1000).toISOString(),
      dashboardUrl: `${DASHBOARD_BASE}/payments/${paymentIntentId}`,
      slackTitle,
      ignored: true,
    };
  }

  return {
    stripeEventId: event.id,
    livemode: event.livemode,
    stripeAccountId: event.account ?? 'primary',
    eventType: event.type,
    canonicalType,
    canonicalKey: `payment_intent:${paymentIntentId}:${status}`,
    objectId: paymentIntentId,
    customerLabel,
    amount: numberOrNull(paymentIntent.amount),
    currency: stringOrNull(paymentIntent.currency),
    status,
    occurredAt: new Date(event.created * 1000).toISOString(),
    dashboardUrl: `${DASHBOARD_BASE}/payments/${paymentIntentId}`,
    slackTitle,
    ignored: false,
  };
}

function normalizeRefundEvent(event: StripeEvent): NormalizedEvent {
  const charge = event.data.object;
  const chargeId = stringOrFallback(charge.id, event.id);
  const paymentIntentId = stringOrNull(charge.payment_intent);

  return {
    stripeEventId: event.id,
    livemode: event.livemode,
    stripeAccountId: event.account ?? 'primary',
    eventType: event.type,
    canonicalType: 'charge_refunded',
    canonicalKey: `charge:${chargeId}:refunded:${numberOrNull(charge.amount_refunded) ?? 0}`,
    objectId: chargeId,
    customerLabel:
      nestedStringOrNull(charge, ['billing_details', 'name']) ??
      customerFromMetadata(charge.metadata),
    amount: numberOrNull(charge.amount_refunded),
    currency: stringOrNull(charge.currency),
    status: 'refunded',
    occurredAt: new Date(event.created * 1000).toISOString(),
    dashboardUrl: paymentIntentId
      ? `${DASHBOARD_BASE}/payments/${paymentIntentId}`
      : `${DASHBOARD_BASE}/payments/${chargeId}`,
    slackTitle: 'Charge refunded',
    ignored: false,
  };
}

function normalizeDisputeEvent(
  event: StripeEvent,
  canonicalType: string,
  status: string,
  slackTitle: string,
): NormalizedEvent {
  const dispute = event.data.object;
  const disputeId = stringOrFallback(dispute.id, event.id);

  return {
    stripeEventId: event.id,
    livemode: event.livemode,
    stripeAccountId: event.account ?? 'primary',
    eventType: event.type,
    canonicalType,
    canonicalKey: `dispute:${disputeId}:${status}`,
    objectId: disputeId,
    customerLabel: stringOrNull(dispute.reason),
    amount: numberOrNull(dispute.amount),
    currency: stringOrNull(dispute.currency),
    status,
    occurredAt: new Date(event.created * 1000).toISOString(),
    dashboardUrl: `${DASHBOARD_BASE}/disputes/${disputeId}`,
    slackTitle,
    ignored: false,
  };
}

function normalizePayoutEvent(
  event: StripeEvent,
  canonicalType: string,
  status: string,
  slackTitle: string,
): NormalizedEvent {
  const payout = event.data.object;
  const payoutId = stringOrFallback(payout.id, event.id);

  return {
    stripeEventId: event.id,
    livemode: event.livemode,
    stripeAccountId: event.account ?? 'primary',
    eventType: event.type,
    canonicalType,
    canonicalKey: `payout:${payoutId}:${status}`,
    objectId: payoutId,
    customerLabel: 'Elements primary account',
    amount: numberOrNull(payout.amount),
    currency: stringOrNull(payout.currency),
    status,
    occurredAt: new Date(event.created * 1000).toISOString(),
    dashboardUrl: `${DASHBOARD_BASE}/payouts/${payoutId}`,
    slackTitle,
    ignored: false,
  };
}

function customerFromMetadata(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const metadata = value as Record<string, unknown>;
  return (
    stringOrNull(metadata.account_name) ??
    stringOrNull(metadata.customer_name) ??
    stringOrNull(metadata.organization_name)
  );
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function stringOrFallback(value: unknown, fallback: string): string {
  return stringOrNull(value) ?? fallback;
}

function nestedStringOrNull(value: unknown, path: string[]): string | null {
  let current: unknown = value;
  for (const key of path) {
    if (!current || typeof current !== 'object') {
      return null;
    }

    current = (current as Record<string, unknown>)[key];
  }

  return stringOrNull(current);
}
