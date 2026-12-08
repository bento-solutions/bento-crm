import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { CrmStateService, Deal, Partner, Task } from '../../services/crm-state.service';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { PartnersService } from '../../services/domains/partners.service';
import { DealsService } from '../../services/domains/deals.service';
import { TicketsService } from '../../services/domains/tickets.service';
import { TasksService } from '../../services/domains/tasks.service';
import { DriveApi, DriveFolder, DriveListing } from '../../services/domains/drive.service';
import { Entry, LedgerApi } from '../../services/domains/ledger.service';
import { WhatsAppInboxStore } from '../../services/domains/whatsapp-inbox.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { HeroComponent } from '../../kit/hero.component';
import { SegmentedComponent, SegOption } from '../../kit/segmented.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { AvatarComponent } from '../../kit/avatar.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { integer, moneyParts, shortAge } from '../../kit/money';

type Pattern = 'table' | 'detail' | 'form' | 'board' | 'chat' | 'ledger' | 'calendar' | 'files' | 'settings';
const PATTERNS: Pattern[] = ['table', 'detail', 'form', 'board', 'chat', 'ledger', 'calendar', 'files', 'settings'];
const STAGES: Deal['stage'][] = ['New', 'Proposal sent', 'Confirmed', 'Awaiting Invoicing', 'Invoiced', 'Closed Won', 'Closed Lost'];
const PAGE = 8;
const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Pattern gallery (Phase 1 gate): one finished example of each screen type the reference does not
 * show, assembled only from the kit and filled with the signed-in organisation's real records.
 * Nothing here writes to the API. Development builds only.
 */
@Component({
  selector: 'app-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, TranslatePipe, HeroComponent, SegmentedComponent, PaginatorComponent, AvatarComponent, IconComponent, ToggleComponent],
  templateUrl: './gallery.component.html',
})
export class GalleryComponent {
  protected state = inject(CrmStateService);
  protected i18n = inject(TranslationService);
  protected partners = inject(PartnersService);
  private dealsService = inject(DealsService);
  private ticketsService = inject(TicketsService);
  private tasksService = inject(TasksService);
  private drive = inject(DriveApi);
  private ledger = inject(LedgerApi);
  protected inbox = inject(WhatsAppInboxStore);
  private toasts = inject(ToastService);
  private route = inject(ActivatedRoute);

  protected readonly patterns = PATTERNS;
  protected readonly pageSize = PAGE;
  protected pattern = toSignal(this.route.queryParamMap.pipe(map(q => (PATTERNS.includes(q.get('p') as Pattern) ? q.get('p') : 'table') as Pattern)), { initialValue: 'table' as Pattern });

  // table + detail
  protected query = signal('');
  protected typeFilter = signal('all');
  protected page = signal(0);
  protected picked = signal<string | null>(null);
  // form
  protected form = { name: '', email: '', role: '', phone: '', note: '' };
  protected formToggle = signal(true);
  // ledger
  protected entries = signal<Entry[]>([]);
  protected entryTotal = signal(0);
  protected entriesLoading = signal(false);
  protected openEntry = signal<string | null>(null);
  // calendar
  protected month = signal(0);
  // files
  protected listing = signal<DriveListing | null>(null);
  protected filesLoading = signal(false);
  // settings
  protected section = signal('organization');
  protected readonly settingsSections = [{ key: 'organization', icon: 'apartment' }, { key: 'language', icon: 'translate' }, { key: 'members', icon: 'group' }];
  protected readonly languages: SegOption[] = this.i18n.availableLanguages.map(l => ({ value: l.code, label: l.code.toUpperCase() }));
  private loaded = new Set<Pattern>();

  constructor() {
    effect(() => {
      if (this.state.currentUserStatus() === 'pending') return;
      const p = this.pattern();
      if (this.loaded.has(p)) return;
      this.loaded.add(p);
      if (p === 'table' || p === 'detail' || p === 'board') this.partners.load();
      if (p === 'detail' || p === 'board') this.dealsService.load();
      if (p === 'detail') this.ticketsService.load();
      if (p === 'calendar') this.tasksService.load();
      if (p === 'form') this.resetForm();
      if (p === 'chat' && this.state.hasAuthority('WHATSAPP_READ')) this.inbox.reloadConversations();
      if (p === 'ledger' && this.state.hasAuthority('LEDGER_READ')) {
        this.entriesLoading.set(true);
        this.ledger.entries({}, 0, 12).subscribe({
          next: r => { this.entries.set(r.content ?? []); this.entryTotal.set(r.total_elements ?? 0); this.entriesLoading.set(false); },
          error: () => this.entriesLoading.set(false),
        });
      }
      if (p === 'files' && this.state.hasAuthority('FILES_READ')) this.openFolder(null);
    });
  }

