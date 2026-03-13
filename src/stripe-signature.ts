import { createHmac, timingSafeEqual } from 'node:crypto';

interface VerifyStripeSignatureOptions {
  payload: string;
  secret: string;
  signatureHeader: string | null;
  toleranceSeconds: number;
  nowSeconds: number;
}

export async function computeStripeSignatureHeader(
  payload: string,
  secret: string,
  timestamp: number,
): Promise<string> {
  const digest = createStripeDigest(payload, secret, timestamp);
  return `t=${timestamp},v1=${digest}`;
}

export function verifyStripeSignature(options: VerifyStripeSignatureOptions): void {
  const { payload, secret, signatureHeader, toleranceSeconds, nowSeconds } = options;
  if (!signatureHeader) {
    throw new Error('Missing Stripe-Signature header');
  }

  const parsed = parseStripeSignatureHeader(signatureHeader);
  if (!parsed.timestamp || parsed.signatures.length === 0) {
    throw new Error('Malformed Stripe-Signature header');
  }

  if (Math.abs(nowSeconds - parsed.timestamp) > toleranceSeconds) {
    throw new Error('Stripe signature timestamp outside tolerance');
  }

  const expected = createStripeDigest(payload, secret, parsed.timestamp);
  const expectedBuffer = Buffer.from(expected, 'utf8');

  for (const signature of parsed.signatures) {
    const actualBuffer = Buffer.from(signature, 'utf8');
    if (
      actualBuffer.length === expectedBuffer.length &&
      timingSafeEqual(actualBuffer, expectedBuffer)
    ) {
      return;
    }
  }

  throw new Error('Stripe signature mismatch');
}

function createStripeDigest(payload: string, secret: string, timestamp: number): string {
  return createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
}

function parseStripeSignatureHeader(signatureHeader: string): {
  timestamp: number | null;
  signatures: string[];
} {
  const pairs = signatureHeader.split(',').map((part) => part.trim());
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const pair of pairs) {
    const [key, value] = pair.split('=');
    if (!key || !value) {
      continue;
    }

    if (key === 't') {
      timestamp = Number(value);
      continue;
    }

    if (key === 'v1') {
      signatures.push(value);
    }
  }

  return { timestamp, signatures };
}
