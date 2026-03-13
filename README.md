# Stripe Transaction Feed to Slack

Standalone Node/TypeScript service that receives Stripe webhook events, normalizes them into a canonical transaction feed, persists the raw events in SQLite, and posts ops-safe transaction summaries to Slack.

## Endpoints
- `POST /webhooks/stripe/transactions`
- `POST /admin/replay-failed`
- `GET /healthz`

## Supported Stripe Events
- `payment_intent.succeeded`
- `payment_intent.payment_failed`
- `invoice.paid`
- `invoice.payment_succeeded`
- `invoice.payment_failed`
- `charge.refunded`
- `charge.dispute.created`
- `charge.dispute.closed`
- `payout.paid`
- `payout.failed`

## Local Setup
1. Copy `.env.example` into your shell environment.
2. Install dependencies with `npm install`.
3. Start the service with `npm run dev`.
4. Point a Stripe webhook endpoint at `POST /webhooks/stripe/transactions`.

## Render Deploy
This repo includes [render.yaml](/Users/wade/Development/elements-ops/render.yaml) for a Render web service deployment.

Render-specific notes:
- Use a Render web service, not a static site.
- This service requires a persistent disk because it stores the delivery ledger in SQLite.
- The blueprint mounts the disk at `/var/data` and sets `DATABASE_FILE=/var/data/stripe-slack-feed.sqlite`.
- Secrets to fill in Render:
  - `STRIPE_WEBHOOK_SECRET`
  - `SLACK_WEBHOOK_URL`
  - `ADMIN_TOKEN`

## Replay Failed Slack Deliveries
Use the admin endpoint with the configured bearer token:

```bash
curl -X POST \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  http://localhost:8787/admin/replay-failed
```

## Stripe Discovery
Run the discovery helper after authenticating 1Password:

```bash
op signin
bash scripts/stripe-discovery.sh
```

The helper saves raw Stripe event data and a summarized event-type report under `artifacts/discovery/`.
