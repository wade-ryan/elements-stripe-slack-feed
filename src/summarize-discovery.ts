export interface DiscoverySummary {
  totalEvents: number;
  eventTypes: Array<{ type: string; count: number }>;
}

export function summarizeStripeEventsPayload(payload: unknown): DiscoverySummary {
  const data = readEvents(payload);
  const counts = new Map<string, number>();

  for (const event of data) {
    const type = typeof event?.type === 'string' ? event.type : 'unknown';
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }

  return {
    totalEvents: data.length,
    eventTypes: Array.from(counts.entries())
      .sort((left, right) => right[1] - left[1])
      .map(([type, count]) => ({ type, count })),
  };
}

function readEvents(payload: unknown): Array<Record<string, unknown>> {
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const root = payload as Record<string, unknown>;
  const body = root.body;

  if (Array.isArray(root.data)) {
    return root.data.filter(isRecord);
  }

  if (body && typeof body === 'object' && Array.isArray((body as Record<string, unknown>).data)) {
    return ((body as Record<string, unknown>).data as unknown[]).filter(isRecord);
  }

  return [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}
