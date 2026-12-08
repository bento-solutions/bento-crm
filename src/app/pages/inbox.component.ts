import { Component, DestroyRef, OnDestroy, OnInit, computed, effect, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { CrmStateService } from '../services/crm-state.service';
import { ApiService } from '../services/api.service';
import { InboxFilter, WaConversation, WhatsAppInboxStore } from '../services/domains/whatsapp-inbox.service';
import { WaConversationListComponent } from '../shared/whatsapp/wa-conversation-list.component';
import { WaConversationHeaderComponent } from '../shared/whatsapp/wa-conversation-header.component';
import { WaThreadComponent } from '../shared/whatsapp/wa-thread.component';
import { WaComposerComponent } from '../shared/whatsapp/wa-composer.component';
import { conversationTitle, formatPhone } from '../shared/whatsapp/wa-format';
import { ConfirmService } from '../shared/ui/confirm.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/**
 * WhatsApp inbox: conversation list on the left, the open thread on the right. The open
 * conversation lives in the URL (`/inbox?c=<id>`) so notifications and links can deep-link to it.
 * On phones only one pane shows at a time. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-inbox',
  imports: [TranslatePipe, PageComponent, IconComponent, WaConversationListComponent, WaConversationHeaderComponent, WaThreadComponent, WaComposerComponent],
  template: `
    <app-page [label]="'inbox.title' | translate" [figure]="'' + store.unread().conversations" [trailing]="heroTrailing()">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p class="card-desc">{{ 'nx.aib.inbox.subtitle' | translate }}</p>
        <span class="flex items-center gap-2 text-[12px] text-secondary" role="status">
          <span class="size-2 rounded-full" [class]="store.connected() ? 'bg-conf-high' : 'bg-faint'"></span>
          {{ (store.connected() ? 'inbox.live' : 'inbox.reconnecting') | translate }}
        </span>
      </div>

      <div class="card flex h-[calc(100dvh-20rem)] min-h-[480px] overflow-hidden">
        <aside class="w-full min-h-0 flex-none flex-col border-line min-[768px]:w-[340px] min-[768px]:border-e" [class]="store.selectedId() ? 'hidden min-[768px]:flex' : 'flex'">
          <app-wa-conversation-list
            class="min-h-0 flex-1"
            [conversations]="store.conversations()"
            [selectedId]="store.selectedId()"
            [filter]="store.filter()"
            [query]="store.query()"
            [loading]="store.loadingConversations()"
            [hasMore]="!!store.conversationsCursor()"
            (selectConversation)="open($event)"
            (filterChange)="store.setFilter($event)"
            (queryChange)="store.setQuery($event)"
            (loadMore)="store.loadMoreConversations()"
          />
        </aside>

        <section class="min-h-0 min-w-0 flex-1 flex-col" [class]="store.selectedId() ? 'flex' : 'hidden min-[768px]:flex'">
          @if (store.selected(); as c) {
            <app-wa-conversation-header
              [conversation]="c"
              [showBack]="true"
              [canLink]="canSend()"
              [canCreateLead]="canCreateLead()"
              [canIgnore]="canIgnore()"
              (back)="open(null)"
              (createLead)="store.createLead()"
              (linkPartner)="store.linkPartner($event)"
              (ignore)="ignore()"
            />
            <app-wa-thread
              class="min-h-0 flex-1"
              [messages]="store.messages()"
              [loading]="store.loadingMessages()"
              [hasOlder]="!!store.olderCursor()"
              [canApprove]="canSend()"
              (loadOlder)="store.loadOlder()"
              (approve)="store.approve($event.id, $event.text)"
              (discard)="store.discard($event)"
            />
            <app-wa-composer
              [canSend]="canSend() && !blockedReason()"
              [sending]="store.sending()"
              [blockedReason]="blockedReason()"
              (send)="store.send($event)"
            />
          } @else {
            <div class="grid flex-1 place-items-center p-8 text-center">
              <div class="grid place-items-center gap-1">
                <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="forum" /></span>
                <p class="mt-2 text-[14px] font-medium">{{ 'inbox.selectConversation' | translate }}</p>
                <p class="max-w-[320px] text-[12px] text-secondary">{{ 'inbox.selectConversationHint' | translate }}</p>
              </div>
            </div>
          }
        </section>
      </div>
    </app-page>
  `
})
export class InboxComponent implements OnInit, OnDestroy {
  private confirmDialog = inject(ConfirmService);
  protected store = inject(WhatsAppInboxStore);
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  protected canSend = computed(() => this.state.hasAuthority('WHATSAPP_SEND'));
  protected canCreateLead = computed(() => this.state.hasAuthority('PARTNERS_CREATE'));
  protected canIgnore = computed(() => this.state.hasAuthority('WHATSAPP_READ_ALL'));

  /** Why the composer cannot send to the open conversation, as an i18n key. */
  protected blockedReason = computed<string | null>(() => {
    const c = this.store.selected();
    if (!c) return null;
    if (c.optedOut && !c.windowOpen) return 'inbox.composer.optedOut';
    return null;
  });

  private querySub = this.route.queryParamMap.subscribe(params => this.store.select(params.get('c')));

