import { useEffect } from 'react';
import {
  trackPublicEvent,
  trackReturningSessionIfNeeded,
} from '../../services/trackingClient.js';

export function usePublicPageTracking({ eventType, page, metadata } = {}) {
  const serializedMetadata = metadata ? JSON.stringify(metadata) : '';

  useEffect(() => {
    if (!eventType) return;
    const parsedMetadata = serializedMetadata ? JSON.parse(serializedMetadata) : undefined;
    trackReturningSessionIfNeeded({ targetEventType: eventType, page });
    trackPublicEvent({
      eventType,
      page,
      metadata: parsedMetadata,
    });
  }, [eventType, page, serializedMetadata]);
}
