import { Component, DestroyRef, OnDestroy, inject, signal, computed, effect } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmStateService, Lead, LeadActivity, LeadAttachment } from '../services/crm-state.service';
import { ApiService } from '../services/api.service';
import { WhatsAppInboxStore } from '../services/domains/whatsapp-inbox.service';
import { TranslationService } from '../services/translation.service';
import { WaThreadComponent } from '../shared/whatsapp/wa-thread.component';
import { WaComposerComponent } from '../shared/whatsapp/wa-composer.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { AvatarComponent } from '../kit/avatar.component';
import { IconComponent } from '../kit/icon.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { buildLeadFacts, LeadFactBlock } from './partners/lead-facts';

/** One lead on its own page: header, four figures, then Info / Activities / Attachments / Status history / WhatsApp. Logic carried over from bento-crm. */
@Component({
  selector: 'app-lead-detail',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, AvatarComponent, IconComponent, SegmentedComponent, WaThreadComponent, WaComposerComponent],
  template: `
    @if (lead(); as lead) {
      <app-page [label]="lead.name" [figure]="'' + (lead.score || 0)" [trailing]="' ' + ('nx.p.ld.scoreOf' | translate)"
        [action]="lead.status !== 'Converted' ? ('nx.p.ld.toProspect' | translate) : ''" (act)="convertToProspect(lead)">
        <a routerLink="/partners" class="btn btn-white btn-sm mb-2 self-start"><app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'nx.p.ld.back' | translate }}</a>

        <section class="card flex flex-wrap items-center gap-3 px-5 py-4">
          <app-avatar [name]="lead.name" [size]="52" [square]="true" tone="dark" />
          <!-- A 14rem basis, not 0: with a zero basis the row never wraps and the name is squeezed beside the status picker. -->
          <div class="min-w-0 flex-[1_1_14rem]">
            <h2 class="card-title truncate">{{ lead.name }}</h2>
            <p class="card-desc truncate"><span class="num">#{{ lead.id.slice(0, 8) }}</span> • {{ lead.companyName }}</p>
            <p class="mt-1.5 flex flex-wrap gap-1">
              <span class="chip" [class]="statusTone(lead.status)">{{ en('status', lead.status) | translate }}</span>
              <span class="chip chip-neutral">{{ en('priority', lead.priority) | translate }}</span>
              <span class="chip chip-white">{{ en('temp', lead.temperature) | translate }}</span>
            </p>
          </div>
          <label class="flex items-center gap-2"><span class="text-[12px] text-secondary">{{ 'nx.col.status' | translate }}</span>
            <select class="field w-auto bg-white" [ngModel]="lead.status" (ngModelChange)="onStatusChange(lead.id, $event)">
              @for (s of statuses; track s) { <option [value]="s">{{ en('status', s) | translate }}</option> }
            </select></label>
          @if (lead.status !== 'Converted') {
            <button type="button" class="btn btn-white" (click)="markLeadAsLost(lead)"><app-icon name="block" [size]="18" /> {{ 'nx.p.ld.lost' | translate }}</button>
            <button type="button" class="btn btn-white text-danger" (click)="deleteLead(lead)"><app-icon name="delete" [size]="18" /> {{ 'nx.p.ld.delete' | translate }}</button>
          }
        </section>

        <div class="mt-2 grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
          <div class="card flex h-[78px] flex-col justify-between px-5 py-3.5">
            <span class="flex items-center gap-3"><span class="num text-kpi font-medium">{{ lead.score || 0 }}</span>
              <span class="h-1.5 flex-1 overflow-hidden rounded-full bg-tile"><span class="block h-full rounded-full" [class]="scoreTone(lead.score)" [style.inline-size.%]="lead.score || 0"></span></span></span>
            <span class="text-[12px] text-secondary">{{ 'nx.p.ld.score' | translate }}</span>
          </div>
          <div class="card flex h-[78px] flex-col justify-between px-5 py-3.5"><span class="truncate text-kpi font-medium">{{ lead.origin || lead.campaigns?.[0]?.source || '—' }}</span><span class="text-[12px] text-secondary">{{ 'nx.p.col.origin' | translate }}</span></div>
          <div class="card flex h-[78px] flex-col justify-between px-5 py-3.5"><span class="num text-kpi font-medium">{{ lead.probability || '0' }} %</span><span class="text-[12px] text-secondary">{{ 'nx.p.ld.probability' | translate }}</span></div>
          <div class="card flex h-[78px] flex-col justify-between px-5 py-3.5"><span class="num truncate text-kpi font-medium">{{ lead.expectedCloseDate || '—' }}</span><span class="text-[12px] text-secondary">{{ 'nx.p.ld.close' | translate }}</span></div>
        </div>

        <section class="card mt-2 p-3">
          <app-segmented [options]="tabs()" [value]="activeTab()" (valueChange)="pickTab($event, lead.id)" />

          @switch (activeTab()) {
            @case ('info') {
              <div class="grid gap-2 min-[1024px]:grid-cols-2">
              @for (block of facts(lead); track block.title) {
                <section class="card-white mt-2 rounded-[14px] px-5 py-4">
                  <h3 class="text-[13px] font-semibold">{{ block.title | translate }}</h3>
                  <dl class="mt-2 grid gap-x-6 gap-y-2 min-[560px]:grid-cols-2">
                    @for (f of block.rows; track f.label) {
                      <div><dt class="text-[11px] text-secondary">{{ f.label | translate }}</dt>
                        <dd class="text-[13px]">@if (f.href && f.value) { <a class="underline" [href]="f.href" target="_blank" rel="noopener">{{ f.value }}</a> } @else { <span class="inline-flex items-center gap-1.5">@if (f.dot) { <span class="size-2 rounded-full" [style.background]="f.dot"></span> }{{ f.value || '—' }}</span> }</dd></div>
                    }
                  </dl>
                </section>
              }
              </div>
            }
            @case ('activities') {
              <section class="card-white mt-2 rounded-[14px] px-5 py-4">
                <h3 class="text-[13px] font-semibold">{{ 'nx.p.d.potential' | translate }}</h3>
                <dl class="mt-2 grid gap-x-6 gap-y-2 min-[560px]:grid-cols-2">
                  <div><dt class="text-[11px] text-secondary">{{ 'nx.p.d.product' | translate }}</dt><dd class="text-[13px]">{{ lead.productInterests?.[0]?.product || '—' }}</dd></div>
                  <div><dt class="text-[11px] text-secondary">{{ 'nx.p.d.solution' | translate }}</dt><dd class="text-[13px]">{{ lead.productInterests?.[0]?.solution || '—' }}</dd></div>
                  <div><dt class="text-[11px] text-secondary">{{ 'nx.p.col.origin' | translate }}</dt><dd class="text-[13px]">{{ lead.origin || '—' }}</dd></div>
                  <div><dt class="text-[11px] text-secondary">{{ 'nx.p.d.probability' | translate }}</dt><dd class="num text-[13px]">{{ lead.probability || 0 }} %</dd></div>
                </dl>
                <h3 class="mt-4 text-[13px] font-semibold">{{ 'nx.p.d.notes' | translate }}</h3>
                <p class="mt-1 text-[13px] text-secondary">{{ lead.notes || ('nx.p.d.noNotes' | translate) }}</p>
              </section>
              <form class="card-white mt-2 grid gap-3 rounded-[14px] px-5 py-4" (ngSubmit)="submitActivity(lead.id)">
                <h3 class="text-[13px] font-semibold">{{ 'nx.p.d.logTitle' | translate }}</h3>
                <div class="grid grid-cols-2 gap-3">
                  <label><span class="field-label">{{ 'nx.col.type' | translate }}</span>
                    <select class="field bg-surface" name="atype" [(ngModel)]="newActivity.type">@for (t of ['Call', 'Email', 'Meeting', 'Note', 'Task']; track t) { <option [value]="t">{{ en('act', t) | translate }}</option> }</select></label>
                  <label><span class="field-label">{{ 'nx.p.d.date' | translate }}</span><input class="field num bg-surface" type="date" name="adate" [(ngModel)]="newActivity.date" /></label>
                </div>
                <label><span class="field-label">{{ 'nx.p.d.summary' | translate }}</span><input class="field bg-surface" name="asummary" [(ngModel)]="newActivity.summary" required /></label>
                <label><span class="field-label">{{ 'nx.p.d.details' | translate }}</span><textarea class="field h-auto bg-surface py-2.5" rows="2" name="adetail" [(ngModel)]="newActivity.detail"></textarea></label>
                <div class="flex justify-end"><button type="submit" class="btn btn-black">{{ 'nx.p.d.log' | translate }}</button></div>
              </form>
              <section class="card-white mt-2 rounded-[14px] px-3 py-3">
                <h3 class="px-2 pb-1 text-[13px] font-semibold">{{ 'nx.p.d.timeline' | translate }}</h3>
                @for (a of lead.activities || []; track a.id) {
                  <div class="arow"><span class="arow-icon"><app-icon [name]="a.type === 'Call' ? 'call' : a.type === 'Email' ? 'mail' : a.type === 'Meeting' ? 'groups' : a.type === 'Task' ? 'task_alt' : 'sticky_note_2'" [size]="18" /></span>
                    <div class="min-w-0 flex-1"><p class="arow-title">{{ a.summary }}</p>@if (a.detail) { <p class="arow-sub">{{ a.detail }}</p> }<p class="arow-sub">{{ 'nx.p.d.assigned' | translate }}: {{ a.assignedTo || '—' }}</p></div>
                    <div class="text-end"><span class="chip chip-neutral">{{ en('act', a.type) | translate }}</span><p class="arow-age mt-1 num">{{ a.date }}</p></div></div>
                } @empty { <p class="px-2 py-3 text-[12px] text-secondary">{{ 'nx.p.d.noActivity' | translate }}</p> }
              </section>
            }
            @case ('attachments') {
              <section class="card-white mt-2 rounded-[14px] px-5 py-4">
                <label class="btn btn-black cursor-pointer"><app-icon name="upload" [size]="18" /> {{ (uploading() ? 'nx.p.d.uploading' : 'nx.p.d.upload') | translate }}
                  <input type="file" class="sr-only" (change)="onFileSelected($event, lead.id)" [disabled]="uploading()" /></label>
                <h3 class="mt-4 text-[13px] font-semibold">{{ 'nx.p.d.files' | translate }}</h3>
                @for (file of lead.attachments || []; track file.id) {
                  <div class="arow items-center px-0">
                    <span class="arow-icon"><app-icon name="description" [size]="18" /></span>
                    <div class="min-w-0 flex-1">
                      @if (file.fileId) { <a href="#" class="arow-title block truncate underline" (click)="downloadAttachment($event, file)">{{ file.fileName }}</a> } @else { <p class="arow-title truncate">{{ file.fileName }}</p> }
                      <p class="arow-sub num">{{ file.uploadedAt }} • {{ file.fileSize || ('nx.p.na' | translate) }}</p>
                    </div>
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8 text-danger" (click)="deleteAttachment(lead.id, file)" [attr.aria-label]="'nx.common.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                  </div>
                } @empty { <p class="py-3 text-[12px] text-secondary">{{ 'nx.p.d.noFiles' | translate }}</p> }
              </section>
            }
            @case ('history') {
              <section class="card-white mt-2 rounded-[14px] px-3 py-3">
                <h3 class="px-2 pb-1 text-[13px] font-semibold">{{ 'nx.p.d.historyTitle' | translate }}</h3>
                @for (h of lead.statusHistory || []; track $index) {
                  <div class="arow"><span class="arow-icon"><app-icon name="history" [size]="18" /></span>
                    <div class="min-w-0 flex-1"><p class="arow-title">{{ 'nx.p.d.statusTo' | translate }} {{ en('status', h.status) | translate }}</p><p class="arow-sub">{{ 'nx.p.d.changedBy' | translate }}: {{ h.user }}</p></div>
                    <span class="arow-age num">{{ h.timestamp }}</span></div>
                } @empty { <p class="px-2 py-3 text-[12px] text-secondary">{{ 'nx.p.d.noHistory' | translate }}</p> }
              </section>
            }
            @case ('whatsapp') {
              <div class="mt-2 flex h-[560px] flex-col overflow-hidden rounded-[14px] bg-white">
                @if (inbox.selected(); as c) {
                  <div class="flex items-center justify-between border-b border-line px-4 py-2 text-[12px] text-secondary">
                    <span class="num" dir="ltr">{{ c.phone }}</span>
                    <a [routerLink]="['/inbox']" [queryParams]="{ c: c.id }" class="font-semibold text-black underline">{{ 'inbox.leadTab.openInInbox' | translate }}</a>
                  </div>
                  <app-wa-thread class="min-h-0 flex-1" [messages]="inbox.messages()" [loading]="inbox.loadingMessages()" [hasOlder]="!!inbox.olderCursor()" [canApprove]="canSendWhatsApp()"
                    (loadOlder)="inbox.loadOlder()" (approve)="inbox.approve($event.id, $event.text)" (discard)="inbox.discard($event)" />
                  <app-wa-composer [canSend]="canSendWhatsApp()" [sending]="inbox.sending()" (send)="inbox.send($event)" />
                } @else if (waLoading()) {
                  <p class="grid flex-1 place-items-center text-[13px] text-secondary">{{ 'inbox.loading' | translate }}</p>
                } @else if (lead.phone) {
                  <p class="grid flex-1 place-items-center p-6 text-center text-[13px] text-secondary">{{ 'inbox.leadTab.empty' | translate }}</p>
                  <app-wa-composer [canSend]="canSendWhatsApp()" [sending]="inbox.sending()" (send)="inbox.startWithPartner(lead.id, $event)" />
                } @else {
                  <p class="grid flex-1 place-items-center p-6 text-center text-[13px] text-secondary">{{ 'inbox.leadTab.noPhone' | translate }}</p>
                }
              </div>
            }
          }
        </section>
      </app-page>
    } @else {
      <app-page [label]="'nx.pill.leads' | translate" figure="—">
        <section class="card grid place-items-center gap-2 px-6 py-16 text-center">
          <app-icon name="filter_alt" [size]="32" class="text-secondary" />
          <p class="text-[14px] font-medium">{{ 'nx.p.ld.notFound' | translate }}</p>
          <a routerLink="/partners" class="btn btn-white btn-sm">{{ 'nx.p.ld.back' | translate }}</a>
        </section>
      </app-page>
    }
  `,
})
export class LeadDetailComponent implements OnDestroy {
  state = inject(CrmStateService);
  route = inject(ActivatedRoute);
  router = inject(Router);
  api = inject(ApiService);
  uploading = signal(false);

