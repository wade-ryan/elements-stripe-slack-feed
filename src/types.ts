export interface StripeEvent {
  id: string;
  type: string;
  livemode: boolean;
  account?: string;
  created: number;
  data: {
    object: Record<string, unknown>;
  };
}

export interface NormalizedEvent {
  stripeEventId: string;
  livemode: boolean;
  stripeAccountId: string;
  eventType: string;
  canonicalType: string;
  canonicalKey: string;
  objectId: string;
  customerLabel: string | null;
  amount: number | null;
  currency: string | null;
  status: string;
  occurredAt: string;
  dashboardUrl: string;
  slackTitle: string;
  ignored: boolean;
}

export interface StoredEvent extends NormalizedEvent {
  slackDeliveryStatus: 'pending' | 'sent' | 'failed' | 'ignored';
  slackAttemptCount: number;
  lastDeliveryError: string | null;
  rawJson: string;
  receivedAt: string;
}

export interface SlackMessage {
  text: string;
  blocks: Array<Record<string, unknown>>;
}

export type SlackDeliverer = (message: SlackMessage) => Promise<void>;
