import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CrmStateService, Customer360View } from '../../services/crm-state.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { identityColor } from '../../shared/ui/identity-color';
import { AvatarComponent } from '../../kit/avatar.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';

/** One customer's unified profile: identity, sources, orders, schedule and pipeline by stage. Logic carried over from bento-crm. */
@Component({
  selector: 'app-customer-360',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AvatarComponent, IconComponent, EmptyStateComponent],
  host: { class: 'block' },
  template: `
    <div class="grid grid-cols-1 gap-2 min-[1024px]:grid-cols-12">

      <div class="flex flex-col gap-2 min-[1024px]:col-span-5">
        <section class="card flex flex-col items-center px-5 py-6 text-center">
          <app-avatar [text]="initials()" [size]="96" tone="dark" />
          <h2 class="card-title mt-4">{{ view().partner.name }}</h2>
          <p class="card-desc mt-1">{{ jobTitle() }}</p>
        </section>

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'nx.msc.c360.details' | translate }}</h2>
          <dl class="m-0 mt-3 grid gap-1">
            @for (f of fields(); track f.label) {
              <div class="tile-white flex items-center gap-3 px-3 py-2.5">
                <app-icon [name]="f.icon" class="flex-none text-secondary" />
                <div class="min-w-0 flex-1">
                  <dt class="text-[11px] text-secondary">{{ f.label }}</dt>
                  <dd class="m-0 truncate text-[14px] font-medium" [class.num]="f.num">{{ f.value }}</dd>
                </div>
              </div>
            }
            <div class="tile-white flex items-start gap-3 px-3 py-2.5">
              <app-icon name="hub" class="mt-0.5 flex-none text-secondary" />
              <div class="min-w-0 flex-1">
                <dt class="text-[11px] text-secondary">{{ 'nx.msc.c360.sources' | translate }}</dt>
                <dd class="m-0 mt-1 flex flex-wrap gap-1.5">
                  @for (src of sources(); track src) {
                    <span class="chip chip-neutral h-7 gap-1.5 px-2.5"><app-icon [name]="sourceIcon(src)" [size]="14" />{{ sourceLabel(src) }}</span>
                  } @empty { <span class="text-[14px] font-medium">—</span> }
                </dd>
              </div>
            </div>
            <div class="tile-white flex items-center gap-3 px-3 py-2.5">
              <app-icon name="calendar_month" class="flex-none text-secondary" />
              <div class="min-w-0 flex-1">
                <dt class="text-[11px] text-secondary">{{ 'nx.msc.c360.lastContacted' | translate }}</dt>
                <dd class="num m-0 truncate text-[14px] font-medium">{{ lastContactedText() }}</dd>
              </div>
            </div>
          </dl>
        </section>
      </div>

      <div class="flex flex-col gap-2 min-[1024px]:col-span-7">
        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'nx.msc.c360.history' | translate }}</h2>
          <div class="mt-3 grid grid-cols-1 gap-1 min-[640px]:grid-cols-2">
            @for (order of recentOrders(); track order.id) {
              <div class="tile-white flex min-h-[132px] flex-col justify-between px-4 py-3.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="num text-[11px] text-secondary">{{ order.date ? shortDate(order.date) : '—' }}</p>
                    <p class="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug" [title]="order.title">{{ order.title }}</p>
                  </div>
                  <span class="chip flex-none" [class]="dealCardClass(order.stage)">{{ stageLabel(order.stage) }}</span>
                </div>
                <div class="mt-3 flex items-end justify-between gap-2">
                  <span class="num text-[22px] font-medium leading-none">{{ formatCurrencyWithoutSymbol(order.amount) }}<span class="text-[12px] text-secondary"> {{ currencySymbol() }}</span></span>
                  <div class="flex -space-x-2 rtl:space-x-reverse">
                    @for (member of teamMembers().slice(0, 3); track member.name) {
                      <span class="grid size-6 place-items-center rounded-full border-2 border-white text-[9px] font-semibold text-white" [style.background]="member.color" [title]="member.name">{{ member.initials }}</span>
                    }
                  </div>
                </div>
              </div>
            } @empty {
              <div class="col-span-full"><app-empty-state icon="history" [title]="'nx.msc.c360.noHistory' | translate" [text]="'nx.msc.c360.noHistoryText' | translate" /></div>
            }
          </div>
        </section>

        <div class="grid grid-cols-1 gap-2 min-[640px]:grid-cols-2">
          <section class="card px-5 py-4">
            <h2 class="card-title">{{ 'nx.msc.c360.schedule' | translate }}</h2>
            <div class="mt-3 grid gap-1">
              @for (item of scheduleItems(); track item.id) {
                <div class="tile-white flex items-center gap-3 px-3 py-2.5">
                  <span class="num grid size-9 flex-none place-items-center rounded-full text-[12px] font-semibold" [class]="scheduleTone(item)">{{ item.dateLabel.slice(8, 10) }}</span>
                  <div class="min-w-0 flex-1">
                    <span class="block truncate text-[13px] font-semibold">{{ item.title }}</span>
                    <span class="text-[11px] text-secondary">{{ scheduleStatus(item.status) }}</span>
                  </div>
                </div>
              } @empty {
                <app-empty-state icon="event_available" [compact]="true" [title]="'nx.msc.c360.noSchedule' | translate" />
              }
            </div>
          </section>

          <section class="card px-5 py-4">
            <h2 class="card-title">{{ 'nx.msc.c360.funnel' | translate }}</h2>
            <p class="mt-3"><span class="chip chip-neutral">{{ 'nx.msc.c360.totalPipeline' | translate }}</span></p>
            <p class="num mt-2 text-[34px] font-medium leading-none">{{ formatCurrencyWithoutSymbol(totalValue()) }}<span class="text-[16px] text-muted">{{ currencySymbol() }}</span></p>
            <p class="num mt-1 text-[12px] text-secondary">{{ 'nx.msc.c360.weighted' | translate: { amount: formatCurrency(weightedValue()) } }}</p>
            <div class="mt-3 grid gap-1">
              @for (item of stageBreakdown(); track item.stage) {
                <div class="tile-white flex items-center justify-between gap-2 px-3 py-2.5">
                  <div class="min-w-0">
                    <span class="block truncate text-[11px] text-secondary">{{ stageLabel(item.stage) }}</span>
                    <span class="num text-[13px] font-semibold">{{ formatCurrency(item.value) }}</span>
                  </div>
                  <span class="chip chip-neutral num flex-none">{{ item.count }}</span>
                </div>
              }
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
})
export class Customer360Component {
  state = inject(CrmStateService);
  view = input.required<Customer360View>();

  primaryContact = computed(() => this.view().contacts[0] ?? null);

  initials = computed(() => {
    const name = this.view().partner.name;
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  });

  jobTitle = computed(() => this.primaryContact()?.jobTitle || this.t('nx.e.type.Customer'));

  firstName = computed(() => {
    const contact = this.primaryContact();
    if (contact) {
      const parts = contact.name.trim().split(/\s+/);
      return parts[0] || '—';
    }
    const parts = this.view().partner.name.trim().split(/\s+/);
    return parts[0] || '—';
  });

  lastName = computed(() => {
    const contact = this.primaryContact();
    if (contact) {
      const parts = contact.name.trim().split(/\s+/);
      return parts.length > 1 ? parts.slice(1).join(' ') : '—';
    }
    const parts = this.view().partner.name.trim().split(/\s+/);
    return parts.length > 1 ? parts.slice(1).join(' ') : '—';
  });

  sources = computed(() => {
    const set = new Set<string>();
    const partner = this.view().partner;
    if (partner.source) set.add(partner.source);
    for (const o of this.view().orders) {
      const deal = this.state.deals().find(d => d.id === o.id);
      if (deal?.activityLog) {
        if (deal.activityLog.calls.length) set.add('Call');
        if (deal.activityLog.emails.length) set.add('Email');
        if (deal.activityLog.meetings.some(m => m.type === 'teams')) set.add('Teams');
        if (deal.activityLog.meetings.some(m => m.type === 'in-person' || m.type === 'demo')) set.add('In-Person');
      }
    }
    if (this.view().tickets.length) set.add('Support');
    return Array.from(set);
  });

  /** The most recent interaction date, or '' when there is none. */
  lastContacted = computed(() => {
    const dates: string[] = [];
    for (const o of this.view().orders) {
      if (o.date) dates.push(o.date);
      const deal = this.state.deals().find(d => d.id === o.id);
      if (deal?.activityLog) {
        for (const c of deal.activityLog.calls) dates.push(c.date);
        for (const e of deal.activityLog.emails) dates.push(e.date);
        for (const m of deal.activityLog.meetings) dates.push(m.date);
      }
    }
    for (const m of this.view().meetings) dates.push(m.date);
    if (!dates.length) return '';
    return [...dates].sort().reverse()[0];
  });

  recentOrders = computed(() => {
    return [...this.view().orders]
      .sort((a, b) => {
        if (!a.date && !b.date) return 0;
        if (!a.date) return 1;
        if (!b.date) return -1;
        return b.date.localeCompare(a.date);
      })
      .slice(0, 6);
  });

  teamMembers = computed(() => {
    const set = new Set<string>();
    const partnerId = this.view().partner.id;
    for (const o of this.view().orders) {
      const deal = this.state.deals().find(d => d.id === o.id);
      if (deal?.salesPerson) set.add(deal.salesPerson);
      if (deal?.activityLog) {
        for (const m of deal.activityLog.meetings) {
          for (const a of m.attendees) set.add(a);
        }
        for (const c of deal.activityLog.calls) set.add(c.callerName);
      }
    }
    for (const t of this.state.tickets().filter(tk => tk.partnerId === partnerId)) {
      if (t.assignedTo) set.add(t.assignedTo);
    }
    return Array.from(set).map(name => {
      const user = this.state.users().find(
        u => u.displayName === name || u.displayName.includes(name) || name.includes(u.displayName)
      );
      if (user) {
        const team = this.state.teams().find(t => t.id === user.teamId);
        return {
          name: user.displayName,
          initials: user.initials,
          color: user.avatarColor,
          role: team?.name || user.jobTitle || ''
        };
      }
      const initials = name.split(/\s+/).filter(Boolean).map(p => p[0]).join('').toUpperCase().slice(0, 2);
      return { name, initials, color: identityColor(name), role: '' };
    });
  });

  scheduleItems = computed(() => {
    const partnerId = this.view().partner.id;
    const items: { id: string; title: string; dateLabel: string; type: 'task' | 'meeting'; status?: string }[] = [];

    for (const t of this.state.tasks()) {
      if (t.relatedEntityId === partnerId) {
        items.push({ id: t.id, title: t.title, dateLabel: t.createdAt, type: 'task', status: t.status });
      }
    }
    for (const o of this.view().orders) {
      const deal = this.state.deals().find(d => d.id === o.id);
      if (deal?.activityLog) {
        for (const m of deal.activityLog.meetings) {
          if (!items.some(i => i.title === m.title)) {
            items.push({ id: m.id, title: m.title, dateLabel: m.date + ' · ' + m.time, type: 'meeting' });
          }
        }
      }
    }
    return items.sort((a, b) => b.dateLabel.localeCompare(a.dateLabel));
  });

  weightedValue = computed(() => {
    return Math.round(this.view().orders.reduce((sum, o) => sum + o.amount * this.stageWeight(o.stage), 0));
  });

  totalValue = computed(() => this.view().orders.reduce((sum, o) => sum + o.amount, 0));

  stageBreakdown = computed(() => {
    const map = new Map<string, { value: number; count: number }>();
    for (const o of this.view().orders) {
      const entry = map.get(o.stage) || { value: 0, count: 0 };
      entry.value += o.amount;
      entry.count += 1;
      map.set(o.stage, entry);
    }
    return Array.from(map.entries()).map(([stage, data]) => ({ stage, value: data.value, count: data.count }));
  });

  formatCurrency(value: number) {
    const cur = this.state.globalCurrency();
    const locale = cur === 'MAD' ? 'fr-MA' : cur === 'EUR' ? 'fr-FR' : 'en-US';
    return new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(value);
  }

  stageWeight(stage: string): number {
    switch (stage) {
      case 'Closed Won': return 1;
      case 'Invoiced': return 0.95;
      case 'Awaiting Invoicing': return 0.9;
      case 'Confirmed': return 0.85;
      case 'Proposal sent': return 0.5;
      case 'New': return 0.2;
      case 'Closed Lost': return 0;
      default: return 0.3;
    }
  }

  sourceIcon(source: string): string {
    switch (source) {
      case 'LinkedIn': return 'business';
      case 'Call': return 'call';
      case 'Email': return 'mail';
      case 'Teams': return 'video_camera_front';
      case 'In-Person': return 'location_on';
      case 'Support': return 'headset_mic';
      case 'Website form': return 'public';
      case 'Referral': return 'group_add';
      case 'Marketing campaign': return 'campaign';
      default: return 'source';
    }
  }

  /** Chip classes of the new kit for a deal stage (same grouping as the old badge classes). */
  dealCardClass(stage: string): string {
    switch (stage) {
      case 'Closed Won': return 'chip-pos';
      case 'Confirmed':
      case 'Invoiced': return 'chip-axis';
      case 'Awaiting Invoicing': return 'chip-neutral text-conf-mid';
      case 'Proposal sent': return 'chip-axis';
      case 'New': return 'chip-neutral';
      case 'Closed Lost': return 'chip-neg';
      default: return 'chip-neutral';
    }
  }

  formatCurrencyWithoutSymbol(value: number) {
    const cur = this.state.globalCurrency();
    const locale = cur === 'MAD' ? 'fr-MA' : cur === 'EUR' ? 'fr-FR' : 'en-US';
    return new Intl.NumberFormat(locale, { style: 'decimal', maximumFractionDigits: 0 }).format(value);
  }

  currencySymbol(): string {
    const cur = this.state.globalCurrency();
    if (cur === 'MAD') return ' DH';
    if (cur === 'EUR') return '€';
    return '$';
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private t = (key: string, params?: Record<string, string | number>) => { this.i18n.currentLang(); return this.i18n.t(key, params); };
  /** An enum value under its "nx.e.<group>.<Value>" key, or the value itself when it has none. */
  private enumLabel(group: string, value: string): string {
    const key = `nx.e.${group}.${value.replace(/[^A-Za-z0-9]/g, '')}`;
    const out = this.t(key);
    return out === key ? value : out;
  }

  protected fields = computed(() => [
    { icon: 'person', label: this.t('nx.msc.c360.firstName'), value: this.firstName(), num: false },
    { icon: 'person', label: this.t('nx.msc.c360.lastName'), value: this.lastName(), num: false },
    { icon: 'mail', label: this.t('nx.col.email'), value: this.view().partner.email || '—', num: false },
    { icon: 'call', label: this.t('nx.col.phone'), value: this.view().partner.phone || '—', num: true },
  ]);

  protected stageLabel(stage: string): string { return this.enumLabel('dealStage', stage); }
  protected sourceLabel(source: string): string {
    const own: Record<string, string> = { Call: 'nx.e.act.Call', Email: 'nx.e.act.Email', Teams: 'nx.e.meetingType.teams', 'In-Person': 'nx.e.meetingType.inperson', Support: 'nx.msc.c360.source.support' };
    return own[source] ? this.t(own[source]) : this.enumLabel('source', source);
  }
  protected lastContactedText = computed(() => { const d = this.lastContacted(); return d ? this.shortDate(d, true) : this.t('nx.msc.c360.noContact'); });

  protected shortDate(iso: string, withYear = false): string {
    const d = new Date(iso.length <= 10 ? iso + 'T00:00:00' : iso);
    if (Number.isNaN(d.getTime())) return iso;
    const lang = this.i18n.currentLang();
    return d.toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  }

  protected scheduleTone(item: { type: 'task' | 'meeting'; status?: string }): string {
    if (item.type !== 'task') return 'bg-bar text-black';
    return item.status === 'Completed' ? 'bg-primary text-black' : item.status === 'In Progress' ? 'bg-axis text-black' : 'bg-black text-white';
  }
  protected scheduleStatus(status?: string): string {
    const keys: Record<string, string> = { Completed: 'dashboard.chart.completed', 'In Progress': 'dashboard.chart.inProgress', Pending: 'dashboard.chart.pending' };
    return this.t(status ? keys[status] ?? status : 'nx.e.meetingStatus.scheduled');
  }
}
