import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface Config {
  port: number;
  stripeWebhookSecret: string;
  slackWebhookUrl: string;
  adminToken: string;
  databaseFile: string;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const stripeWebhookSecret = required(env.STRIPE_WEBHOOK_SECRET, 'STRIPE_WEBHOOK_SECRET');
  const slackWebhookUrl = required(env.SLACK_WEBHOOK_URL, 'SLACK_WEBHOOK_URL');
  const adminToken = required(env.ADMIN_TOKEN, 'ADMIN_TOKEN');
  const databaseFile = resolve(env.DATABASE_FILE ?? './data/stripe-slack-feed.sqlite');

  mkdirSync(dirname(databaseFile), { recursive: true });

  return {
    port: Number(env.PORT ?? '8787'),
    stripeWebhookSecret,
    slackWebhookUrl,
    adminToken,
    databaseFile,
  };
}

function required(value: string | undefined, key: string): string {
  if (!value) {
    throw new Error(`Missing required environment variable ${key}`);
  }

  return value;
}
