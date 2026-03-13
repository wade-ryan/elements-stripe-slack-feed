import type { NormalizedEvent, SlackDeliverer, SlackMessage } from './types.js';

export function formatSlackMessage(event: NormalizedEvent): SlackMessage {
  const amount = formatCurrency(event.amount, event.currency);
  const customer = event.customerLabel ?? 'Unknown customer';
  const text = `${event.slackTitle}: ${amount} (${customer}) [${event.objectId}]`;

  return {
    text,
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${event.slackTitle}*\n*Amount:* ${amount}\n*Customer:* ${customer}\n*Status:* ${event.status}\n*Object:* \`${event.objectId}\`\n*Dashboard:* ${event.dashboardUrl}`,
        },
      },
    ],
  };
}

export function createSlackWebhookDeliverer(webhookUrl: string): SlackDeliverer {
  return async (message) => {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(message),
    });

    if (!response.ok) {
      throw new Error(`Slack webhook failed with status ${response.status}`);
    }
  };
}

function formatCurrency(amount: number | null, currency: string | null): string {
  if (amount === null || !currency) {
    return 'n/a';
  }

  const normalizedCurrency = currency.toUpperCase();
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: normalizedCurrency,
  }).format(amount / 100);
}