  private t = (key: string, params?: Record<string, string | number>) => { this.i18n.currentLang(); return this.i18n.t(key, params); };
  protected date(iso?: string | null): string { return iso ? new Date(iso).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; }
  protected time(iso?: string | null): string { return iso ? new Date(iso).toLocaleTimeString(this.i18n.currentLang(), { hour: '2-digit', minute: '2-digit' }) : ''; }
  protected age(iso?: string | null): string { return shortAge(iso); }
  protected money(v: number): string { return `${integer(v)} ${this.state.globalCurrency()}`; }
  protected size(bytes?: number | null): string {
    if (!bytes) return '—';
    return bytes < 1024 * 1024 ? `${integer(Math.max(1, bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  // 1. table
  protected typeFilters = computed<SegOption[]>(() => {
    const all = this.partners.allPartners();
    const n = (type: string) => all.filter(p => p.type === type).length;
    return [{ value: 'all', label: this.t('nx.table.all'), count: all.length }, ...(['Customer', 'Prospect', 'Vendor', 'Lead'] as const).map(v => ({ value: v, label: this.t('nx.type.' + v), count: n(v) }))];
  });
  protected filtered = computed(() => {
    const q = this.query().trim().toLowerCase(), type = this.typeFilter();
    return this.partners.allPartners().filter(p => (type === 'all' || p.type === type) && (!q || p.name?.toLowerCase().includes(q) || p.email?.toLowerCase().includes(q) || p.city?.toLowerCase().includes(q)));
  });
  protected pageRows = computed(() => { const s = Math.min(this.page(), Math.max(0, Math.ceil(this.filtered().length / PAGE) - 1)) * PAGE; return this.filtered().slice(s, s + PAGE); });
  protected open(p: Partner): void { this.picked.set(p.id); this.toasts.show(this.t('nx.gallery.picked', { name: p.name }), { type: 'success' }); }

  // 2. detail
  protected partner = computed(() => this.partners.allPartners().find(p => p.id === this.picked()) ?? this.partners.allPartners()[0] ?? null);
  protected facts = computed(() => {
    const p = this.partner();
    if (!p) return [];
    return [
      { label: this.t('nx.col.email'), value: p.email || '—' }, { label: this.t('nx.col.phone'), value: p.phone || '—' },
      { label: this.t('nx.col.city'), value: p.city || '—' }, { label: this.t('nx.col.source'), value: p.source || '—' },
      { label: this.t('nx.col.score'), value: p.score === undefined || p.score === null ? '—' : String(p.score) }, { label: this.t('nx.col.created'), value: this.date(p.createdAt) },
    ];
  });
  protected partnerDeals = computed(() => this.dealsService.allDeals().filter(d => d.partnerId === this.partner()?.id).slice(0, 6));
  protected partnerTickets = computed(() => this.ticketsService.allTickets().filter(t => (t.partnerId ?? t.relatedPartnerId) === this.partner()?.id).slice(0, 5));

  // 3. form
  protected resetForm(): void {
    const me = this.state.users().find(u => u.id === this.state.currentUserId());
    this.form = { name: me?.displayName ?? '', email: me?.email ?? '', role: me?.roleId ?? '', phone: me?.phone ?? '', note: '' };
  }
  /** The gallery never writes: actions only say so. */
  protected demo(): void { this.toasts.show(this.t('nx.gallery.readOnly'), { type: 'info' }); }

  // 4. board
  protected columns = computed(() => STAGES.map(stage => {
    const deals = this.dealsService.allDeals().filter(d => d.stage === stage);
    return { stage, deals, total: deals.reduce((s, d) => s + (d.amount || 0), 0) };
  }));
  protected partnerName(id: string): string { return this.partners.allPartners().find(p => p.id === id)?.name ?? '—'; }

  // 6. ledger
  protected toggleEntry(id: string): void { this.openEntry.set(this.openEntry() === id ? null : id); }

  // 7. calendar
  private monthStart = computed(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + this.month(), 1); });
  protected monthLabel = computed(() => this.monthStart().toLocaleDateString(this.i18n.currentLang(), { month: 'long', year: 'numeric' }));
  protected weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(this.i18n.currentLang(), { weekday: 'short' })));
  protected cells = computed(() => {
    const first = this.monthStart();
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7)); // Monday first
    const byDay = new Map<string, Task[]>();
    for (const t of this.tasksService.allTasks()) { if (!t.dueDate) continue; const k = t.dueDate.slice(0, 10); byDay.set(k, [...(byDay.get(k) ?? []), t]); }
    const today = dayKey(new Date());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const key = dayKey(d);
      return { key, day: d.getDate(), inMonth: d.getMonth() === first.getMonth(), today: key === today, tasks: byDay.get(key) ?? [] };
    });
  });
  protected shiftMonth(by: number): void { this.month.update(m => m + by); }

  // 8. files
  protected openFolder(f: DriveFolder | null): void {
    this.filesLoading.set(true);
    this.drive.list({ folderId: f?.id ?? null, page: 0, size: 12 }).subscribe({
      next: l => { this.listing.set(l); this.filesLoading.set(false); },
      error: () => this.filesLoading.set(false),
    });
  }

  protected hero = computed(() => {
    const p = this.pattern();
    const figure = this.t('nx.gallery.' + p);
    switch (p) {
      case 'table': return { figure, trailing: ' ' + integer(this.filtered().length), action: this.t('nx.gallery.action.table') };
      case 'detail': return { figure, trailing: '', action: this.t('nx.gallery.action.detail') };
      case 'board': { const m = moneyParts(this.dealsService.allDeals().reduce((s, d) => s + (d.amount || 0), 0), this.state.globalCurrency()); return { figure: m.figure, trailing: m.trailing, action: this.t('nx.gallery.action.board') }; }
      case 'chat': return { figure, trailing: ' ' + integer(this.inbox.unread().conversations), action: '' };
      case 'ledger': return { figure, trailing: ' ' + integer(this.entryTotal()), action: this.t('nx.gallery.action.ledger') };
      case 'calendar': return { figure, trailing: ' ' + integer(this.cells().reduce((s, c) => s + (c.inMonth ? c.tasks.length : 0), 0)), action: this.t('nx.gallery.action.calendar') };
      case 'files': return { figure, trailing: ' ' + integer(this.listing()?.totalFiles ?? 0), action: this.t('nx.gallery.action.files') };
      default: return { figure, trailing: '', action: '' };
    }
  });
}