  activeTab = signal<'info' | 'activities' | 'attachments' | 'history' | 'whatsapp'>('info');
  inbox = inject(WhatsAppInboxStore);
  waLoading = signal(false);
  canReadWhatsApp = computed(() => this.state.hasAuthority('WHATSAPP_READ'));
  canSendWhatsApp = computed(() => this.state.hasAuthority('WHATSAPP_SEND'));
  showConvertMenu = signal(false);

  newActivity = {
    type: 'Call' as LeadActivity['type'],
    date: new Date().toISOString().split('T')[0],
    summary: '',
    detail: ''
  };

  lead = computed(() => {
    const id = this.route.snapshot.paramMap.get('id');
    return this.state.leadsData().find(l => l.id === id) || null;
  });

  onStatusChange(leadId: string, status: Lead['status']) {
    this.state.updateLeadStatus(leadId, status);
  }

  constructor() {
    // Deep-link entry point (no selectLead ran): hydrate server sub-resources once.
    effect(() => {
      const id = this.route.snapshot.paramMap.get('id');
      if (id) this.state.loadLeadDetails(id);
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('click', () => {
        this.showConvertMenu.set(false);
      });
    }
  }

  async openWhatsAppTab(leadId: string) {
    this.activeTab.set('whatsapp');
    this.waLoading.set(true);
    await this.inbox.openForPartner(leadId);
    this.waLoading.set(false);
  }

  ngOnDestroy() {
    this.inbox.select(null);
  }

  toggleConvertMenu(event: Event) {
    event.stopPropagation();
    this.showConvertMenu.update(v => !v);
  }

  markLeadAsLost(lead: Lead) {
    this.showConvertMenu.set(false);
    this.state.updateLeadStatus(lead.id, 'Lost');
  }

  deleteLead(lead: Lead) {
    this.showConvertMenu.set(false);
    this.state.deleteLead(lead.id);
    this.router.navigate(['/partners']);
  }

  convertToProspect(lead: Lead) {
    this.showConvertMenu.set(false);
    this.state.convertLeadDataToProspect(lead);
    this.router.navigate(['/partners']);
  }

  submitActivity(leadId: string) {
    if (!this.newActivity.summary.trim()) return;
    this.state.addLeadActivity(leadId, {
      type: this.newActivity.type,
      date: this.newActivity.date,
      summary: this.newActivity.summary,
      detail: this.newActivity.detail,
      assignedTo: 'Achraf (Manager)'
    });
    this.newActivity = {
      type: 'Call',
      date: new Date().toISOString().split('T')[0],
      summary: '',
      detail: ''
    };
  }

  onFileSelected(event: Event, leadId: string) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!this.state.isPersistedPartnerId(leadId)) {
      // Lead not yet persisted (local-only id): keep the attachment local-only.
      this.state.addLeadAttachment(leadId, {
        fileName: file.name,
        fileSize: this.formatFileSize(file.size),
        uploadedAt: new Date().toISOString().split('T')[0]
      });
      input.value = '';
      return;
    }
    this.uploading.set(true);
    this.api.uploadFile(file, 'PARTNER', leadId).subscribe({
      next: (dto) => {
        this.uploading.set(false);
        this.state.addLeadAttachment(leadId, {
          fileName: dto.fileName,
          fileSize: this.formatFileSize(dto.sizeBytes),
          uploadedAt: new Date().toISOString().split('T')[0],
          fileId: dto.id
        });
        input.value = '';
      },
      error: () => {
        this.uploading.set(false);
        input.value = '';
      }
    });
  }

  formatFileSize(bytes?: number): string {
    if (!bytes) return 'N/A';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  downloadAttachment(event: Event, file: LeadAttachment): void {
    event.preventDefault();
    if (!file.fileId) return;
    this.api.downloadStoredFile(file.fileId).subscribe({
      next: (blob) => this.api.downloadBlob(blob, file.fileName),
      error: () => { /* handle error */ }
    });
  }

  deleteAttachment(leadId: string, file: LeadAttachment) {
    this.state.removeLeadAttachment(leadId, file.id);
    if (file.fileId) {
      this.api.deleteFile(file.fileId).subscribe({ error: () => { /* ignore error */ } });
    }
  }


  getUserName(userId: string): string {
    return this.state.users().find(u => u.id === userId)?.displayName || userId;
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private t = (key: string, params?: Record<string, string | number>): string => { this.i18n.currentLang(); return this.i18n.t(key, params); };
  statuses: Lead['status'][] = ['New', 'Contacted', 'Attempted Contact', 'Meeting Scheduled', 'Qualified', 'Proposal Requested', 'Converted', 'Lost', 'Disqualified'];

  en(group: string, value: string): string { return `nx.e.${group}.${String(value).replace(/[^A-Za-z0-9]/g, '')}`; }

  tabs = computed<SegOption[]>(() => [
    { value: 'info', label: this.t('nx.p.d.info') }, { value: 'activities', label: this.t('nx.p.d.activities') },
    { value: 'attachments', label: this.t('nx.p.d.attachments') }, { value: 'history', label: this.t('nx.p.d.history') },
    ...(this.canReadWhatsApp() ? [{ value: 'whatsapp', label: this.t('inbox.leadTab.title') }] : []),
  ]);
  pickTab(value: string, leadId: string): void {
    if (value === 'whatsapp') void this.openWhatsAppTab(leadId);
    else this.activeTab.set(value as 'info' | 'activities' | 'attachments' | 'history');
  }

  statusTone(status: string): string {
    if (status === 'Converted') return 'chip-pos';
    if (status === 'Lost' || status === 'Disqualified') return 'chip-neg';
    if (status === 'New') return 'chip-neutral';
    return status === 'Contacted' || status === 'Attempted Contact' ? 'chip-axis' : 'chip-white';
  }
  scoreTone(score: number): string { return score >= 80 ? 'bg-primary' : score >= 50 ? 'bg-conf-mid' : 'bg-bar-dark'; }

  facts(lead: Lead): LeadFactBlock[] {
    const who = lead.createdBy ? this.getUserName(lead.createdBy) : '';
    const when = lead.createdDate ? new Date(lead.createdDate).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    const modified = [lead.modifiedDate, lead.modifiedBy ? this.getUserName(lead.modifiedBy) : ''].filter(Boolean).join(' · ');
    return buildLeadFacts(lead, this.t('nx.p.unassigned'), [who, when].filter(Boolean).join(' · ') || '—', modified);
  }

  // Voice commands of this page (voice/commands/partners.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'lead.tab': tab => { const l = this.lead(); if (l) this.pickTab(String(tab), l.id); },
    'lead.lost': () => { const l = this.lead(); if (l) this.markLeadAsLost(l); },
    'lead.convert': () => { const l = this.lead(); if (l) this.convertToProspect(l); },
    'lead.log': (type, summary) => {
      const l = this.lead(); if (!l) return;
      this.newActivity.type = String(type) as LeadActivity['type']; this.newActivity.summary = String(summary);
      this.submitActivity(l.id); this.activeTab.set('activities');
    },
  }));
}
