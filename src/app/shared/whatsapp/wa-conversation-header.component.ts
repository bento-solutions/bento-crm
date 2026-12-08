import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ApiService } from '../../services/api.service';
import { WaConversation } from '../../services/domains/whatsapp-inbox.service';
import { IconComponent } from '../../kit/icon.component';
import { conversationTitle, formatPhone, initials } from './wa-format';

interface PartnerHit { id: string; name: string; phone?: string; type?: string }

/**
 * Who the conversation is with, its WhatsApp state (reply window, opt-out), and what can be done
 * about the contact: open the lead, link an existing partner, create a lead, or ignore the number.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-wa-conversation-header',
  imports: [FormsModule, RouterLink, TranslatePipe, IconComponent],
  host: { class: 'block border-b border-line bg-white' },
  template: `
    @let c = conversation();
    <div class="flex items-center gap-3 px-3 py-2.5 min-[640px]:px-4">
      @if (showBack()) {
        <button type="button" class="btn btn-surface btn-icon btn-sm w-8 flex-none" (click)="back.emit()" [attr.aria-label]="'inbox.back' | translate">
          <app-icon name="arrow_back" [size]="18" class="rtl:-scale-x-100" />
        </button>
      }
      <span class="grid size-10 flex-none place-items-center rounded-full bg-tile text-[13px] font-semibold">{{ avatar() }}</span>
      <div class="min-w-0 flex-1">
        <h2 class="card-title truncate">{{ title() }}</h2>
        <p class="truncate text-[12px] text-secondary">
          <span class="num" dir="ltr">{{ phone() }}</span>
          @if (c.displayName && c.displayName !== title()) { · ~{{ c.displayName }} }
        </p>
        <div class="mt-1 flex flex-wrap gap-1">
          @if (c.optedOut) {
            <span class="chip chip-neg">{{ 'inbox.header.optedOut' | translate }}</span>
          } @else if (c.windowOpen) {
            <span class="chip chip-pos">{{ 'inbox.header.windowOpen' | translate }}</span>
          } @else {
            <span class="chip chip-neutral">{{ 'inbox.header.windowClosed' | translate }}</span>
          }
          @if (!c.partnerId) { <span class="chip chip-neutral">{{ 'inbox.header.unknown' | translate }}</span> }
        </div>
      </div>

      <div class="flex flex-none items-center gap-1">
        @if (c.partnerId && c.partnerType === 'LEAD') {
          <a [routerLink]="['/partners/lead', c.partnerId]" class="btn btn-surface btn-sm hidden min-[640px]:inline-flex">
            <app-icon name="open_in_new" [size]="16" />{{ 'inbox.header.openLead' | translate }}
          </a>
        } @else if (!c.partnerId && canCreateLead()) {
          <button type="button" class="btn btn-surface btn-sm" (click)="createLead.emit()" [attr.aria-label]="'inbox.header.createLead' | translate">
            <app-icon name="person_add" [size]="16" /><span class="hidden min-[640px]:inline">{{ 'inbox.header.createLead' | translate }}</span>
          </button>
        }
        <div class="relative">
          <button type="button" class="btn btn-surface btn-icon btn-sm w-8" (click)="menuOpen.set(!menuOpen())"
            [attr.aria-expanded]="menuOpen()" [attr.aria-label]="'inbox.header.more' | translate">
            <app-icon name="more_vert" [size]="18" />
          </button>
          @if (menuOpen()) {
            <div class="popover absolute end-0 top-10 z-30 w-64 p-1.5 text-[13px]">
              @if (c.partnerId && c.partnerType === 'LEAD') {
                <a [routerLink]="['/partners/lead', c.partnerId]" class="flex items-center gap-2 rounded-[10px] px-3 py-2 hover:bg-surface min-[640px]:hidden" (click)="menuOpen.set(false)">
                  <app-icon name="open_in_new" [size]="18" class="text-secondary" />{{ 'inbox.header.openLead' | translate }}
                </a>
              }
              @if (canLink()) {
                @if (linking()) {
                  <div class="grid gap-1.5 px-1.5 py-1.5">
                    <input type="search" class="field bg-surface" [placeholder]="'inbox.linkPartner.search' | translate" [attr.aria-label]="'inbox.linkPartner.search' | translate"
                      [ngModel]="partnerQuery()" (ngModelChange)="searchPartners($event)" />
                    <div class="max-h-48 overflow-y-auto">
                      @for (p of partnerHits(); track p.id) {
                        <button type="button" class="block w-full rounded-[10px] border-0 bg-transparent px-2 py-1.5 text-start hover:bg-surface" (click)="pick(p)">
                          <span class="block truncate font-semibold">{{ p.name }}</span>
                          <span class="num block text-[11px] text-secondary" dir="ltr">{{ p.phone }}</span>
                        </button>
                      } @empty {
                        @if (partnerQuery().length > 1) { <p class="px-2 py-1 text-[12px] text-secondary">{{ 'inbox.linkPartner.none' | translate }}</p> }
                      }
                    </div>
                  </div>
                } @else {
                  <button type="button" class="flex w-full items-center gap-2 rounded-[10px] border-0 bg-transparent px-3 py-2 text-start hover:bg-surface" (click)="linking.set(true)">
                    <app-icon name="link" [size]="18" class="text-secondary" />{{ 'inbox.header.linkPartner' | translate }}
                  </button>
                  @if (c.partnerId) {
                    <button type="button" class="flex w-full items-center gap-2 rounded-[10px] border-0 bg-transparent px-3 py-2 text-start hover:bg-surface" (click)="linkPartner.emit(null); close()">
                      <app-icon name="link_off" [size]="18" class="text-secondary" />{{ 'inbox.header.unlink' | translate }}
                    </button>
                  }
                }
              }
              @if (canIgnore()) {
                <button type="button" class="flex w-full items-center gap-2 rounded-[10px] border-0 bg-transparent px-3 py-2 text-start text-danger hover:bg-surface" (click)="confirmIgnore()">
                  <app-icon name="block" [size]="18" />{{ 'inbox.header.ignore' | translate }}
                </button>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `
})
export class WaConversationHeaderComponent {
  private api = inject(ApiService);

  conversation = input.required<WaConversation>();
  showBack = input(false);
  canLink = input(false);
  canCreateLead = input(false);
  canIgnore = input(false);

  back = output<void>();
  createLead = output<void>();
  linkPartner = output<string | null>();
  ignore = output<void>();

  protected menuOpen = signal(false);
  protected linking = signal(false);
  protected partnerQuery = signal('');
  protected partnerHits = signal<PartnerHit[]>([]);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  protected title = computed(() => conversationTitle(this.conversation()));
  protected avatar = computed(() => initials(this.title()));
  protected phone = computed(() => formatPhone(this.conversation().phone));

  searchPartners(q: string): void {
    this.partnerQuery.set(q);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (q.trim().length < 2) {
      this.partnerHits.set([]);
      return;
    }
    this.searchTimer = setTimeout(() => {
      this.api.getPartners({ q: q.trim(), size: 8 }).subscribe({
        next: list => this.partnerHits.set(list.map(p => ({ id: p.id, name: p.name, phone: p.phone, type: String(p.type) }))),
        error: () => this.partnerHits.set([])
      });
    }, 250);
  }

  pick(p: PartnerHit): void {
    this.linkPartner.emit(p.id);
    this.close();
  }

  confirmIgnore(): void {
    this.close();
    this.ignore.emit();
  }

  close(): void {
    this.menuOpen.set(false);
    this.linking.set(false);
    this.partnerQuery.set('');
    this.partnerHits.set([]);
  }
}
