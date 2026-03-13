import { DatabaseSync } from 'node:sqlite';

import type { NormalizedEvent, StoredEvent } from './types.js';

interface CreateLedgerOptions {
  filename: string;
}

export interface Ledger {
  insert(normalized: NormalizedEvent, rawJson: string, receivedAt: string): StoredEvent;
  markDeliveryAttempt(
    stripeEventId: string,
    status: StoredEvent['slackDeliveryStatus'],
    errorMessage?: string | null,
  ): StoredEvent;
  getByStripeEventId(stripeEventId: string): StoredEvent | null;
  listFailedDeliveries(): StoredEvent[];
}

export function createLedger(options: CreateLedgerOptions): Ledger {
  const db = new DatabaseSync(options.filename);
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      stripe_event_id TEXT PRIMARY KEY,
      livemode INTEGER NOT NULL,
      stripe_account_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      canonical_type TEXT NOT NULL,
      canonical_key TEXT NOT NULL,
      object_id TEXT NOT NULL,
      customer_label TEXT,
      amount INTEGER,
      currency TEXT,
      status TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      dashboard_url TEXT NOT NULL,
      slack_title TEXT NOT NULL,
      ignored INTEGER NOT NULL,
      slack_delivery_status TEXT NOT NULL,
      slack_attempt_count INTEGER NOT NULL,
      last_delivery_error TEXT,
      raw_json TEXT NOT NULL,
      received_at TEXT NOT NULL
    );
  `);

  const insertStatement = db.prepare(`
    INSERT OR IGNORE INTO events (
      stripe_event_id,
      livemode,
      stripe_account_id,
      event_type,
      canonical_type,
      canonical_key,
      object_id,
      customer_label,
      amount,
      currency,
      status,
      occurred_at,
      dashboard_url,
      slack_title,
      ignored,
      slack_delivery_status,
      slack_attempt_count,
      last_delivery_error,
      raw_json,
      received_at
    ) VALUES (
      @stripeEventId,
      @livemode,
      @stripeAccountId,
      @eventType,
      @canonicalType,
      @canonicalKey,
      @objectId,
      @customerLabel,
      @amount,
      @currency,
      @status,
      @occurredAt,
      @dashboardUrl,
      @slackTitle,
      @ignored,
      @slackDeliveryStatus,
      @slackAttemptCount,
      @lastDeliveryError,
      @rawJson,
      @receivedAt
    );
  `);

  const selectByEventId = db.prepare(`SELECT * FROM events WHERE stripe_event_id = ?;`);
  const failedDeliveriesStatement = db.prepare(`
    SELECT * FROM events
    WHERE slack_delivery_status = 'failed'
    ORDER BY received_at ASC;
  `);
  const updateDeliveryStatement = db.prepare(`
    UPDATE events
    SET slack_delivery_status = @slackDeliveryStatus,
        slack_attempt_count = slack_attempt_count + 1,
        last_delivery_error = @lastDeliveryError
    WHERE stripe_event_id = @stripeEventId;
  `);

  return {
    insert(normalized, rawJson, receivedAt) {
      // Keep the DatabaseSync instance strongly referenced for the lifetime of the ledger.
      void db;
      insertStatement.run({
        ...normalized,
        livemode: normalized.livemode ? 1 : 0,
        ignored: normalized.ignored ? 1 : 0,
        slackDeliveryStatus: normalized.ignored ? 'ignored' : 'pending',
        slackAttemptCount: 0,
        lastDeliveryError: null,
        rawJson,
        receivedAt,
      });

      const stored = this.getByStripeEventId(normalized.stripeEventId);
      if (!stored) {
        throw new Error(`Failed to persist Stripe event ${normalized.stripeEventId}`);
      }

      return stored;
    },

    markDeliveryAttempt(stripeEventId, status, errorMessage = null) {
      void db;
      updateDeliveryStatement.run({
        stripeEventId,
        slackDeliveryStatus: status,
        lastDeliveryError: errorMessage,
      });

      const stored = this.getByStripeEventId(stripeEventId);
      if (!stored) {
        throw new Error(`Failed to reload Stripe event ${stripeEventId}`);
      }

      return stored;
    },

    getByStripeEventId(stripeEventId) {
      void db;
      const row = selectByEventId.get(stripeEventId) as unknown as DatabaseRow | undefined;
      return row ? rowToStoredEvent(row) : null;
    },

    listFailedDeliveries() {
      void db;
      return failedDeliveriesStatement
        .all()
        .map((row) => rowToStoredEvent(row as unknown as DatabaseRow));
    },
  };
}

interface DatabaseRow {
  stripe_event_id: string;
  livemode: number;
  stripe_account_id: string;
  event_type: string;
  canonical_type: string;
  canonical_key: string;
  object_id: string;
  customer_label: string | null;
  amount: number | null;
  currency: string | null;
  status: string;
  occurred_at: string;
  dashboard_url: string;
  slack_title: string;
  ignored: number;
  slack_delivery_status: StoredEvent['slackDeliveryStatus'];
  slack_attempt_count: number;
  last_delivery_error: string | null;
  raw_json: string;
  received_at: string;
}

function rowToStoredEvent(row: DatabaseRow): StoredEvent {
  return {
    stripeEventId: row.stripe_event_id,
    livemode: row.livemode === 1,
    stripeAccountId: row.stripe_account_id,
    eventType: row.event_type,
    canonicalType: row.canonical_type,
    canonicalKey: row.canonical_key,
    objectId: row.object_id,
    customerLabel: row.customer_label,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    occurredAt: row.occurred_at,
    dashboardUrl: row.dashboard_url,
    slackTitle: row.slack_title,
    ignored: row.ignored === 1,
    slackDeliveryStatus: row.slack_delivery_status,
    slackAttemptCount: row.slack_attempt_count,
    lastDeliveryError: row.last_delivery_error,
    rawJson: row.raw_json,
    receivedAt: row.received_at,
  };
}
