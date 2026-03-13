import { formatSlackMessage } from './slack.js';
import { normalizeStripeEvent } from './normalize.js';
import { verifyStripeSignature } from './stripe-signature.js';
import type { Ledger } from './storage.js';
import type { SlackDeliverer, StoredEvent, StripeEvent } from './types.js';

interface CreateAppOptions {
  stripeWebhookSecret: string;
  adminToken: string;
  ledger: Ledger;
  slackDeliverer: SlackDeliverer;
  now: () => number;
}

interface App {
  handle(request: Request): Promise<Response>;
}

export function createApp(options: CreateAppOptions): App {
  return {
    async handle(request) {
      const url = new URL(request.url);

      if (request.method === 'GET' && url.pathname === '/healthz') {
        return Response.json({ ok: true });
      }

      if (request.method === 'POST' && url.pathname === '/webhooks/stripe/transactions') {
        return handleStripeWebhook(request, options);
      }

      if (request.method === 'POST' && url.pathname === '/admin/replay-failed') {
        return handleReplayFailed(request, options);
      }

      return new Response('Not found', { status: 404 });
    },
  };
}

async function handleStripeWebhook(
  request: Request,
  options: CreateAppOptions,
): Promise<Response> {
  const payload = await request.text();

  try {
    verifyStripeSignature({
      payload,
      secret: options.stripeWebhookSecret,
      signatureHeader: request.headers.get('stripe-signature'),
      toleranceSeconds: 300,
      nowSeconds: options.now(),
    });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 400 });
  }

  let stripeEvent: StripeEvent;
  try {
    stripeEvent = JSON.parse(payload) as StripeEvent;
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (!stripeEvent.livemode) {
    return Response.json({ ignored: 'test_mode' }, { status: 202 });
  }

  const normalized = normalizeStripeEvent(stripeEvent);
  if (!normalized) {
    return Response.json({ ignored: 'unsupported_event' }, { status: 202 });
  }

  const existing = options.ledger.getByStripeEventId(normalized.stripeEventId);
  const stored =
    existing ??
    options.ledger.insert(normalized, payload, new Date(options.now() * 1000).toISOString());

  if (stored.ignored || stored.slackDeliveryStatus === 'sent') {
    return Response.json({ status: stored.slackDeliveryStatus }, { status: 200 });
  }

  const delivery = await deliverStoredEvent(stored, options);
  return Response.json({ status: delivery.slackDeliveryStatus }, { status: delivery.slackDeliveryStatus === 'sent' ? 200 : 202 });
}

async function handleReplayFailed(
  request: Request,
  options: CreateAppOptions,
): Promise<Response> {
  const authorization = request.headers.get('authorization');
  if (authorization !== `Bearer ${options.adminToken}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const failedEvents = options.ledger.listFailedDeliveries();
  let replayed = 0;

  for (const event of failedEvents) {
    const delivered = await deliverStoredEvent(event, options);
    if (delivered.slackDeliveryStatus === 'sent') {
      replayed += 1;
    }
  }

  return Response.json({ replayed, failed: failedEvents.length - replayed });
}

async function deliverStoredEvent(
  event: StoredEvent,
  options: CreateAppOptions,
): Promise<StoredEvent> {
  try {
    await options.slackDeliverer(formatSlackMessage(event));
    return options.ledger.markDeliveryAttempt(event.stripeEventId, 'sent', null);
  } catch (error) {
    return options.ledger.markDeliveryAttempt(event.stripeEventId, 'failed', errorMessage(error));
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}
