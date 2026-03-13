import { createServer } from 'node:http';

import { readConfig } from './config.js';
import { createApp } from './service.js';
import { createSlackWebhookDeliverer } from './slack.js';
import { createLedger } from './storage.js';

const config = readConfig();
const ledger = createLedger({ filename: config.databaseFile });
const app = createApp({
  stripeWebhookSecret: config.stripeWebhookSecret,
  adminToken: config.adminToken,
  ledger,
  slackDeliverer: createSlackWebhookDeliverer(config.slackWebhookUrl),
  now: () => Math.floor(Date.now() / 1000),
});

createServer(async (incomingRequest, serverResponse) => {
  const chunks: Buffer[] = [];
  for await (const chunk of incomingRequest) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  const url = new URL(incomingRequest.url ?? '/', `http://${incomingRequest.headers.host ?? 'localhost'}`);
  const requestInit: RequestInit = {
    method: incomingRequest.method ?? 'GET',
    headers: new Headers(incomingRequest.headers as Record<string, string>),
  };
  if (chunks.length > 0) {
    requestInit.body = Buffer.concat(chunks);
  }

  const request = new Request(url, requestInit);

  const response = await app.handle(request);
  serverResponse.statusCode = response.status;
  response.headers.forEach((value, key) => {
    serverResponse.setHeader(key, value);
  });

  const body = Buffer.from(await response.arrayBuffer());
  serverResponse.end(body);
}).listen(config.port, () => {
  console.log(`Stripe transaction feed listening on port ${config.port}`);
});
