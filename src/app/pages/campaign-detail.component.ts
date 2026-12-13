import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmStateService, Campaign, ProposalTemplate } from '../services/crm-state.service';
import { CampaignsService } from '../services/domains';
import { PartnersService, Partner } from '../services/domains/partners.service';
import { WhatsAppCampaignsService, CampaignRecipient } from '../services/domains/whatsapp-campaigns.service';
import { TranslationService } from '../services/translation.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/**
 * One preset combination of partner type + backend stage(s), for the "group" filter. `type`
 * matches `Partner.type` (the frontend's own casing, 'Lead'/'Prospect'/…); `stages`/
 * `excludeStages` match `Partner.stage`, which — unlike most partner fields — passes through
 * from the API response untranslated (see the note on `Partner.stage` in crm-state.service.ts).
 */
interface AudienceGroup {
  key: string;
  label: string;
  description: string;
  type: 'Lead' | 'Prospect' | 'Customer' | 'Vendor';
  /** Stages this group includes; omit to mean "every stage for this type". */
  stages?: string[];
  /** Stages to exclude instead — used for "every stage except these" groups. */
  excludeStages?: string[];
}

const AUDIENCE_GROUPS: AudienceGroup[] = [
  { key: 'valid-leads', label: 'Valid leads', description: 'Leads still in play (not lost or disqualified)',
    type: 'Lead', excludeStages: ['LOST', 'DISQUALIFIED'] },
  { key: 'qualified-leads', label: 'Qualified leads', description: 'Leads marked Qualified', type: 'Lead', stages: ['QUALIFIED'] },
  { key: 'new-leads', label: 'New leads', description: 'Not yet contacted', type: 'Lead', stages: ['NEW'] },
  { key: 'lost-leads', label: 'Lost leads', description: 'Leads marked Lost', type: 'Lead', stages: ['LOST'] },
  { key: 'active-prospects', label: 'Active prospects', description: 'Prospects still in play (not lost or disqualified)',
    type: 'Prospect', excludeStages: ['LOST', 'DISQUALIFIED'] },
  { key: 'proposal-sent-prospects', label: 'Proposal sent', description: 'Prospects with a proposal out',
    type: 'Prospect', stages: ['PROPOSAL_SENT'] },
  { key: 'lost-prospects', label: 'Lost prospects', description: 'Prospects marked Lost', type: 'Prospect', stages: ['LOST'] },
  { key: 'all-customers', label: 'All customers', description: 'Every converted customer', type: 'Customer' },
];

/**
 * One campaign's full detail: its own fields, editable in place, and its recipients — added
 * individually, by partner type, or by a stage-based smart group ("Valid leads", "Lost
 * prospects"…). Works the same for Email, SMS and WhatsApp; only WhatsApp has a live send path
 * today, so Launch and delivery tracking only appear there — Email/SMS still build an audience
 * now, ready for when sending is wired up. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-campaign-detail',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, IconComponent],
  template: `
    @if (campaign(); as c) {
      <app-page [label]="c.title" [figure]="'' + wa.recipients().length" [trailing]="' ' + ('nx.mk.d.heroTrail' | translate)"
        [action]="canLaunch(c) ? ((launching() ? 'nx.mk.d.launching' : 'nx.mk.d.launch') | translate) : ''" [actionDisabled]="pendingCount() === 0 || launching()" (act)="launch(c)">
        <a routerLink="/marketing" class="btn btn-white btn-sm mb-2 self-start"><app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'nx.mk.d.back' | translate }}</a>

        <!-- Header -->
        <section class="card px-5 py-4">
          <div class="flex flex-wrap items-start gap-3">
            <span class="grid size-[52px] flex-none place-items-center rounded-[14px] bg-black text-white"><app-icon [name]="channelIcon(c.type)" [size]="24" /></span>
            <!-- A 14rem basis, not 0: with a zero basis the row never wraps and the title is squeezed beside the delete button. -->
            <div class="min-w-0 flex-[1_1_14rem]">
              <p class="flex flex-wrap items-center gap-2">
                <span class="chip" [class]="channelTone(c.type)"><app-icon [name]="channelIcon(c.type)" [size]="13" /> {{ channelText(c.type) }}</span>
                <span class="num text-[12px] text-faint">#{{ c.id.slice(0, 8) }}</span>
              </p>
              @if (editingTitle()) {
                <input class="field mt-2 text-[17px]" name="title" [(ngModel)]="draftTitle" (keydown.enter)="saveTitle()" (keydown.escape)="editingTitle.set(false)" [attr.aria-label]="'nx.mk.d.rename' | translate" />
                <div class="mt-2 flex gap-1">
                  <button type="button" class="btn btn-black btn-sm" (click)="saveTitle()">{{ 'nx.common.save' | translate }}</button>
                  <button type="button" class="btn btn-white btn-sm" (click)="editingTitle.set(false)">{{ 'nx.common.cancel' | translate }}</button>
                </div>
              } @else {
                <div class="mt-1.5 flex items-start gap-2">
                  <h2 class="card-title min-w-0 break-words">{{ c.title }}</h2>
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8 flex-none" (click)="startEditTitle(c)" [attr.aria-label]="'nx.mk.d.rename' | translate" [title]="'nx.mk.d.rename' | translate"><app-icon name="edit" [size]="16" /></button>
                  }
                </div>
              }
              @if (c.createdBy && c.createdAt) { <p class="card-desc mt-1">{{ created(c) }}</p> }
            </div>
            @if (canDelete()) {
              <button type="button" class="btn btn-white text-danger" (click)="deleteCampaign(c)"><app-icon name="delete" [size]="18" /> {{ 'nx.mk.d.delete' | translate }}</button>
            }
          </div>

          <div class="mt-4 grid grid-cols-2 gap-3 min-[768px]:grid-cols-4">
            <label for="cd_status"><span class="field-label">{{ 'nx.col.status' | translate }}</span>
              <select class="field" id="cd_status" name="status" [ngModel]="c.status" (ngModelChange)="patch({ status: $event })" [disabled]="!canWrite()">
                @for (s of statuses; track s) { <option [value]="s">{{ 'nx.e.cstatus.' + s | translate }}</option> }
              </select></label>
            <label class="col-span-2" for="cd_audience"><span class="field-label">{{ 'nx.mk.d.audienceLabel' | translate }}</span>
              <input class="field" id="cd_audience" name="audience" [ngModel]="c.targetAudience || ''" (ngModelChange)="draftAudience = $event" (blur)="saveAudience(c)" [disabled]="!canWrite()"
                [placeholder]="'nx.mk.d.audiencePh' | translate" /></label>
            <div class="tile-white col-span-2 flex flex-col justify-center px-4 py-2 min-[768px]:col-span-1">
              <span class="num text-[20px] font-medium">{{ c.sentCount || 0 }}</span>
              <span class="text-[12px] text-secondary">{{ 'nx.mk.kpi.sent' | translate }}</span>
            </div>
          </div>

          @if (isWhatsApp(c) && c.templateName) {
            <dl class="tile-white mt-3 grid grid-cols-2 gap-x-6 gap-y-2 px-4 py-3 min-[768px]:grid-cols-3">
              <div><dt class="text-[11px] text-secondary">{{ 'nx.mk.d.template' | translate }}</dt>
                <dd class="text-[13px]"><span class="num" dir="ltr">{{ c.templateName }}</span> <span class="text-secondary">({{ c.templateLang || 'fr' }})</span></dd></div>
              @if (c.followupEnabled) {
                <div><dt class="text-[11px] text-secondary">{{ 'nx.mk.col.followup' | translate }}</dt>
                  <dd class="text-[13px]">{{ 'nx.mk.d.followupAfter' | translate: { n: c.followupDelayDays || 3 } }}</dd></div>
              }
              @if (c.bodyPreview) {
                <div class="col-span-2 min-w-0 min-[768px]:col-span-1"><dt class="text-[11px] text-secondary">{{ 'nx.mk.d.preview' | translate }}</dt>
                  <dd class="truncate text-[13px] text-secondary">{{ c.bodyPreview }}</dd></div>
              }
            </dl>
          }

          @if (!isWhatsApp(c)) {
            <p class="tile-white mt-3 flex items-start gap-2 px-4 py-3 text-[12px] text-secondary">
              <app-icon name="info" [size]="18" class="flex-none text-conf-mid" />
              <span>{{ 'nx.mk.d.notWired' | translate: { channel: channelText(c.type) } }}</span>
            </p>
          } @else if (canLaunch(c)) {
            <p class="mt-3 text-[12px] text-secondary">{{ 'nx.mk.d.ready' | translate: { n: pendingCount() } }}</p>
          }
        </section>

        <!-- Message template -->
        @if (canWrite()) {
          <section class="card mt-2 px-5 py-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="card-title flex items-center gap-2"><app-icon name="description" [size]="18" /> {{ 'nx.mk.d.messageTemplate' | translate }}</h2>
              @if (!newTemplateOpen()) {
                <button type="button" class="btn btn-white btn-sm" (click)="openNewTemplate()"><app-icon name="add" [size]="16" /> {{ 'nx.mk.d.newTemplate' | translate }}</button>
              }
            </div>

            @if (isWhatsApp(c)) {
              <p class="card-desc mt-1">{{ 'nx.mk.d.referenceCopy' | translate: { name: c.templateName || ('nx.mk.d.noneSet' | translate) } }}</p>
            }

            <label class="mt-3 block" for="cd_template"><span class="field-label">{{ 'nx.mk.d.template' | translate }}</span>
              <select class="field" id="cd_template" name="template" [ngModel]="c.templateId || ''" (ngModelChange)="onTemplateChange(c, $event)">
                <option value="">{{ 'nx.mk.d.noTemplate' | translate }}</option>
                @for (t of templatesForChannel(c); track t.id) { <option [value]="t.id">{{ t.name }}</option> }
              </select></label>

            @if (selectedTemplate(c); as t) {
              <div class="tile-white mt-3 grid gap-2 px-4 py-3 text-[13px]">
                @if (c.type === 'Email' && t.subject) {
                  <p><span class="font-semibold text-secondary">{{ 'nx.mk.d.subject' | translate }}:</span> {{ t.subject }}</p>
                }
                <p class="whitespace-pre-wrap text-secondary">{{ t.body }}</p>
              </div>
            } @else if (templatesForChannel(c).length === 0 && !newTemplateOpen()) {
              <p class="mt-2 text-[12px] text-secondary">{{ 'nx.mk.d.noTemplates' | translate: { channel: channelText(c.type) } }}</p>
            }

            @if (newTemplateOpen()) {
              <form class="tile-white mt-3 grid gap-3 px-4 py-3" (ngSubmit)="saveNewTemplate(c)">
                <label for="cd_new_tpl_name"><span class="field-label">{{ 'nx.mk.d.templateName' | translate }} *</span>
                  <input class="field bg-surface" id="cd_new_tpl_name" name="tplName" type="text" [(ngModel)]="newTemplateName" required [placeholder]="'nx.mk.d.templateNamePh' | translate" /></label>
                @if (c.type === 'Email') {
                  <label for="cd_new_tpl_subject"><span class="field-label">{{ 'nx.mk.d.subject' | translate }}</span>
                    <input class="field bg-surface" id="cd_new_tpl_subject" name="tplSubject" type="text" [(ngModel)]="newTemplateSubject" [placeholder]="'nx.mk.d.subjectPh' | translate" /></label>
                }
                <label for="cd_new_tpl_body"><span class="field-label">{{ 'nx.mk.message' | translate }} * <span class="font-normal">{{ 'nx.mk.d.bodyHint' | translate: { name: nameToken, company: companyToken } }}</span></span>
                  <textarea class="field h-auto bg-surface py-2.5" id="cd_new_tpl_body" name="tplBody" rows="4" [(ngModel)]="newTemplateBody" required [placeholder]="'nx.mk.d.bodyPh' | translate: { name: nameToken }"></textarea></label>
                <div class="flex justify-end gap-2">
                  <button type="button" class="btn btn-surface btn-sm" (click)="newTemplateOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
                  <button type="submit" class="btn btn-black btn-sm" [disabled]="!newTemplateName.trim() || !newTemplateBody.trim()">{{ 'nx.mk.d.saveUse' | translate }}</button>
                </div>
              </form>
            }
          </section>
        }

        <!-- Stats -->
        @if (isWhatsApp(c) && wa.stats(); as s) {
          <section class="card mt-2 grid grid-cols-3 gap-2 p-3 min-[768px]:grid-cols-7" [attr.aria-label]="'nx.mk.d.stats' | translate">
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium">{{ s.total }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.total' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-secondary">{{ s.pending }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.pending' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium">{{ s.sent + s.delivered + s.read }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.sent' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-conf-high">{{ s.replied }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.replied' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-danger">{{ s.failed }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.failed' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-conf-mid">{{ s.skipped }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.skipped' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium">{{ s.replyRate }} %</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.replyRate' | translate }}</p></div>
          </section>
          @if (s.followupsPending > 0) {
            <div class="card mt-2 flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <span class="text-[12px] text-secondary">{{ 'nx.mk.d.followupsDue' | translate: { n: s.followupsPending } }}</span>
              <button type="button" class="btn btn-white btn-sm" (click)="cancelFollowups(c)">{{ 'nx.mk.cancelFollowups' | translate }}</button>
            </div>
          }
        } @else {
          <section class="card mt-2 grid grid-cols-3 gap-2 p-3" [attr.aria-label]="'nx.mk.d.stats' | translate">
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium">{{ wa.recipients().length }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.total' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-secondary">{{ pendingCount() }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.ready' | translate }}</p></div>
            <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-conf-mid">{{ skippedCount() }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.skipped' | translate }}</p></div>
          </section>
        }

        <!-- Audience builder -->
        @if (canWrite()) {
          <section class="card mt-2 px-5 py-4">
            <h2 class="card-title flex items-center gap-2"><app-icon name="group_add" [size]="18" /> {{ 'nx.mk.d.addRecipients' | translate }}</h2>

            <div class="mt-3 flex flex-wrap items-center gap-2">
              <label class="relative block min-w-[200px] flex-1">
                <app-icon name="search" [size]="18" class="absolute start-3 top-3 text-faint" />
                <input class="field ps-10" type="search" name="q" [ngModel]="search()" (ngModelChange)="search.set($event)" [placeholder]="'nx.mk.d.searchPh' | translate" [attr.aria-label]="'nx.mk.d.searchPh' | translate" />
              </label>
              <select class="field w-auto" name="type" [ngModel]="typeFilter()" (ngModelChange)="typeFilter.set($event)" [attr.aria-label]="'nx.mk.d.allTypes' | translate">
                <option [ngValue]="null">{{ 'nx.mk.d.allTypes' | translate }}</option>
                @for (t of partnerTypes; track t.value) { <option [ngValue]="t.value">{{ 'nx.e.type.' + t.value + '.many' | translate }}</option> }
              </select>
              <select class="field w-auto max-w-[200px]" name="group" [ngModel]="groupFilter()" (ngModelChange)="groupFilter.set($event)" [attr.aria-label]="'nx.mk.d.allGroups' | translate">
                <option [ngValue]="null">{{ 'nx.mk.d.allGroups' | translate }}</option>
                @for (g of audienceGroups; track g.key) { <option [ngValue]="g.key">{{ groupKey(g.key) | translate }}</option> }
              </select>
              @if (typeFilter() || groupFilter() || search()) {
                <button type="button" class="btn btn-white btn-sm" (click)="clearFilters()">{{ 'whatsapp.clear' | translate }}</button>
              }
            </div>

            <div class="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <label class="flex cursor-pointer select-none items-center gap-2 text-[12px] font-medium text-secondary">
                <input type="checkbox" [checked]="allFilteredSelected()" [disabled]="filteredPartners().length === 0" (change)="toggleSelectAllFiltered()" />
                {{ 'nx.mk.d.selectAllFiltered' | translate: { n: filteredPartners().length } }}
              </label>
              <span class="num text-[12px] text-secondary">{{ 'nx.mk.nSelected' | translate: { n: selectedIds().size } }}</span>
            </div>

            <div class="tile-white mt-2 max-h-72 overflow-y-auto p-1">
              @for (p of filteredPartners(); track p.id) {
                <button type="button" class="flex w-full items-center gap-3 rounded-[10px] border-0 px-3 py-2 text-start" [class]="selectedIds().has(p.id) ? 'bg-surface' : 'bg-transparent'"
                  [attr.aria-pressed]="selectedIds().has(p.id)" (click)="toggleSelect(p.id)">
                  <span class="grid size-[18px] flex-none place-items-center rounded-[5px] border" [class]="selectedIds().has(p.id) ? 'border-black bg-black text-white' : 'border-bar bg-white'">
                    @if (selectedIds().has(p.id)) { <app-icon name="check" [size]="14" /> }
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-[13px] font-medium">{{ p.name }}</span>
                    <span class="block truncate text-[12px] text-secondary">{{ hint(c, p) }} · {{ typeText(p.type) }}</span>
                  </span>
                  @if (isEnrolled(p.id)) { <span class="chip chip-neutral flex-none">{{ 'nx.mk.d.added' | translate }}</span> }
                </button>
              } @empty {
                <p class="px-3 py-6 text-center text-[13px] text-secondary">{{ 'nx.mk.d.noMatch' | translate }}</p>
              }
            </div>
            <button type="button" class="btn btn-black mt-3" [disabled]="selectedIds().size === 0" (click)="addSelected(c)">
              {{ (selectedIds().size ? 'nx.mk.d.addN' : 'nx.mk.d.addNone') | translate: { n: selectedIds().size } }}
            </button>
          </section>
        }

        <!-- Recipients -->
        <section class="card mt-2 px-3 pb-3 pt-4">
          <div class="flex flex-wrap items-center justify-between gap-2 px-2 pb-2">
            <h2 class="card-title">{{ 'nx.mk.recipients' | translate }} <span class="num font-normal text-secondary">({{ wa.recipients().length }})</span></h2>
            @if (isWhatsApp(c) && (c.status === 'Sending' || c.status === 'Active')) {
              <span class="text-[12px] text-secondary">{{ 'nx.mk.autoRefresh' | translate }}</span>
            }
          </div>
          <div class="hscroll">
            <table class="ptable">
              <thead>
                <tr>
                  <th scope="col">{{ 'nx.mk.col.contact' | translate }}</th>
                  <th scope="col">{{ 'nx.col.status' | translate }}</th>
                  @if (canWrite()) { <th scope="col" class="t-num"><span class="sr-only">{{ 'nx.mk.col.actions' | translate }}</span></th> }
                </tr>
              </thead>
              <tbody>
                @for (r of wa.recipients(); track r.id) {
                  <tr>
                    <td>
                      <div class="font-medium">{{ r.partnerName }}</div>
                      <div class="num text-[12px] text-secondary" dir="ltr">{{ r.email || r.phone || '—' }}</div>
                    </td>
                    <td>
                      <span class="chip" [class]="statusTone(r.status)">{{ statusKey(r.status) | translate }}</span>
                      @if (r.errorTitle) { <div class="mt-1 max-w-[320px] text-[11px] text-danger">{{ r.errorTitle }}</div> }
                    </td>
                    @if (canWrite()) {
                      <td class="t-num">
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" (click)="removeRecipient(c, r)" [attr.aria-label]="'nx.mk.d.remove' | translate" [title]="'nx.mk.d.remove' | translate"><app-icon name="close" [size]="16" /></button>
                      </td>
                    }
                  </tr>
                } @empty {
                  <tr><td [attr.colspan]="canWrite() ? 3 : 2" class="t-muted text-center">{{ 'nx.mk.d.noRecipients' | translate }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      </app-page>
    } @else if (loading()) {
      <app-page [label]="'nx.pill.campaigns' | translate" figure="—" [loading]="true">
        <section class="card grid place-items-center px-6 py-16 text-center text-[13px] text-secondary" aria-busy="true">{{ 'nx.mk.d.loading' | translate }}</section>
      </app-page>
    } @else {
      <app-page [label]="'nx.pill.campaigns' | translate" figure="—">
        <section class="card grid place-items-center gap-2 px-6 py-16 text-center">
          <app-icon name="campaign" [size]="32" class="text-secondary" />
          <p class="text-[14px] font-medium">{{ 'nx.mk.d.notFound' | translate }}</p>
          <a routerLink="/marketing" class="btn btn-white btn-sm">{{ 'nx.mk.d.return' | translate }}</a>
        </section>
      </app-page>
    }
  `
})
export class CampaignDetailComponent {
  private confirmDialog = inject(ConfirmService);
  state = inject(CrmStateService);
  campaignsService = inject(CampaignsService);
  partnersService = inject(PartnersService);
  wa = inject(WhatsAppCampaignsService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  readonly audienceGroups = AUDIENCE_GROUPS;
  readonly partnerTypes: { value: 'Lead' | 'Prospect' | 'Customer' | 'Vendor'; label: string }[] = [
    { value: 'Lead', label: 'Leads' }, { value: 'Prospect', label: 'Prospects' },
    { value: 'Customer', label: 'Customers' }, { value: 'Vendor', label: 'Vendors' },
  ];

  campaignId = signal<string>('');
  loading = signal(true);
  editingTitle = signal(false);
  draftTitle = '';
  draftAudience: string | null = null;
  launching = signal(false);

  search = signal('');
  typeFilter = signal<'Lead' | 'Prospect' | 'Customer' | 'Vendor' | null>(null);
  groupFilter = signal<string | null>(null);
  selectedIds = signal<Set<string>>(new Set());

  newTemplateOpen = signal(false);
  newTemplateName = '';
  newTemplateSubject = '';
  newTemplateBody = '';

  private timer: ReturnType<typeof setInterval> | null = null;

  campaign = computed<Campaign | undefined>(() => this.campaignsService.getCampaignById(this.campaignId()));

  enrolledPartnerIds = computed(() => new Set(this.wa.recipients().map(r => r.partnerId)));
  pendingCount = computed(() => this.wa.recipients().filter(r => r.status === 'PENDING').length);
  skippedCount = computed(() => this.wa.recipients().filter(r => r.status === 'SKIPPED').length);

  /**
   * Individual/type/group are one filtered list now, not three separate pickers — search text,
   * partner type and group preset all narrow the same list, and "select all" ticks whatever
   * that combination currently shows.
   */
  filteredPartners = computed(() => {
    const q = this.search().trim().toLowerCase();
    const type = this.typeFilter();
    const group = this.groupFilter() ? AUDIENCE_GROUPS.find(g => g.key === this.groupFilter()) : undefined;

    // Defensive cap, not a real limit at today's org sizes: keeps the list (and a "select all")
    // bounded if this is ever pointed at a much larger partner base.
    return this.partnersService.allPartners().filter(p => {
      if (q && !(p.name.toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q) || (p.phone || '').includes(q))) {
        return false;
      }
      if (type && p.type !== type) return false;
      if (group) {
        if (p.type !== group.type) return false;
        if (group.stages && !(p.stage && group.stages.includes(p.stage))) return false;
        // A partner with no stage recorded isn't known to be lost/disqualified, so it still
        // counts for an "excludeStages" group — only a stage that's actually on the list drops it.
        if (group.excludeStages && p.stage && group.excludeStages.includes(p.stage)) return false;
      }
      return true;
    }).slice(0, 200);
  });

  allFilteredSelected = computed(() => {
    const filtered = this.filteredPartners();
    return filtered.length > 0 && filtered.every(p => this.selectedIds().has(p.id));
  });

  canWrite(): boolean { return this.state.hasAuthority('CAMPAIGNS_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('CAMPAIGNS_DELETE'); }

  constructor() {
    this.campaignsService.load();
    this.partnersService.load();
    this.state.loadProposalTemplates();

    const sub = this.route.paramMap.subscribe(params => {
      const id = params.get('id') || '';
      this.campaignId.set(id);
      this.editingTitle.set(false);
      this.clearFilters();
      this.selectedIds.set(new Set());
      this.loading.set(true);
      this.campaignsService.fetchCampaign(id).subscribe({
        next: () => this.loading.set(false),
        error: () => this.loading.set(false)
      });
      this.refresh(id);
    });
    this.destroyRef.onDestroy(() => {
      sub.unsubscribe();
      this.stopPolling();
      this.state.breadcrumbLabel.set(null);
    });

    effect(() => {
      const c = this.campaign();
      this.state.breadcrumbLabel.set(c ? c.title : null);
      this.stopPolling();
      if (c && this.isWhatsApp(c) && (c.status === 'Sending' || c.status === 'Active')) {
        const id = this.campaignId();
        this.timer = setInterval(() => this.refresh(id), 5000);
      }
    });
  }

  private refresh(id: string): void {
    if (!id) return;
    this.wa.loadRecipients(id);
    this.wa.loadStats(id);
  }

  private stopPolling(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  // ---- Campaign edits ----

  patch(changes: Partial<Campaign>): void {
    if (!this.canWrite()) return;
    this.campaignsService.patchCampaign(this.campaignId(), changes);
  }

  startEditTitle(c: Campaign): void {
    this.draftTitle = c.title;
    this.editingTitle.set(true);
  }

  saveTitle(): void {
    const title = this.draftTitle.trim();
    if (title && title !== this.campaign()?.title) this.patch({ title });
    this.editingTitle.set(false);
  }

  saveAudience(c: Campaign): void {
    if (this.draftAudience !== null && this.draftAudience !== (c.targetAudience || '')) {
      this.patch({ targetAudience: this.draftAudience });
    }
    this.draftAudience = null;
  }

  async deleteCampaign(c: Campaign): Promise<void> {
    if (!this.canDelete()) return;
    if (await this.confirmDialog.ask({ title: this.t('nx.mk.d.deleteTitle'), message: this.t('nx.mk.d.deleteText', { title: c.title }), confirmLabel: this.t('nx.mk.d.delete'), danger: true })) {
      this.campaignsService.deleteCampaign(c.id);
      this.router.navigate(['/marketing']);
    }
  }

  launch(c: Campaign): void {
    if (!this.canWrite() || this.launching()) return;
    this.launching.set(true);
    this.wa.launch(c.id, () => {
      this.launching.set(false);
      this.campaignsService.fetchCampaign(c.id).subscribe();
      this.refresh(c.id);
    });
  }

  cancelFollowups(c: Campaign): void {
    this.wa.cancelFollowups(c.id, () => this.refresh(c.id));
  }

  // ---- Audience builder ----

  toggleSelect(id: string): void {
    const next = new Set(this.selectedIds());
    if (next.has(id)) next.delete(id); else next.add(id);
    this.selectedIds.set(next);
  }

  isEnrolled(partnerId: string): boolean {
    return this.enrolledPartnerIds().has(partnerId);
  }

  toggleSelectAllFiltered(): void {
    const filtered = this.filteredPartners();
    const next = new Set(this.selectedIds());
    if (this.allFilteredSelected()) {
      filtered.forEach(p => next.delete(p.id));
    } else {
      filtered.forEach(p => next.add(p.id));
    }
    this.selectedIds.set(next);
  }

  clearFilters(): void {
    this.search.set('');
    this.typeFilter.set(null);
    this.groupFilter.set(null);
  }

  addSelected(c: Campaign): void {
    const ids = Array.from(this.selectedIds());
    if (ids.length === 0) return;
    this.wa.addRecipients(c.id, ids, () => this.selectedIds.set(new Set()));
  }

  removeRecipient(c: Campaign, r: CampaignRecipient): void {
    if (!this.canWrite()) return;
    this.wa.removeRecipient(c.id, r.id);
  }

  // ---- Message template ----

  /** The backend `ProposalTemplate.channel` value that matches this campaign's own channel. */
  private templateChannelOf(c: Campaign): 'EMAIL' | 'WHATSAPP' | 'SMS' {
    return c.type === 'WhatsApp' ? 'WHATSAPP' : c.type === 'SMS' ? 'SMS' : 'EMAIL';
  }

  templatesForChannel(c: Campaign): ProposalTemplate[] {
    const channel = this.templateChannelOf(c);
    return this.state.proposalTemplates().filter(t => t.channel === channel);
  }

  selectedTemplate(c: Campaign): ProposalTemplate | undefined {
    return c.templateId ? this.templatesForChannel(c).find(t => t.id === c.templateId) : undefined;
  }

  onTemplateChange(c: Campaign, templateId: string): void {
    this.patch({ templateId: templateId || undefined });
  }

  openNewTemplate(): void {
    this.newTemplateName = '';
    this.newTemplateSubject = '';
    this.newTemplateBody = '';
    this.newTemplateOpen.set(true);
  }

  saveNewTemplate(c: Campaign): void {
    const name = this.newTemplateName.trim();
    const body = this.newTemplateBody.trim();
    if (!name || !body) return;
    // Selecting the template on this campaign needs its real, server-assigned id — the campaign
    // PATCH's templateId deserializes as UUID on the backend, so the synchronous return value's
    // local temp id (used only for showing the row immediately) would 400 if used here instead.
    this.state.addProposalTemplate({
      name,
      subject: this.newTemplateSubject.trim(),
      body,
      lines: [],
      channel: this.templateChannelOf(c)
    }, (created) => this.onTemplateChange(c, created.id));
    this.newTemplateOpen.set(false);
  }

  // ---- Display helpers ----

  isWhatsApp(c: Campaign): boolean { return c.type === 'WhatsApp'; }

  channelIcon(type: string): string {
    switch (type) {
      case 'WhatsApp': return 'chat';
      case 'SMS': return 'sms';
      default: return 'mail';
    }
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private t(key: string, params?: Record<string, string | number>): string { this.i18n.currentLang(); return this.i18n.t(key, params); }

  readonly statuses: Campaign['status'][] = ['Draft', 'Scheduled', 'Sending', 'Active', 'Completed'];
  /** Literal placeholders a message template may contain, shown in the hint and the example. */
  readonly nameToken = '{{name}}';
  readonly companyToken = '{{company}}';

  /** Launch is offered for a WhatsApp draft to a user who may edit campaigns, as in bento-crm. */
  canLaunch(c: Campaign): boolean { return this.isWhatsApp(c) && c.status === 'Draft' && this.canWrite(); }

  channelText(type: string): string { return ['Email', 'WhatsApp', 'SMS'].includes(type) ? this.t('nx.e.channel.' + type) : type; }
  channelTone(type: string): string { return type === 'WhatsApp' ? 'chip-pos' : type === 'SMS' ? 'chip-axis' : 'chip-white'; }
  typeText(type: string): string { return ['Lead', 'Prospect', 'Customer', 'Vendor'].includes(type) ? this.t('nx.e.type.' + type) : type; }
  /** Translation key of a smart group: 'valid-leads' → nx.e.agroup.validleads */
  groupKey(key: string): string { return 'nx.e.agroup.' + key.replace(/[^A-Za-z0-9]/g, ''); }
  /** Translation key of a recipient status: OPTED_OUT → nx.e.rstatus.OPTEDOUT */
  statusKey(status: string): string { return 'nx.e.rstatus.' + String(status).replace(/[^A-Za-z0-9]/g, ''); }

  statusTone(status: string): string {
    switch (status) {
      case 'REPLIED': return 'chip-pos';
      case 'READ': case 'DELIVERED': return 'chip-axis';
      case 'FAILED': return 'chip-neg';
      case 'OPTED_OUT': case 'SKIPPED': return 'chip-white text-conf-mid';
      default: return 'chip-white';
    }
  }

  /** The contact detail this campaign's channel would use: email for Email, phone otherwise. */
  hint(c: Campaign, p: Partner): string {
    return c.type === 'Email' ? p.email || this.t('nx.mk.noEmail') : p.phone || this.t('nx.mk.noPhone');
  }

  /** "Created by, on": what the old created-by badge showed. */
  created(c: { createdBy?: string; createdAt?: string }): string {
    const who = this.state.users().find(u => u.id === c.createdBy)?.displayName || c.createdBy || '';
    const when = c.createdAt ? new Date(c.createdAt).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return [who, when].filter(Boolean).join(' · ');
  }

  // Voice commands of this page (voice/commands/marketing.commands.ts) act through these.
  private current(): Campaign {
    const c = this.campaign();
    if (!c) throw new VoiceError('nx.voice.notFound', { name: this.t('nx.mk.campaign') });
    return c;
  }
  private byName<T>(list: T[], nameOf: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(nameOf(x)) === wanted) ?? list.find(x => normalize(nameOf(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = this.destroyRef.onDestroy(inject(VoiceRegistry).provide({
    'campaign.rename': title => { const c = this.current(); this.startEditTitle(c); this.draftTitle = String(title); this.saveTitle(); },
    'campaign.status': status => { this.current(); this.patch({ status: String(status) as Campaign['status'] }); },
    'campaign.audience': text => { const c = this.current(); this.draftAudience = String(text); this.saveAudience(c); },
    'campaign.launch': () => {
      const c = this.current();
      if (!this.canLaunch(c) || this.pendingCount() === 0) throw new VoiceError('nx.mk.voice.cannotLaunch');
      this.launch(c);
    },
    'campaign.delete': () => this.deleteCampaign(this.current()),
    'campaign.followups.cancel': () => this.cancelFollowups(this.current()),
    'campaign.template': name => { const c = this.current(); this.onTemplateChange(c, this.byName(this.templatesForChannel(c), t => t.name, name).id); },
    'campaign.template.new': () => { this.current(); this.openNewTemplate(); },
    'campaign.search': query => this.search.set(String(query)),
    'campaign.filter.type': type => this.typeFilter.set(String(type) as 'Lead' | 'Prospect' | 'Customer' | 'Vendor'),
    'campaign.filter.group': key => this.groupFilter.set(String(key)),
    'campaign.filter.clear': () => this.clearFilters(),
    'campaign.selectAll': () => { if (!this.allFilteredSelected()) this.toggleSelectAllFiltered(); },
    'campaign.addSelected': () => this.addSelected(this.current()),
    'campaign.recipient.add': name => {
      const c = this.current();
      this.selectedIds.set(new Set([this.byName(this.partnersService.allPartners(), p => p.name, name).id]));
      this.addSelected(c);
    },
    'campaign.recipient.remove': name => { const c = this.current(); this.removeRecipient(c, this.byName(this.wa.recipients(), r => r.partnerName, name)); },
  }));
}