  constructor() {
    // Keep the URL in step when the store drops the selection itself (e.g. the conversation was
    // ignored from another tab).
    effect(() => {
      const id = this.store.selectedId();
      if (id === null && this.route.snapshot.queryParamMap.get('c')) {
        this.router.navigate([], { queryParams: { c: null }, queryParamsHandling: 'merge', replaceUrl: true });
      }
    });
  }

  ngOnInit(): void {
    this.store.start();
    this.store.reloadConversations();
  }

  ngOnDestroy(): void {
    this.querySub.unsubscribe();
    this.store.select(null);
  }

  open(conversationId: string | null): void {
    this.router.navigate([], { queryParams: { c: conversationId }, queryParamsHandling: 'merge' });
  }

  async ignore(): Promise<void> {
    const c = this.store.selected();
    if (!c) return;
    if (!(await this.confirmDialog.ask({ title: this.i18n.t('inbox.header.ignore'), message: this.i18n.t('inbox.header.ignoreConfirm', { phone: formatPhone(c.phone) }), danger: true, confirmLabel: this.i18n.t('inbox.header.ignore') }))) return;
    if (await this.store.ignore()) this.open(null);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** Grey part of the hero figure: the figure counts the conversations with unread messages. */
  protected heroTrailing = computed(() => ' ' + this.i18n.t('inbox.filter.unread').toLowerCase());

  // Voice commands of this page (voice/commands/inbox.commands.ts) act through these.
  private api = inject(ApiService);
  private async until(done: () => boolean, max = 4000): Promise<void> {
    for (let waited = 0; !done() && waited < max; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private match(spoken: unknown): WaConversation | undefined {
    const wanted = normalize(String(spoken));
    const digits = String(spoken).replace(/\D/g, '');
    const names = (c: WaConversation): string[] => [conversationTitle(c), c.partnerName ?? '', c.displayName ?? ''].map(normalize).filter(Boolean);
    const list = this.store.conversations();
    return list.find(c => names(c).includes(wanted)) ?? list.find(c => names(c).some(n => n.includes(wanted)))
      ?? (digits.length >= 6 ? list.find(c => c.phone.replace(/\D/g, '').includes(digits)) : undefined);
  }
  /** The conversation with that name or number: in the list on screen, else through the list's own search. */
  private async conversationNamed(spoken: unknown): Promise<WaConversation> {
    await this.until(() => !this.store.loadingConversations());
    let hit = this.match(spoken);
    if (!hit) {
      this.store.setQuery(String(spoken).trim());
      await new Promise(r => setTimeout(r, 150));
      await this.until(() => !this.store.loadingConversations());
      hit = this.match(spoken);
    }
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private current(): WaConversation {
    const c = this.store.selected();
    if (!c) throw new VoiceError('nx.aib.voice.noConversation');
    return c;
  }
  private async voiceOpen(spoken: unknown): Promise<void> {
    const c = await this.conversationNamed(spoken);
    this.open(c.id);
    await this.until(() => this.store.selected()?.id === c.id);
  }
  private async voiceSend(text: unknown): Promise<void> {
    this.current();
    if (!this.canSend()) throw new VoiceError('inbox.composer.readOnly');
    const blocked = this.blockedReason();
    if (blocked) throw new VoiceError(blocked);
    await this.store.send(String(text));
  }
  private draft(): string {
    const drafts = this.store.drafts();
    if (!drafts.length) throw new VoiceError('nx.aib.voice.noDraft');
    return drafts[drafts.length - 1].id;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'inbox.open': name => this.voiceOpen(name),
    'inbox.close': () => { if (this.store.selectedId()) this.open(null); },
    'inbox.filter': f => this.store.setFilter(String(f) as InboxFilter),
    'inbox.search': q => this.store.setQuery(String(q).trim()),
    'inbox.search.clear': () => this.store.setQuery(''),
    'inbox.more': () => { if (this.store.conversationsCursor()) this.store.loadMoreConversations(); },
    'inbox.older': () => { this.current(); if (this.store.olderCursor()) this.store.loadOlder(); },
    'inbox.send': text => this.voiceSend(text),
    'inbox.sendTo': async (name, text) => { await this.voiceOpen(name); await this.voiceSend(text); },
    'inbox.draft.approve': () => this.store.approve(this.draft()),
    'inbox.draft.discard': () => this.store.discard(this.draft()),
    'inbox.lead.create': async () => {
      if (this.current().partnerId) throw new VoiceError('nx.aib.voice.alreadyLinked');
      await this.store.createLead();
    },
    'inbox.lead.open': () => {
      const c = this.current();
      if (!c.partnerId || c.partnerType !== 'LEAD') throw new VoiceError('nx.aib.voice.noLead');
      return this.router.navigate(['/partners/lead', c.partnerId]).then(() => undefined);
    },
    'inbox.link': async name => {
      this.current();
      const wanted = normalize(String(name));
      const list = await firstValueFrom(this.api.getPartners({ q: String(name).trim(), size: 8 }));
      const hit = list.find(p => normalize(p.name) === wanted) ?? list.find(p => normalize(p.name).includes(wanted));
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(name) });
      await this.store.linkPartner(hit.id);
    },
    'inbox.unlink': async () => {
      if (!this.current().partnerId) throw new VoiceError('nx.aib.voice.notLinked');
      await this.store.linkPartner(null);
    },
    'inbox.ignore': () => { this.current(); return this.ignore(); },
  }));
}
