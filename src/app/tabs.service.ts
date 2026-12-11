import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { CrmStateService } from './services/crm-state.service';
import { WhatsAppInboxStore } from './services/domains/whatsapp-inbox.service';
import { DEFAULT_VISIBLE_MAIN, MAIN_TABS, MAX_VISIBLE_MAIN, MainKey, MainTab, SETTINGS_PILLS, SubPill, pillScore } from './tabs';

/** Browser storage key of the module tabs open in the top bar, in their order. */
const VISIBLE_KEY = 'bento_topbar_tabs_v3';
/** The modules ticked before tabs existed: they become the first open tabs. */
const TICKED_KEY = 'bento_topbar_modules';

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
    // A module reached another way (a voice command, search, a link) opens its tab, as a browser opens a new tab.
    effect(() => {
      const m = this.activeMain();
      if (m && !untracked(() => this.visibleKeys()).includes(m.key) && !untracked(() => this.closing)) this.save([...untracked(() => this.visibleKeys()), m.key]);
    });
  }

  /** Set while a tab is closing and the page moves to its neighbour, so the closing tab does not reopen. */
  private closing: MainKey | null = null;

  private track(url: string): void {
    const [path, query] = url.split('#')[0].split('?');
    this.path.set(path || '/');
    this.tab.set(new URLSearchParams(query ?? '').get('tab'));
  }

  prefer(key: MainKey): void { this.preferred.set(key); }
  /** A pill keeps its parent module, also for a page two modules share (Partner groups) or a settings page (Warehouses). */
  stayInModule(): void { const m = this.activeMain(); if (m) this.preferred.set(m.key); }

  /** Module tabs open in the top bar, in the order the user arranged them, remembered in this browser. */
  readonly visibleKeys = signal<MainKey[]>(readVisible());
  /** The open tabs, in their order. */
  readonly visibleMains = computed(() => this.visibleKeys().map(k => MAIN_TABS.find(t => t.key === k)).filter((t): t is MainTab => !!t));
  /** Modules not open as tabs, offered by "+". */
  readonly closedMains = computed(() => MAIN_TABS.filter(t => !this.visibleKeys().includes(t.key)));
  /** The current page belongs to a parent that is not in the top bar: the "more" button shows it. */
  readonly activeHidden = computed(() => { const m = this.activeMain(); return !!m && !this.visibleKeys().includes(m.key); });

  isVisible(key: MainKey): boolean { return this.visibleKeys().includes(key); }
  /** Another parent may be shown while fewer than the limit are. */
  canShow(key: MainKey): boolean { return this.isVisible(key) || this.visibleKeys().length < MAX_VISIBLE_MAIN; }
  /** At least one parent stays in the top bar. */
  canHide(key: MainKey): boolean { return this.isVisible(key) && this.visibleKeys().length > 1; }

  /** Opens a module's tab (at the end) or closes it; false when refused (the last tab stays open). */
  setVisible(key: MainKey, on: boolean): boolean {
    if (on ? !this.canShow(key) : !this.canHide(key)) return this.isVisible(key) === on;
    this.save(on ? [...this.visibleKeys(), key] : this.visibleKeys().filter(k => k !== key));
    return true;
  }

  /**
   * Closes a tab. Closing the tab on screen first opens its neighbour (the one to its right, else to its
   * left), as a browser does; returns where to go then, or null when the tab was not on screen.
   */
  close(key: MainKey): { route: string; query: Record<string, string> | null } | null {
    if (!this.canHide(key)) return null;
    const keys = this.visibleKeys();
    const i = keys.indexOf(key);
    const onScreen = this.activeMain()?.key === key;
    this.save(keys.filter(k => k !== key));
    if (!onScreen) return null;
    const next = MAIN_TABS.find(t => t.key === (keys[i + 1] ?? keys[i - 1]));
    if (!next) return null;
    this.closing = key;
    this.preferred.set(next.key);
    return this.entry(next);
  }

  /** The page has moved to the neighbour of a closed tab. */
  closed(): void { this.closing = null; }

  /** Moves a tab to another place among the open tabs. */
  move(key: MainKey, to: number): void {
    const keys = this.visibleKeys().filter(k => k !== key);
    if (keys.length === this.visibleKeys().length) return;
    keys.splice(Math.max(0, Math.min(to, keys.length)), 0, key);
    this.save(keys);
  }

  private save(keys: MainKey[]): void {
    this.visibleKeys.set(keys);
    try { localStorage.setItem(VISIBLE_KEY, JSON.stringify(keys)); } catch { /* private mode: kept for this visit */ }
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
  const known = (saved: unknown, keepOrder: boolean): MainKey[] => {
    if (!Array.isArray(saved)) return [];
    const all = MAIN_TABS.map(t => t.key);
    const list = keepOrder ? saved.filter((k): k is MainKey => all.includes(k)) : all.filter(k => saved.includes(k));
    return [...new Set(list)];
  };
  try {
    const tabs = known(JSON.parse(localStorage.getItem(VISIBLE_KEY) ?? 'null'), true);
    if (tabs.length) return tabs;
    // First visit with tabs: the modules ticked before are the open tabs.
    const ticked = known(JSON.parse(localStorage.getItem(TICKED_KEY) ?? 'null'), false);
    if (ticked.length) return ticked;
  } catch { /* unreadable: use the default */ }
  return [...DEFAULT_VISIBLE_MAIN];
}
