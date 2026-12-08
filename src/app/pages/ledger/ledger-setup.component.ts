import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  BankPostingMode, GeneralSetupRow, LedgerAccount, LedgerApi, PartnerGroup, PartnerGroupSide, PostingGroup, PostingSetup, RepostResult, VatRule, VatSetupRow,
} from '../../services/domains/ledger.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { shortDate } from '../../shared/bank.util';
import { categoryLabel } from '../bank/bank-labels';
import { LedgerPickerComponent, PickerOption } from './ledger-picker.component';
import { errorDetail, sourceLabel } from './ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

type Section = 'groups' | 'general' | 'vat' | 'bank' | 'categories';
type GroupKind = 'business-groups' | 'product-groups';

interface GroupForm {
  /** A partner group (with its side and account) or a business / product group. */
  kind: 'partner' | GroupKind;
  id?: string;
  code: string;
  name: string;
  side: PartnerGroupSide;
  accountId: string | null;
}

/**
 * General Ledger → Posting setup: which accounts automatic postings use. Partner groups give the
 * receivable / payable account, business × product groups the sales and purchase accounts, VAT
 * rates their VAT accounts, then the bank, cash and category accounts. Also the posting start
 * date and, for admins, re-posting the documents dated since then.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-setup',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, SegmentedComponent, LedgerPickerComponent],
  template: `
    @if (setup(); as s) {
      <!-- Start date and history -->
      <section class="card px-5 py-4">
        <div class="flex flex-wrap items-end gap-2">
          <label class="w-full min-w-0 min-[640px]:w-48"><span class="field-label">{{ 'ledger.setup.startDate' | translate }}</span>
            <input type="date" class="field num" [disabled]="!canWrite() || busy()" [ngModel]="startDate()" (ngModelChange)="startDate.set($event)" /></label>
          @if (canWrite()) {
            <button type="button" class="btn btn-white" [disabled]="busy() || !startDate() || startDate() === (s.startDate ?? '')" (click)="saveStartDate()">{{ 'ledger.save' | translate }}</button>
          }
          <p class="min-w-48 basis-full pb-1 text-[12px] text-secondary min-[640px]:flex-1 min-[640px]:basis-auto">{{ 'ledger.setup.startDateHint' | translate }}</p>
          @if (canClose()) {
            <button type="button" class="btn btn-white ms-auto" [disabled]="busy()" (click)="repost()"><app-icon name="history" [size]="18" />{{ 'ledger.setup.repost' | translate }}</button>
          }
        </div>
        @if (repostResult(); as r) {
          <div class="mt-3 grid gap-2">
            <p class="rounded-[12px] px-4 py-3 text-[13px]" [class]="r.errors?.length ? 'bg-tile text-conf-mid' : 'bg-primary-wash'" role="status">
              {{ 'ledger.setup.repostDone' | translate: { posted: r.posted, skipped: r.skipped, errors: r.errors?.length ?? 0 } }}</p>
            @if (r.errors?.length) {
              <div class="hscroll">
                <table class="ptable [&_td]:py-2">
                  <thead><tr>
                    <th>{{ 'ledger.entries.source' | translate }}</th>
                    <th>{{ 'ledger.label' | translate }}</th>
                    <th>{{ 'ledger.setup.repostError' | translate }}</th>
                  </tr></thead>
                  <tbody>
                    @for (e of r.errors; track e.sourceType + e.sourceId) {
                      <tr>
                        <td class="whitespace-nowrap">{{ source(e.sourceType) }}</td>
                        <td class="font-medium">{{ e.label || '—' }}</td>
                        <td class="t-muted min-w-48">{{ e.message || '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        }
      </section>

      @if (!canWrite()) {
        <p class="tile flex items-start gap-2 px-4 py-3 text-[13px]" role="status"><app-icon name="lock" [size]="18" /><span>{{ 'ledger.setup.readOnly' | translate }}</span></p>
      }

      <div class="hscroll">
        <app-segmented class="min-w-[560px] min-[1024px]:max-w-[720px]" [options]="sectionOptions()" [value]="section()" (valueChange)="pickSection($event)" />
      </div>

      @switch (section()) {
        @case ('groups') {
          @for (side of sides; track side) {
            <section class="card px-3 pb-4 pt-4">
              <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
                <div class="min-w-0">
                  <h3 class="card-title">{{ ('ledger.setup.partnerGroups.' + side) | translate }}</h3>
                  <p class="card-desc">{{ ('ledger.setup.partnerGroupsHint.' + side) | translate }}</p>
                </div>
                @if (canWrite()) {
                  <button type="button" class="btn btn-white btn-sm ms-auto" [disabled]="busy()" (click)="openPartnerGroup(side)"><app-icon name="add" [size]="16" />{{ 'ledger.setup.addGroup' | translate }}</button>
                }
              </div>
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'ledger.code' | translate }}</th>
                    <th>{{ 'ledger.setup.name' | translate }}</th>
                    <th>{{ 'ledger.account' | translate }}</th>
                    <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (g of partnerGroups(side); track g.id) {
                      <tr>
                        <td class="num whitespace-nowrap font-medium">{{ g.code }}
                          @if (g.isDefault) { <span class="chip chip-axis ms-1">{{ 'ledger.setup.default' | translate }}</span> }</td>
                        <td class="min-w-32">{{ g.name }}</td>
                        <td class="min-w-56">
                          <app-ledger-picker [items]="accountOptions()" [value]="g.accountId ?? null" (valueChange)="setPartnerGroupAccount(g, $event)"
                                             [placeholder]="g.accountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                             [ariaLabel]="'ledger.account' | translate" [disabled]="!canWrite() || busy()" />
                        </td>
                        <td class="whitespace-nowrap text-end">
                          @if (canWrite()) {
                            <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="editPartnerGroup(g)">{{ 'ledger.rename' | translate }}</button>
                            @if (!g.isDefault) {
                              <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="makeDefaultPartnerGroup(g)">{{ 'ledger.setup.makeDefault' | translate }}</button>
                              <button type="button" class="btn btn-ghost btn-sm text-danger" [disabled]="busy()" (click)="removePartnerGroup(g)">{{ 'ledger.delete' | translate }}</button>
                            }
                          }
                        </td>
                      </tr>
                    } @empty {
                      <tr><td colspan="4" class="t-muted text-center">{{ 'ledger.setup.noGroup' | translate }}</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }
          <div class="grid grid-cols-1 gap-2 min-[1280px]:grid-cols-2">
            @for (k of groupKinds; track k) {
              <section class="card px-3 pb-4 pt-4">
                <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
                  <div class="min-w-0">
                    <h3 class="card-title">{{ ('ledger.setup.' + k) | translate }}</h3>
                    <p class="card-desc">{{ ('ledger.setup.' + k + 'Hint') | translate }}</p>
                  </div>
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-sm ms-auto" [disabled]="busy()" (click)="openGroup(k)"><app-icon name="add" [size]="16" />{{ 'ledger.setup.addGroup' | translate }}</button>
                  }
                </div>
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'ledger.code' | translate }}</th>
                      <th>{{ 'ledger.setup.name' | translate }}</th>
                      <th>{{ (k === 'product-groups' ? 'ledger.setup.vatCode' : 'ledger.setup.vatRule') | translate }}</th>
                      <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                    </tr></thead>
                    <tbody>
                      @for (g of groups(k); track g.id) {
                        <tr>
                          <td class="num whitespace-nowrap font-medium">{{ g.code }}
                            @if (g.isDefault) { <span class="chip chip-axis ms-1">{{ 'ledger.setup.default' | translate }}</span> }</td>
                          <td class="min-w-32">{{ g.name }}</td>
                          <td class="min-w-40">
                            @if (k === 'product-groups') {
                              <select class="field" [disabled]="!canWrite() || busy()" [attr.aria-label]="('ledger.setup.vatCode' | translate) + ' · ' + g.code"
                                      [ngModel]="g.vatCode ?? null" (ngModelChange)="setGroupVat(k, g, { vatCode: $event })">
                                <option [ngValue]="null">{{ 'ledger.setup.vatCodeDefault' | translate }}</option>
                                @for (c of vatCodes(); track c.code) { <option [ngValue]="c.code">{{ vatLabel(c.code) }}</option> }
                              </select>
                            } @else {
                              <div class="flex flex-wrap gap-2">
                                <select class="field w-auto" [disabled]="!canWrite() || busy()" [attr.aria-label]="('ledger.setup.vatRule' | translate) + ' · ' + g.code"
                                        [ngModel]="g.vatRule ?? 'STANDARD'" (ngModelChange)="setGroupVat(k, g, { vatRule: $event, exemptVatCode: $event === 'EXEMPT' ? (g.exemptVatCode ?? firstExemptCode()) : null })">
                                  <option value="STANDARD">{{ 'ledger.setup.vatRule.STANDARD' | translate }}</option>
                                  <option value="EXEMPT">{{ 'ledger.setup.vatRule.EXEMPT' | translate }}</option>
                                </select>
                                @if (g.vatRule === 'EXEMPT') {
                                  <select class="field w-auto" [disabled]="!canWrite() || busy()" [attr.aria-label]="('ledger.setup.exemptVatCode' | translate) + ' · ' + g.code"
                                          [ngModel]="g.exemptVatCode ?? null" (ngModelChange)="setGroupVat(k, g, { vatRule: 'EXEMPT', exemptVatCode: $event })">
                                    @for (c of vatCodes(); track c.code) { <option [ngValue]="c.code">{{ vatLabel(c.code) }}</option> }
                                  </select>
                                }
                              </div>
                            }
                          </td>
                          <td class="whitespace-nowrap text-end">
                            @if (canWrite()) {
                              <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="editGroup(k, g)">{{ 'ledger.rename' | translate }}</button>
                              @if (!g.isDefault) {
                                <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="makeDefaultGroup(k, g)">{{ 'ledger.setup.makeDefault' | translate }}</button>
                                <button type="button" class="btn btn-ghost btn-sm text-danger" [disabled]="busy()" (click)="removeGroup(k, g)">{{ 'ledger.delete' | translate }}</button>
                              }
                            }
                          </td>
                        </tr>
                      } @empty {
                        <tr><td colspan="4" class="t-muted text-center">{{ 'ledger.setup.noGroup' | translate }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
              </section>
            }
          </div>
        }

        @case ('general') {
          <section class="card px-3 pb-4 pt-4">
            <div class="px-2 pb-3">
              <h3 class="card-title">{{ 'ledger.setup.general' | translate }}</h3>
              <p class="card-desc">{{ 'ledger.setup.generalHint' | translate }}</p>
            </div>
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'ledger.setup.businessGroup' | translate }}</th>
                  @for (p of s.productGroups ?? []; track p.id) {
                    <th class="min-w-64"><span class="num">{{ p.code }}</span> · {{ p.name }}</th>
                  }
                </tr></thead>
                <tbody>
                  @for (b of s.businessGroups ?? []; track b.id) {
                    <tr>
                      <td class="whitespace-nowrap align-top">
                        <div class="num font-medium">{{ b.code }}</div>
                        <div class="text-[12px] text-secondary">{{ b.name }}</div>
                      </td>
                      @for (p of s.productGroups ?? []; track p.id) {
                        <td class="align-top">
                          @if (cell(b.id, p.id); as c) {
                            <div class="grid gap-2">
                              <div><span class="field-label">{{ 'ledger.setup.sales' | translate }}</span>
                                <app-ledger-picker [items]="accountOptions()" [value]="c.salesAccountId ?? null" (valueChange)="setGeneral(c, { salesAccountId: $event })"
                                                   [placeholder]="c.salesAccountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                                   [ariaLabel]="('ledger.setup.sales' | translate) + ' · ' + b.code + ' · ' + p.code" [disabled]="!canWrite() || busy()" /></div>
                              <div><span class="field-label">{{ 'ledger.setup.purchases' | translate }}</span>
                                <app-ledger-picker [items]="accountOptions()" [value]="c.purchaseAccountId ?? null" (valueChange)="setGeneral(c, { purchaseAccountId: $event })"
                                                   [placeholder]="c.purchaseAccountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                                   [ariaLabel]="('ledger.setup.purchases' | translate) + ' · ' + b.code + ' · ' + p.code" [disabled]="!canWrite() || busy()" /></div>
                            </div>
                          } @else {
                            <span class="text-secondary">—</span>
                          }
                        </td>
                      }
                    </tr>
                  } @empty {
                    <tr><td class="t-muted text-center">{{ 'ledger.setup.noGroup' | translate }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @case ('vat') {
          <section class="card px-3 pb-4 pt-4">
            <div class="px-2 pb-3">
              <h3 class="card-title">{{ 'ledger.setup.vat' | translate }}</h3>
              <p class="card-desc">{{ 'ledger.setup.vatHint' | translate }}</p>
            </div>
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'ledger.code' | translate }}</th>
                  <th>{{ 'ledger.setup.name' | translate }}</th>
                  <th class="text-end">{{ 'ledger.setup.rate' | translate }}</th>
                  <th>{{ 'ledger.setup.collected' | translate }}</th>
                  <th>{{ 'ledger.setup.recoverable' | translate }}</th>
                  <th>{{ 'ledger.setup.mention' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (v of s.vatSetup ?? []; track v.id) {
                    <tr>
                      <td class="num whitespace-nowrap font-medium">{{ v.code }}</td>
                      <td class="min-w-32">{{ v.name }}
                        @if (v.exempt) { <span class="chip chip-neutral ms-1">{{ 'ledger.setup.exempt' | translate }}</span> }</td>
                      <td class="t-num whitespace-nowrap">{{ rate(v.rate) }}</td>
                      @if (v.exempt) {
                        <td class="t-muted">—</td><td class="t-muted">—</td>
                      } @else {
                        <td class="min-w-56">
                          <app-ledger-picker [items]="accountOptions()" [value]="v.collectedAccountId ?? null" (valueChange)="setVat(v, { collectedAccountId: $event })"
                                             [placeholder]="v.collectedAccountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                             [ariaLabel]="('ledger.setup.collected' | translate) + ' · ' + v.code" [disabled]="!canWrite() || busy()" />
                        </td>
                        <td class="min-w-56">
                          <app-ledger-picker [items]="accountOptions()" [value]="v.recoverableAccountId ?? null" (valueChange)="setVat(v, { recoverableAccountId: $event })"
                                             [placeholder]="v.recoverableAccountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                             [ariaLabel]="('ledger.setup.recoverable' | translate) + ' · ' + v.code" [disabled]="!canWrite() || busy()" />
                        </td>
                      }
                      <td class="min-w-64">
                        <input #mention class="field" maxlength="255" [disabled]="!canWrite() || busy()" [placeholder]="'ledger.setup.mentionHint' | translate"
                               [attr.aria-label]="('ledger.setup.mention' | translate) + ' · ' + v.code"
                               [ngModel]="v.mention ?? ''" (change)="setMention(v, mention.value)" />
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="6" class="t-muted text-center">{{ 'ledger.setup.noVat' | translate }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @case ('bank') {
          <section class="card px-5 py-4">
            <h3 class="card-title">{{ 'ledger.setup.bankPosting' | translate }}</h3>
            <p class="card-desc">{{ 'ledger.setup.bankPostingHint' | translate }}</p>
            <div class="mt-3 grid grid-cols-1 gap-2 min-[640px]:grid-cols-2" role="radiogroup" [attr.aria-label]="'ledger.setup.bankPosting' | translate">
              @for (m of bankModes; track m) {
                <button type="button" role="radio" class="tile-white flex cursor-pointer items-start gap-2.5 border-0 px-3 py-2.5 text-start text-[13px] disabled:cursor-default"
                        [class]="bankMode() === m ? 'outline outline-2 -outline-offset-2 outline-black' : ''"
                        [attr.aria-checked]="bankMode() === m" [disabled]="!canWrite() || busy()" (click)="setBankMode(m)">
                  <app-icon class="shrink-0" [name]="m === 'ON_VALIDATION' ? 'fact_check' : 'bolt'" />
                  <span class="min-w-0 flex-1">
                    <span class="block font-medium">{{ ('ledger.setup.bankMode.' + m) | translate }}</span>
                    <span class="block text-[12px] text-secondary">{{ ('ledger.setup.bankModeHint.' + m) | translate }}</span>
                  </span>
                  @if (bankMode() === m) { <app-icon class="shrink-0" name="check_circle" [size]="18" [fill]="true" /> }
                </button>
              }
            </div>
          </section>
          <section class="card px-3 pb-4 pt-4">
            <div class="px-2 pb-3">
              <h3 class="card-title">{{ 'ledger.setup.bank' | translate }}</h3>
              <p class="card-desc">{{ 'ledger.setup.bankHint' | translate }}</p>
            </div>
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'ledger.setup.bankAccount' | translate }}</th>
                  <th>{{ 'ledger.account' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (b of s.bankAccounts ?? []; track b.bankAccountId) {
                    <tr>
                      <td class="min-w-40 font-medium">{{ b.bankAccountName }}</td>
                      <td class="min-w-56">
                        <app-ledger-picker [items]="accountOptions()" [value]="b.accountId ?? null" (valueChange)="setBank(b.bankAccountId, $event)"
                                           [placeholder]="b.accountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                           [ariaLabel]="('ledger.account' | translate) + ' · ' + b.bankAccountName" [disabled]="!canWrite() || busy()" />
                      </td>
                    </tr>
                  }
                  <tr>
                    <td class="min-w-40 font-medium">{{ 'ledger.setup.cash' | translate }}</td>
                    <td class="min-w-56">
                      <app-ledger-picker [items]="accountOptions()" [value]="s.cashAccountId ?? null" (valueChange)="setCash($event)"
                                         [placeholder]="s.cashAccountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                         [ariaLabel]="'ledger.setup.cash' | translate" [disabled]="!canWrite() || busy()" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        }

        @case ('categories') {
          <div class="grid grid-cols-1 gap-2 min-[1280px]:grid-cols-2">
            @for (k of categoryKinds; track k) {
              <section class="card px-3 pb-4 pt-4">
                <div class="px-2 pb-3">
                  <h3 class="card-title">{{ ('ledger.setup.' + k) | translate }}</h3>
                  <p class="card-desc">{{ ('ledger.setup.' + k + 'Hint') | translate }}</p>
                </div>
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'ledger.setup.category' | translate }}</th>
                      <th>{{ 'ledger.account' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (c of categoryRows(k); track c.category) {
                        <tr>
                          <td class="min-w-32">{{ categoryName(k, c.category) }}</td>
                          <td class="min-w-56">
                            <app-ledger-picker [items]="accountOptions()" [value]="c.accountId ?? null" (valueChange)="setCategory(k, c.category, $event)"
                                               [placeholder]="c.accountCode || ('ledger.entries.pickAccount' | translate)" [emptyLabel]="'ledger.noMatch' | translate"
                                               [ariaLabel]="('ledger.account' | translate) + ' · ' + categoryName(k, c.category)" [disabled]="!canWrite() || busy()" />
                          </td>
                        </tr>
                      } @empty {
                        <tr><td colspan="2" class="t-muted text-center">{{ 'ledger.setup.noCategory' | translate }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
              </section>
            }
          </div>
        }
      }
    } @else {
      <section class="card px-5 py-4">
        <app-empty-state icon="tune" [title]="(loading() ? 'ledger.loading' : 'ledger.setup.unavailableTitle') | translate"
                         [text]="loading() ? '' : ('ledger.setup.unavailableText' | translate)" />
      </section>
    }

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="formTitle(f) | translate" [closeLabel]="'ledger.cancel' | translate" (closed)="form.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'ledger.code' | translate }}</span>
            <input class="field num" name="ledger-group-code" maxlength="20" [disabled]="!!f.id" [(ngModel)]="f.code" /></label>
          <label class="block"><span class="field-label">{{ 'ledger.setup.name' | translate }}</span>
            <input class="field" name="ledger-group-name" maxlength="100" [(ngModel)]="f.name" /></label>
          @if (f.kind === 'partner') {
            <div class="block"><span class="field-label">{{ 'ledger.account' | translate }}</span>
              <app-ledger-picker [items]="accountOptions()" [(value)]="f.accountId" [placeholder]="'ledger.entries.pickAccount' | translate"
                                 [emptyLabel]="'ledger.noMatch' | translate" [ariaLabel]="'ledger.account' | translate" [disabled]="busy()" />
              <span class="mt-1.5 block text-[12px] text-secondary">{{ ('ledger.setup.partnerGroupsHint.' + f.side) | translate }}</span></div>
          } @else if (!f.id) {
            <p class="text-[12px] text-secondary">{{ 'ledger.setup.newGroupHint' | translate }}</p>
          }
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'ledger.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !formValid(f)" (click)="saveForm(f)">{{ 'ledger.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class LedgerSetupComponent implements OnInit {
  private api = inject(LedgerApi);
  private store = inject(LedgerGroupsStore);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  readonly sections: { key: Section; label: string }[] = [
    { key: 'groups', label: 'ledger.setup.section.groups' },
    { key: 'general', label: 'ledger.setup.section.general' },
    { key: 'vat', label: 'ledger.setup.section.vat' },
    { key: 'bank', label: 'ledger.setup.section.bank' },
    { key: 'categories', label: 'ledger.setup.section.categories' },
  ];
  readonly sides: PartnerGroupSide[] = ['CUSTOMER', 'SUPPLIER'];
  readonly groupKinds: GroupKind[] = ['business-groups', 'product-groups'];
  readonly categoryKinds: ('bank-categories' | 'expense-categories')[] = ['bank-categories', 'expense-categories'];
  readonly bankModes: BankPostingMode[] = ['ON_VALIDATION', 'ON_IMPORT'];

  setup = signal<PostingSetup | null>(null);
  accounts = signal<LedgerAccount[]>([]);
  loading = signal(true);
  busy = signal(false);
  section = signal<Section>('groups');
  startDate = signal('');
  form = signal<GroupForm | null>(null);
  repostResult = signal<RepostResult | null>(null);

  accountOptions = computed<PickerOption[]>(() => this.accounts().map(a => ({ id: a.id, code: a.code, label: a.name })));
  private cells = computed(() => {
    const m = new Map<string, GeneralSetupRow>();
    for (const r of this.setup()?.generalSetup ?? []) m.set(`${r.businessGroupId}|${r.productGroupId}`, r);
    return m;
  });

  vatCodes = computed(() => this.setup()?.vatSetup ?? []);
  bankMode = computed<BankPostingMode>(() => this.setup()?.bankPostingMode ?? 'ON_VALIDATION');

  canWrite(): boolean { return this.state.hasAuthority('LEDGER_WRITE'); }
  canClose(): boolean { return this.state.hasAuthority('LEDGER_CLOSE'); }

  ngOnInit(): void {
    this.api.accounts().subscribe({ next: a => this.accounts.set(a ?? []), error: e => this.fail(e) });
    this.api.postingSetup().subscribe({
      next: s => { this.apply(s); this.loading.set(false); },
      // A server without phase 2 answers 404: the empty state says the setup is not available.
      error: () => this.loading.set(false),
    });
  }

  partnerGroups(side: PartnerGroupSide): PartnerGroup[] {
    return (this.setup()?.partnerGroups ?? []).filter(g => g.side === side);
  }

  groups(k: GroupKind): PostingGroup[] {
    return (k === 'business-groups' ? this.setup()?.businessGroups : this.setup()?.productGroups) ?? [];
  }

  cell(businessGroupId: string, productGroupId: string): GeneralSetupRow | undefined {
    return this.cells().get(`${businessGroupId}|${productGroupId}`);
  }

  categoryRows(k: 'bank-categories' | 'expense-categories') {
    return (k === 'bank-categories' ? this.setup()?.bankCategories : this.setup()?.expenseCategories) ?? [];
  }

  categoryName(k: 'bank-categories' | 'expense-categories', c: string): string {
    if (k === 'bank-categories') return categoryLabel(this.i18n, c);
    const key = `expenses.cat.${c}`;
    const label = this.i18n.t(key);
    return label === key ? c.charAt(0) + c.slice(1).toLowerCase().replace(/_/g, ' ') : label;
  }

  // Accounts
  setPartnerGroupAccount(g: PartnerGroup, accountId: string | null): void {
    if (!accountId || accountId === g.accountId) return;
    this.write(this.api.updatePartnerGroup(g.id, { accountId }));
  }

  setGeneral(c: GeneralSetupRow, patch: { salesAccountId?: string | null; purchaseAccountId?: string | null }): void {
    const next = { salesAccountId: c.salesAccountId ?? null, purchaseAccountId: c.purchaseAccountId ?? null, ...patch };
    if (next.salesAccountId === (c.salesAccountId ?? null) && next.purchaseAccountId === (c.purchaseAccountId ?? null)) return;
    this.write(this.api.updateGeneralSetup(c.id, next));
  }

  setVat(v: VatSetupRow, patch: { collectedAccountId?: string | null; recoverableAccountId?: string | null }): void {
    const next = { collectedAccountId: v.collectedAccountId ?? null, recoverableAccountId: v.recoverableAccountId ?? null, ...patch };
    if (next.collectedAccountId === (v.collectedAccountId ?? null) && next.recoverableAccountId === (v.recoverableAccountId ?? null)) return;
    this.write(this.api.updateVatSetup(v.id, next));
  }

  setMention(v: VatSetupRow, value: string): void {
    const mention = value.trim() || null;
    if (mention === (v.mention ?? null)) return;
    this.write(this.api.updateVatSetup(v.id, {
      collectedAccountId: v.collectedAccountId ?? null, recoverableAccountId: v.recoverableAccountId ?? null, mention,
    }));
  }

  setGroupVat(kind: GroupKind, g: PostingGroup, patch: { vatCode?: string | null; vatRule?: VatRule; exemptVatCode?: string | null }): void {
    if (kind === 'product-groups') {
      if ((patch.vatCode ?? null) === (g.vatCode ?? null)) return;
      this.write(this.api.updateGroup(kind, g.id, { vatCode: patch.vatCode ?? null }));
      return;
    }
    const vatRule = patch.vatRule ?? g.vatRule ?? 'STANDARD';
    const exemptVatCode = vatRule === 'EXEMPT' ? (patch.exemptVatCode ?? g.exemptVatCode ?? null) : null;
    if (vatRule === (g.vatRule ?? 'STANDARD') && exemptVatCode === (g.exemptVatCode ?? null)) return;
    this.write(this.api.updateGroup(kind, g.id, { vatRule, exemptVatCode }));
  }

  /** The code an EXEMPT business group starts with. */
  firstExemptCode(): string | null {
    const codes = this.vatCodes();
    return codes.find(c => c.code === 'EXPORT')?.code ?? codes.find(c => c.exempt)?.code ?? null;
  }

  vatLabel(code: string): string { return this.store.vatLabel(code); }

  setBankMode(mode: BankPostingMode): void {
    if (mode !== this.bankMode()) this.write(this.api.updateBankPostingMode(mode));
  }

  setBank(bankAccountId: string, accountId: string | null): void {
    if (accountId) this.write(this.api.updateBankSetup(bankAccountId, accountId));
  }

  setCash(accountId: string | null): void {
    if (accountId && accountId !== this.setup()?.cashAccountId) this.write(this.api.updateCashSetup(accountId));
  }

  setCategory(k: 'bank-categories' | 'expense-categories', category: string, accountId: string | null): void {
    if (accountId) this.write(this.api.updateCategorySetup(k, category, accountId));
  }

  saveStartDate(): void {
    const d = this.startDate();
    if (d) this.write(this.api.updateStartDate(d), 'ledger.setup.startDateSaved');
  }

  // Groups
  openPartnerGroup(side: PartnerGroupSide): void {
    this.form.set({ kind: 'partner', code: '', name: '', side, accountId: null });
  }

  editPartnerGroup(g: PartnerGroup): void {
    this.form.set({ kind: 'partner', id: g.id, code: g.code, name: g.name, side: g.side, accountId: g.accountId ?? null });
  }

  openGroup(kind: GroupKind): void {
    this.form.set({ kind, code: '', name: '', side: 'CUSTOMER', accountId: null });
  }

  editGroup(kind: GroupKind, g: PostingGroup): void {
    this.form.set({ kind, id: g.id, code: g.code, name: g.name, side: 'CUSTOMER', accountId: null });
  }

  formTitle(f: GroupForm): string {
    const what = f.kind === 'partner' ? `partnerGroups.${f.side}` : f.kind;
    return `ledger.setup.${f.id ? 'edit' : 'add'}.${what}`;
  }

  formValid(f: GroupForm): boolean {
    return !!f.code.trim() && !!f.name.trim() && (f.kind !== 'partner' || !!f.accountId);
  }

  saveForm(f: GroupForm): void {
    const code = f.code.trim();
    const name = f.name.trim();
    let call: Observable<PostingSetup>;
    if (f.kind === 'partner') {
      call = f.id
        ? this.api.updatePartnerGroup(f.id, { name, accountId: f.accountId ?? undefined })
        : this.api.createPartnerGroup({ code, name, side: f.side, accountId: f.accountId as string });
    } else {
      call = f.id ? this.api.updateGroup(f.kind, f.id, { name }) : this.api.createGroup(f.kind, { code, name });
    }
    this.write(call, f.id ? 'ledger.setup.groupSaved' : 'ledger.setup.groupCreated', () => this.form.set(null));
  }

  makeDefaultPartnerGroup(g: PartnerGroup): void {
    this.write(this.api.updatePartnerGroup(g.id, { isDefault: true }));
  }

  makeDefaultGroup(kind: GroupKind, g: PostingGroup): void {
    this.write(this.api.updateGroup(kind, g.id, { isDefault: true }));
  }

  async removePartnerGroup(g: PartnerGroup): Promise<void> {
    if (!(await this.askDelete(g.code))) return;
    this.write(this.api.deletePartnerGroup(g.id), 'ledger.setup.groupDeleted');
  }

  async removeGroup(kind: GroupKind, g: PostingGroup): Promise<void> {
    if (!(await this.askDelete(g.code))) return;
    this.write(this.api.deleteGroup(kind, g.id), 'ledger.setup.groupDeleted');
  }

  private askDelete(code: string): Promise<boolean> {
    return this.confirm.ask({
      title: this.i18n.t('ledger.setup.confirmDelete', { code }),
      message: this.i18n.t('ledger.setup.confirmDeleteText'),
      confirmLabel: this.i18n.t('ledger.delete'),
      danger: true,
    });
  }

  // History
  async repost(): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.setup.repostTitle'),
      message: this.i18n.t('ledger.setup.repostText', { date: shortDate(this.setup()?.startDate) }),
      confirmLabel: this.i18n.t('ledger.setup.repost'),
    });
    if (!ok) return;
    this.busy.set(true);
    this.repostResult.set(null);
    this.api.repost().subscribe({
      next: r => {
        this.busy.set(false);
        this.repostResult.set({ posted: r?.posted ?? 0, skipped: r?.skipped ?? 0, errors: r?.errors ?? [] });
      },
      error: e => this.fail(e),
    });
  }

  rate(r: number | null | undefined): string {
    const n = Number(r) || 0;
    return `${n.toLocaleString('fr-MA', { maximumFractionDigits: 2 })} %`;
  }

  source(s: string | null | undefined): string { return sourceLabel(this.i18n, s); }

  /** Every write answers with the whole setup; a DELETE that answers nothing reloads it. */
  private write(call: Observable<PostingSetup | null>, doneKey = 'ledger.setup.saved', after?: () => void): void {
    this.busy.set(true);
    call.subscribe({
      next: s => {
        this.busy.set(false);
        after?.();
        this.toast.show(this.i18n.t(doneKey), { type: 'success' });
        if (s) this.apply(s);
        else this.api.postingSetup().subscribe({ next: x => this.apply(x), error: e => this.fail(e) });
      },
      error: e => this.fail(e),
    });
  }

  private apply(s: PostingSetup): void {
    this.setup.set(s);
    this.startDate.set(s?.startDate ?? '');
    this.store.replace(s);
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  sectionOptions = computed<SegOption[]>(() => this.sections.map(x => ({ value: x.key, label: this.i18n.t(x.label) })));

  pickSection(value: string): void {
    const hit = this.sections.find(x => x.key === value);
    if (hit) this.section.set(hit.key);
  }

  /** The tab may have just been opened by the command: the setup gets a moment to arrive. */
  private async ready(): Promise<PostingSetup> {
    for (let waited = 0; (this.loading() || this.busy()) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const s = this.setup();
    if (!s) throw new VoiceError('nx.tgc.voice.setupUnavailable');
    return s;
  }
  private mayWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tgc.voice.readOnly');
  }
  /** A ledger account by its spoken code ("51 41" reads 5141) or name. */
  private account(spoken: unknown): LedgerAccount {
    const wanted = normalize(String(spoken));
    const code = wanted.replace(/\s/g, '');
    const list = this.accounts();
    const hit = list.find(a => a.code === code) ?? list.find(a => normalize(a.name) === wanted) ?? list.find(a => normalize(a.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** A group, bank account… by its spoken code or name. */
  private named<T>(list: T[], spoken: unknown, texts: (x: T) => (string | null | undefined)[]): T {
    const wanted = normalize(String(spoken));
    const of = (x: T) => texts(x).filter((t): t is string => !!t).map(t => normalize(t));
    const hit = list.find(x => of(x).includes(wanted)) ?? list.find(x => of(x).some(t => t.includes(wanted)));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private groupKind(kind: unknown): 'partner' | GroupKind {
    return kind === 'business-groups' || kind === 'product-groups' ? kind : 'partner';
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'ledgerClose.setup.section': key => this.pickSection(String(key)),
    'ledgerClose.setup.repost': async () => {
      await this.ready();
      if (!this.canClose()) throw new VoiceError('nx.tgc.voice.readOnly');
      await this.repost();
    },
    'ledgerClose.setup.bankMode': async mode => {
      await this.ready();
      this.mayWrite();
      this.section.set('bank');
      this.setBankMode(mode === 'ON_IMPORT' ? 'ON_IMPORT' : 'ON_VALIDATION');
    },
    /** "New customer group": the form opens; the code, the name and the account are typed. */
    'ledgerClose.setup.groupForm': async (kind, side) => {
      await this.ready();
      this.mayWrite();
      this.section.set('groups');
      const k = this.groupKind(kind);
      if (k === 'partner') this.openPartnerGroup(side === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER');
      else this.openGroup(k);
    },
    /** "Rename the customer group Export": the form opens on that group; the new name is typed. */
    'ledgerClose.setup.groupEdit': async (kind, side, group) => {
      await this.ready();
      this.mayWrite();
      this.section.set('groups');
      const k = this.groupKind(kind);
      if (k === 'partner') this.editPartnerGroup(this.named(this.partnerGroups(side === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER'), group, x => [x.code, x.name]));
      else this.editGroup(k, this.named(this.groups(k), group, x => [x.code, x.name]));
    },
    'ledgerClose.setup.cashAccount': async account => {
      await this.ready();
      this.mayWrite();
      this.section.set('bank');
      this.setCash(this.account(account).id);
    },
    'ledgerClose.setup.bankAccount': async (bank, account) => {
      const s = await this.ready();
      this.mayWrite();
      this.section.set('bank');
      const b = this.named(s.bankAccounts ?? [], bank, x => [x.bankAccountName]);
      const a = this.account(account);
      if (a.id !== b.accountId) this.setBank(b.bankAccountId, a.id);
    },
    'ledgerClose.setup.partnerGroupAccount': async (side, group, account) => {
      await this.ready();
      this.mayWrite();
      this.section.set('groups');
      const g = this.named(this.partnerGroups(side === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER'), group, x => [x.code, x.name]);
      this.setPartnerGroupAccount(g, this.account(account).id);
    },
    'ledgerClose.setup.groupDefault': async (kind, side, group) => {
      await this.ready();
      this.mayWrite();
      this.section.set('groups');
      const k = this.groupKind(kind);
      if (k === 'partner') {
        const g = this.named(this.partnerGroups(side === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER'), group, x => [x.code, x.name]);
        if (!g.isDefault) this.makeDefaultPartnerGroup(g);
      } else {
        const g = this.named(this.groups(k), group, x => [x.code, x.name]);
        if (!g.isDefault) this.makeDefaultGroup(k, g);
      }
    },
    'ledgerClose.setup.groupDelete': async (kind, side, group) => {
      await this.ready();
      this.mayWrite();
      this.section.set('groups');
      const k = this.groupKind(kind);
      const g = k === 'partner'
        ? this.named(this.partnerGroups(side === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER'), group, x => [x.code, x.name])
        : this.named(this.groups(k), group, x => [x.code, x.name]);
      if (g.isDefault) throw new VoiceError('nx.tgc.voice.defaultGroup', { code: g.code });
      if (k === 'partner') await this.removePartnerGroup(g as PartnerGroup);
      else await this.removeGroup(k, g as PostingGroup);
    },
  }));
}
