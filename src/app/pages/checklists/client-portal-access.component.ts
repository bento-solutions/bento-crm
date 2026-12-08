import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { ClientPortalApi, PortalAccount, PortalInvited } from '../../services/domains/client-portal.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';

/**
 * Who at a client company can sign in to the client portal: invite someone (the link is shown
 * once, to copy into WhatsApp too), turn access off and on, rename or remove.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-client-portal-access',
  host: { class: 'block', '(document:keydown.escape)': 'escapeKey()' },
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <section class="card px-5 py-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-3">
          <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="key" [size]="18" /></span>
          <div class="min-w-0">
            <h2 class="card-title truncate">{{ 'portalAccess.title' | translate }}</h2>
            <p class="card-desc">{{ 'portalAccess.subtitle' | translate }}</p>
          </div>
        </div>
        @if (canWrite()) {
          <button type="button" class="btn btn-white btn-sm flex-none" (click)="openInvite()"><app-icon name="person_add" [size]="16" /> {{ 'portalAccess.invite' | translate }}</button>
        }
      </div>

      @if (invited(); as inv) {
        <div class="tile-white mt-3 grid gap-2 px-4 py-3 text-[13px]" role="status">
          <div class="flex items-start gap-2">
            <app-icon [name]="inv.emailed ? 'check_circle' : 'warning'" [size]="18" [class]="inv.emailed ? 'text-conf-high' : 'text-conf-mid'" />
            <span class="min-w-0">{{ (inv.emailed ? 'portalAccess.invitedEmailed' : 'portalAccess.invitedNotEmailed') | translate: { email: inv.account.email } }}</span>
          </div>
          <div class="flex min-w-0 items-center gap-2">
            <input class="field min-w-0 flex-1 bg-surface font-mono text-[12px]" dir="ltr" readonly [value]="inv.inviteUrl" [attr.aria-label]="'portalAccess.inviteLink' | translate" />
            <button type="button" class="btn btn-black flex-none" (click)="copy(inv.inviteUrl)"><app-icon name="content_copy" [size]="16" /> {{ 'portalAccess.copy' | translate }}</button>
            <button type="button" class="btn btn-surface btn-icon flex-none" (click)="invited.set(null)" [attr.aria-label]="'nx.common.close' | translate" [title]="'nx.common.close' | translate"><app-icon name="close" [size]="18" /></button>
          </div>
        </div>
      }
      @if (failed()) { <p class="mt-3 flex items-center gap-2 text-[13px] text-danger" role="alert"><app-icon name="error" [size]="18" /> {{ 'portalAccess.loadFailed' | translate }}</p> }

      <div class="mt-2 divide-y divide-line">
        @for (a of accounts(); track a.id) {
          <div class="flex flex-wrap items-center gap-2 py-2.5">
            <!-- Full width on phones so the name and email stay readable; status and actions go below. -->
            <div class="w-full min-w-0 min-[640px]:w-auto min-[640px]:flex-1">
              @if (renaming()?.id === a.id) {
                <div class="flex items-center gap-1">
                  <input class="field min-w-0 flex-1" maxlength="120" [(ngModel)]="renameValue" (keyup.enter)="saveRename(a)" [attr.aria-label]="'portalAccess.displayName' | translate" />
                  <button type="button" class="btn btn-black" [disabled]="busy()" (click)="saveRename(a)">{{ 'nx.common.save' | translate }}</button>
                  <button type="button" class="btn btn-ghost" (click)="renaming.set(null)">{{ 'nx.common.cancel' | translate }}</button>
                </div>
              } @else {
                <div class="truncate text-[14px] font-medium">{{ a.displayName || a.email }}</div>
                <div class="truncate text-[12px] text-secondary">
                  @if (a.displayName) { {{ a.email }} · }
                  @if (a.invitePending) { {{ 'portalAccess.pendingUntil' | translate: { date: date(a.inviteExpiresAt) } }} }
                  @else if (a.lastLoginAt) { {{ 'portalAccess.lastLogin' | translate: { date: date(a.lastLoginAt) } }} }
                  @else { {{ 'portalAccess.neverSignedIn' | translate }} }
                </div>
              }
            </div>
            <span class="chip flex-none" [class]="!a.active ? 'chip-neutral' : a.invitePending ? 'chip-axis' : 'chip-pos'">
              {{ (!a.active ? 'portalAccess.inactive' : a.invitePending ? 'portalAccess.pending' : 'portalAccess.active') | translate }}
            </span>
            @if (canWrite() && renaming()?.id !== a.id) {
              <div class="flex flex-none flex-wrap gap-1">
                @if (a.invitePending) {
                  <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="resend(a)">{{ 'portalAccess.resend' | translate }}</button>
                }
                <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="toggle(a)">{{ (a.active ? 'portalAccess.deactivate' : 'portalAccess.activate') | translate }}</button>
                <button type="button" class="btn btn-white btn-sm" (click)="startRename(a)">{{ 'portalAccess.rename' | translate }}</button>
                <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="remove(a)">{{ 'nx.common.delete' | translate }}</button>
              </div>
            }
          </div>
        } @empty {
          @if (!failed()) { <p class="py-2 text-[13px] text-secondary">{{ 'portalAccess.none' | translate }}</p> }
        }
      </div>
    </section>

    <app-dialog [open]="!!inviteForm()" [title]="'portalAccess.inviteTitle' | translate" [width]="480" [closeLabel]="'nx.common.close' | translate" (closed)="inviteClosed()">
      @if (inviteForm(); as f) {
        <fieldset class="card grid gap-3 p-4" [disabled]="busy()">
          <label><span class="field-label">{{ 'portalAccess.email' | translate }} *</span>
            <input class="field" type="email" maxlength="200" autocomplete="off" dir="ltr" [(ngModel)]="f.email" /></label>
          <label><span class="field-label">{{ 'portalAccess.displayName' | translate }}</span>
            <input class="field" maxlength="120" autocomplete="off" [(ngModel)]="f.displayName" /></label>
          <p class="text-[12px] text-secondary">{{ 'portalAccess.inviteHint' | translate }}</p>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="inviteForm.set(null)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !validEmail(f.email)" (click)="invite(f.email, f.displayName)">{{ 'portalAccess.sendInvite' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class ClientPortalAccessComponent {
  private api = inject(ClientPortalApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  partnerId = input.required<string>();

  accounts = signal<PortalAccount[]>([]);
  failed = signal(false);
  busy = signal(false);
  invited = signal<PortalInvited | null>(null);
  inviteForm = signal<{ email: string; displayName: string } | null>(null);
  renaming = signal<PortalAccount | null>(null);
  renameValue = '';

  constructor() {
    effect(() => {
      const id = this.partnerId();
      untracked(() => { if (id) this.load(); });
    });
  }

  canWrite(): boolean { return this.state.hasAuthority('PARTNERS_WRITE'); }

  load(): void {
    this.api.accounts(this.partnerId()).subscribe({
      next: a => { this.accounts.set(a ?? []); this.failed.set(false); },
      error: () => this.failed.set(true),
    });
  }

  openInvite(): void {
    this.inviteForm.set({ email: '', displayName: '' });
  }

  validEmail(v: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v ?? '').trim());
  }

  invite(email: string, displayName?: string | null): void {
    this.busy.set(true);
    this.api.invite(this.partnerId(), email.trim(), displayName?.trim() || null).subscribe({
      next: res => {
        this.busy.set(false);
        this.inviteForm.set(null);
        this.invited.set(res);
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  /** Inviting the same email again sends a fresh link. */
  resend(a: PortalAccount): void {
    this.invite(a.email, a.displayName);
  }

  toggle(a: PortalAccount): void {
    this.patch(a, { active: !a.active }, a.active ? 'portalAccess.deactivated' : 'portalAccess.activated');
  }

  startRename(a: PortalAccount): void {
    this.renameValue = a.displayName ?? '';
    this.renaming.set(a);
  }

  saveRename(a: PortalAccount): void {
    this.patch(a, { displayName: this.renameValue.trim() }, 'portalAccess.renamed', () => this.renaming.set(null));
  }

  async remove(a: PortalAccount): Promise<void> {
    if (!(await this.confirm.ask({
      title: this.i18n.t('portalAccess.confirmRemove', { email: a.email }),
      message: this.i18n.t('portalAccess.confirmRemoveText'),
      danger: true,
    }))) return;
    this.busy.set(true);
    this.api.remove(a.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('portalAccess.removed'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  copy(url: string): void {
    navigator.clipboard?.writeText(url).then(
      () => this.toast.show(this.i18n.t('portalAccess.copied'), { type: 'success' }),
      () => this.toast.show(this.i18n.t('portalAccess.copyFailed'), { type: 'error' }),
    );
  }

  onEscape(): void {
    if (this.busy()) return;
    if (this.inviteForm()) this.inviteForm.set(null);
    else if (this.renaming()) this.renaming.set(null);
  }

  date(iso: string | null | undefined): string { return shortDate(iso); }

  private patch(a: PortalAccount, body: { active?: boolean; displayName?: string | null }, messageKey: string, after?: () => void): void {
    this.busy.set(true);
    this.api.update(a.id, body).subscribe({
      next: () => {
        this.busy.set(false);
        after?.();
        this.toast.show(this.i18n.t(messageKey), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The kit dialog also closes on Escape; onEscape() above decides (nothing while a request runs), so the key is left to it. */
  private viaEscape = false;
  protected escapeKey(): void { this.viaEscape = true; setTimeout(() => (this.viaEscape = false)); this.onEscape(); }
  protected inviteClosed(): void { if (!this.viaEscape) this.inviteForm.set(null); }

  // Voice commands (voice/commands/portal.commands.ts): the Invite button, optionally with the address that was dictated.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'portal.invite.form': email => {
      if (!this.canWrite()) throw new VoiceError('nx.cl.voice.noRight');
      this.openInvite();
      const spoken = String(email ?? '').replace(/\s+(?:at|arobase)\s+/i, '@').replace(/\s+(?:dot|point)\s+/gi, '.').replace(/\s+/g, '');
      if (spoken) this.inviteForm.set({ email: spoken, displayName: '' });
    },
  }));
}
