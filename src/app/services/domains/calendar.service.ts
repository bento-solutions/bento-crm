import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/** What Google reports for a guest. */
export type GuestResponse = 'needsAction' | 'accepted' | 'declined' | 'tentative';
/** LOCAL: only in Bento. SYNCED: also in Google. PENDING: waiting to be sent. ERROR: Google refused it. */
export type EventSync = 'LOCAL' | 'SYNCED' | 'PENDING' | 'ERROR';
export type FeedSource = 'TASK' | 'MISSION' | 'TAX' | 'LEAVE' | 'SICK_LEAVE' | 'INVOICE' | 'BILL';
export type GoogleConnection = 'NONE' | 'CONNECTED' | 'NEEDS_RECONNECT' | 'DISCONNECTED';

export interface CalendarGuest {
  email: string;
  name?: string | null;
  response?: GuestResponse | null;
}

/** The JSON API omits null fields, so every nullable field is optional here. */
export interface CalendarEvent {
  id: string;
  title: string;
  description?: string | null;
  location?: string | null;
  allDay: boolean;
  /** ISO instants. */
  start: string;
  end: string;
  /** All-day events only: first and last day, both included. */
  startDate?: string | null;
  endDate?: string | null;
  timeZone: string;
  guests: CalendarGuest[];
  relatedEntityType?: 'PARTNER' | 'DEAL' | null;
  relatedEntityId?: string | null;
  relatedName?: string | null;
  origin: 'BENTO' | 'GOOGLE';
  googleLink?: string | null;
  sync: EventSync;
  syncError?: string | null;
  createdBy?: string | null;
  updatedAt: string;
}

export interface CalendarEventRequest {
  title: string;
  description?: string | null;
  location?: string | null;
  allDay: boolean;
  /** Timed events: ISO date-times with their offset. */
  start?: string | null;
  end?: string | null;
  /** All-day events: yyyy-mm-dd, the last day included. */
  startDate?: string | null;
  endDate?: string | null;
  guests: { email: string; name?: string | null }[];
  relatedEntityType?: 'PARTNER' | 'DEAL' | null;
  relatedEntityId?: string | null;
}

/** A dated item of another module, read-only. */
export interface CalendarFeedItem {
  source: FeedSource;
  id: string;
  title?: string | null;
  kind?: string | null;
  start: string;
  end: string;
  status?: string | null;
  partnerId?: string | null;
  partnerName?: string | null;
  person?: string | null;
  amount?: number | null;
}

export interface GoogleCalendarStatus {
  /** Whether the server has Google credentials at all. */
  configured: boolean;
  status: GoogleConnection;
  email?: string | null;
  connectedAt?: string | null;
  lastSyncAt?: string | null;
  lastSyncOk?: boolean | null;
  lastSyncError?: string | null;
  pending: number;
}

/** The calendar: events, the other modules' dated items, and the Google account (backend: CalendarController). */
@Injectable({ providedIn: 'root' })
export class CalendarApi extends BaseApiService {
  events(from: string, to: string): Observable<CalendarEvent[]> {
    return this.get('/calendar/events', { from, to });
  }

  feed(from: string, to: string): Observable<CalendarFeedItem[]> {
    return this.get('/calendar/feed', { from, to });
  }

  save(body: CalendarEventRequest, id?: string): Observable<CalendarEvent> {
    return id ? this.put(`/calendar/events/${id}`, body) : this.post('/calendar/events', body);
  }

  remove(id: string): Observable<void> {
    return this.delete(`/calendar/events/${id}`);
  }

  google(): Observable<GoogleCalendarStatus> {
    return this.get('/calendar/google');
  }

  connectUrl(): Observable<{ url: string }> {
    return this.get('/calendar/google/connect-url');
  }

  connect(code: string, state: string): Observable<GoogleCalendarStatus> {
    return this.post('/calendar/google/callback', { code, state });
  }

  disconnect(): Observable<GoogleCalendarStatus> {
    return this.delete('/calendar/google');
  }

  sync(): Observable<GoogleCalendarStatus> {
    return this.post('/calendar/google/sync', {});
  }
}
