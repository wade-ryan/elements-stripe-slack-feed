export const DEFAULT_INTERESTING_EVENT_TYPES = [
  'payment_intent.succeeded',
  'payment_intent.payment_failed',
  'invoice.paid',
  'invoice.payment_succeeded',
  'invoice.payment_failed',
  'charge.refunded',
  'charge.dispute.created',
  'charge.dispute.closed',
  'payout.paid',
  'payout.failed',
] as const;

type InterestingEventType = (typeof DEFAULT_INTERESTING_EVENT_TYPES)[number];

interface StripeEventLike {
  id?: string;
  type?: string;
  created?: number;
  livemode?: boolean;
  data?: {
    object?: Record<string, unknown>;
  };
}

interface DiscoveryPageLike {
  body?: {
    data?: StripeEventLike[];
    has_more?: boolean;
  };
  next_page_starting_after?: string;
}

export interface DiscoveryAggregate {
  pagesScanned: number;
  totalEventsScanned: number;
  interestingEventCounts: Record<InterestingEventType, number>;
  interestingEvents: StripeEventLike[];
  lastCursor: string | null;
}

export function extractStripeEvents(page: DiscoveryPageLike): StripeEventLike[] {
  const data = page.body?.data;
  return Array.isArray(data) ? data : [];
}

export function aggregateDiscoveryPages(
  pages: DiscoveryPageLike[],
  interestingTypes: readonly InterestingEventType[],
): DiscoveryAggregate {
  const interestingSet = new Set(interestingTypes);
  const interestingEventCounts = Object.fromEntries(
    interestingTypes.map((type) => [type, 0]),
  ) as Record<InterestingEventType, number>;

  const interestingEvents: StripeEventLike[] = [];
  let totalEventsScanned = 0;
  let lastCursor: string | null = null;

  for (const page of pages) {
    const events = extractStripeEvents(page);
    totalEventsScanned += events.length;
    if (page.next_page_starting_after) {
      lastCursor = page.next_page_starting_after;
    }

    for (const event of events) {
      if (!event.type || !interestingSet.has(event.type as InterestingEventType)) {
        continue;
      }

      interestingEventCounts[event.type as InterestingEventType] += 1;
      interestingEvents.push(event);
    }
  }

  return {
    pagesScanned: pages.length,
    totalEventsScanned,
    interestingEventCounts,
    interestingEvents,
    lastCursor,
  };
}
