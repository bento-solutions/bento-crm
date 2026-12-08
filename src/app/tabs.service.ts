import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { CrmStateService } from './services/crm-state.service';
import { WhatsAppInboxStore } from './services/domains/whatsapp-inbox.service';
import { DEFAULT_VISIBLE_MAIN, MAIN_TABS, MAX_VISIBLE_MAIN, MainKey, MainTab, SETTINGS_PILLS, SubPill, pillScore } from './tabs';

/** Browser storage key of the parent modules shown in the top bar. */
const VISIBLE_KEY = 'bento_topbar_modules';

/** Tracks which parent module and which sub-tab pill the current URL belongs to. */
@Injectable({ providedIn: 'root' })
export class TabsService {
  private router = inject(Router);
  private state = inject(CrmStateService);
  private inbox = inject(WhatsAppInboxStore);

  readonly path = signal('/');
  readonly tab = signal<string | null>(null);
  /** The tab the user last chose, for pages that sit under two tabs (checklists, brands). */
  private readonly preferred = signal<MainKey | null>(null);

  constructor() {
    this.track(this.router.url);
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(e => this.track((e as NavigationEnd).urlAfterRedirects));
  }

  private track(url: string): void {
    const [path, query] = url.split('#')[0].split('?');
    this.path.set(path || '/');
    this.tab.set(new URLSearchParams(query ?? '').get('tab'));
  }

  prefer(key: MainKey): void { this.preferred.set(key); }
  /** A pill keeps its parent module, also for a page two modules share (Partner groups) or a settings page (Warehouses). */
  stayInModule(): void { const m = this.activeMain(); if (m) this.preferred.set(m.key); }

  /** Parent modules the user keeps in the top bar (at most five), remembered in this browser. */
  readonly visibleKeys = signal<MainKey[]>(readVisible());
  /** The visible parents, in the product's order. */
  readonly visibleMains = computed(() => MAIN_TABS.filter(t => this.visibleKeys().includes(t.key)));
  /** The current page belongs to a parent that is not in the top bar: the "more" button shows it. */
  readonly activeHidden = computed(() => { const m = this.activeMain(); return !!m && !this.visibleKeys().includes(m.key); });

  isVisible(key: MainKey): boolean { return this.visibleKeys().includes(key); }
  /** Another parent may be shown only while fewer than five are. */
  canShow(key: MainKey): boolean { return this.isVisible(key) || this.visibleKeys().length < MAX_VISIBLE_MAIN; }
  /** At least one parent stays in the top bar. */
  canHide(key: MainKey): boolean { return this.isVisible(key) && this.visibleKeys().length > 1; }

  /** Shows or hides a parent module in the top bar; false when the limit refuses it. */
  setVisible(key: MainKey, on: boolean): boolean {
    if (on ? !this.canShow(key) : !this.canHide(key)) return this.isVisible(key) === on;
    const next = on ? [...this.visibleKeys(), key] : this.visibleKeys().filter(k => k !== key);
    this.visibleKeys.set(next);
    try { localStorage.setItem(VISIBLE_KEY, JSON.stringify(next)); } catch { /* private mode: kept for this visit */ }
    return true;
  }

  canSee(p: SubPill): boolean {
    if (p.permission && !this.state.currentUserPermissions()[p.permission]) return false;
    if (!p.authority) return true;
    const needed = Array.isArray(p.authority) ? p.authority : [p.authority];
    return needed.some(a => this.state.hasAuthority(a));
  }

  readonly inSettings = computed(() => {
    const p = this.path();
    // A settings page opened from a module's pills (Warehouses) keeps that module's pills.
    return (p === '/settings' || p.startsWith('/settings/') || p === '/profile') && !this.activeMain();
  });

  readonly activeMain = computed<MainTab | null>(() => {
    const path = this.path(), tab = this.tab();
    const hits = MAIN_TABS.filter(t => t.pills.some(p => pillScore(p, path, tab) > 0));
    if (!hits.length) return null;
    const pref = hits.find(t => t.key === this.preferred());
    if (pref) return pref;
    if (path.startsWith('/settings') || path === '/profile') return null;
    return hits[0];
  });

  readonly pills = computed<SubPill[]>(() => {
    const main = this.activeMain();
    const list = main ? main.pills : (this.path().startsWith('/settings') || this.path() === '/profile') ? SETTINGS_PILLS : [];
    return list.filter(p => this.canSee(p));
  });

  readonly activePill = computed<SubPill | null>(() => {
    const path = this.path(), tab = this.tab();
    let best: SubPill | null = null, score = 0;
    for (const p of this.pills()) { const s = pillScore(p, path, tab); if (s > score) { best = p; score = s; } }
    return best;
  });

  /** Where a main tab leads: its first pill the user may see. */
  entry(main: MainTab): { route: string; query: Record<string, string> | null } {
    const p = main.pills.find(x => this.canSee(x)) ?? main.pills[0];
    return { route: p.route, query: this.query(p) };
  }

  /** The pill's live count (unread WhatsApp conversations on Inbox); 0 shows nothing. */
  badge(p: SubPill): number {
    return p.badge === 'inboxUnread' ? this.inbox.unread().conversations : 0;
  }

  query(p: SubPill): Record<string, string> | null {
    return p.tab && !p.defaultTab ? { tab: p.tab } : null;
  }
}

function readVisible(): MainKey[] {
  try {
    const saved = JSON.parse(localStorage.getItem(VISIBLE_KEY) ?? 'null') as unknown;
    if (Array.isArray(saved)) {
      const keys = MAIN_TABS.map(t => t.key).filter(k => saved.includes(k)).slice(0, MAX_VISIBLE_MAIN);
      if (keys.length) return keys;
    }
  } catch { /* unreadable: use the default */ }
  return [...DEFAULT_VISIBLE_MAIN];
}
