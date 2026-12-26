// Real-time food order events (owner request 2026-12-24): when a guest places an order, or staff change one, every open
// Food Orders page and dashboard of that hotel (location) hears about it at once over a Server-Sent Events stream.
// Events are kept in memory per API process and carry no guest contact details; each stream only ever receives the
// events of the location of the signed-in user's session. Pages also refresh on a timer, so nothing is lost if a
// stream drops or the API runs as several processes.
import { Injectable } from '@nestjs/common';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';
import type { FoodOrderLiveEvent } from '@hms/shared';

interface Envelope {
  locationId: string;
  event: FoodOrderLiveEvent;
}

export interface SseMessage {
  type?: string;
  data: string | object;
}

// How often an idle stream sends a keep-alive (proxies close silent connections).
const KEEP_ALIVE_MS = 25_000;

@Injectable()
export class FoodOrderEvents {
  private readonly events = new Subject<Envelope>();

  publish(locationId: string, event: FoodOrderLiveEvent): void {
    this.events.next({ locationId, event });
  }

  // The stream of one location: its order events, and a keep-alive.
  stream(locationId: string): Observable<SseMessage> {
    const orders = this.events.pipe(
      filter((envelope) => envelope.locationId === locationId),
      map((envelope): SseMessage => ({ type: 'food-order', data: envelope.event })),
    );
    const keepAlive = interval(KEEP_ALIVE_MS).pipe(map((): SseMessage => ({ type: 'ping', data: '{}' })));
    return merge(orders, keepAlive);
  }
}
