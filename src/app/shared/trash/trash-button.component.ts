import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { DrawerComponent } from '../../kit/drawer.component';
import { IconComponent } from '../../kit/icon.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { formatCurrency, formatDate } from '../format';
import { errorMessage } from '../error-message.util';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';
import { TRASH_TYPES, TrashApi, TrashRecord, TrashType, trashAmount, trashDetail, trashTitle, trashWhen } from './trash';

/**
 * "Deleted" button for a list's filter row (PLAN.md row X-01). It shows only to users holding the
 * type's delete authority, and opens a side panel with the records still in the trash, each with
 * a Restore action. `restored` tells the host list to reload.
 */
@Component({
  selector: 'app-trash-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, DrawerComponent, IconComponent, PaginatorComponent, EmptyStateComponent],
  host: { class: 'contents' },
  template: `
    @if (allowed()) {
      <button type="button" class="btn btn-white btn-sm shrink-0 gap-1.5" (click)="show()" [attr.aria-label]="def().label | translate">
        <app-icon name="delete" [size]="16" /><span>{{ (named() ? def().label : 'nx.trash.button') | translate }}</span>
      </button>
      <app-drawer [open]="open()" [title]="def().label | translate" [closeLabel]="'nx.common.close' | translate" (closed)="open.set(false)">
        <div head>
          <h2 class="text-[18px] font-medium">{{ def().label | translate }}</h2>
          <p class="mt-1 text-[12px] text-secondary">{{ 'nx.trash.help' | translate }}</p>
        </div>
        @if (loading() && !rows().length) {
          <div class="grid gap-2">@for (i of [1, 2, 3, 4]; track i) { <div class="skeleton h-14 rounded-[14px]"></div> }</div>
        } @else if (error()) {
          <div class="card px-4 py-3 text-[13px] text-danger" role="alert">{{ error() }}
            <button type="button" class="btn btn-white btn-sm ms-2" (click)="load()">{{ 'nx.common.retry' | translate }}</button>
          </div>
        } @else if (!rows().length) {
          <app-empty-state icon="delete" [title]="'nx.trash.empty' | translate" [text]="'nx.trash.emptyText' | translate" [compact]="true" />
        } @else {
          <ul class="grid gap-1.5">
            @for (r of rows(); track r.id) {
              <li class="arow">
                <span class="arow-icon bg-white"><app-icon name="delete" [size]="18" /></span>
                <span class="min-w-0 flex-1">
                  <span class="arow-title block truncate">{{ title(r) || ('nx.trash.untitled' | translate) }}</span>
                  <span class="arow-sub block truncate">
                    @if (detail(r)) { {{ detail(r) }} · }
                    @if (amount(r) !== null) { <span class="num">{{ money(amount(r)) }}</span> · }
                    {{ (when(r).deleted ? 'nx.trash.deletedOn' : 'nx.trash.changedOn') | translate: { date: date(when(r).at) } }}
                  </span>
                </span>
                <button type="button" class="btn btn-black btn-sm shrink-0" [disabled]="busy() === r.id" (click)="restore(r)">
                  {{ (busy() === r.id ? 'nx.trash.restoring' : 'nx.trash.restore') | translate }}
                </button>
              </li>
            }
          </ul>
          @if (total() > size()) {
            <app-paginator class="mt-3 block" [total]="total()" [(page)]="page" [(size)]="size" (pageChange)="load()" (sizeChange)="page.set(0); load()" />
          }
        }
      </app-drawer>
    }
  `,
})
export class TrashButtonComponent implements OnInit {
  private api = inject(TrashApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  type = input.required<TrashType>();
  /** Shows the full name ("Deleted business types") on the button, for a page whose list is of another kind. */
  named = input(false);
  restored = output<TrashRecord>();

  protected def = computed(() => TRASH_TYPES[this.type()]);
  protected allowed = computed(() => this.def().authorities.some(a => this.state.hasAuthority(a)));
  protected open = signal(false);
  protected rows = signal<TrashRecord[]>([]);
  protected total = signal(0);
  protected page = signal(0);
  protected size = signal(20);
  protected loading = signal(false);
  protected error = signal<string | null>(null);
  protected busy = signal<string | null>(null);

  show(): void {
    this.open.set(true);
    this.page.set(0);
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const p = await firstValueFrom(this.api.list(this.type(), this.page(), this.size()));
      this.rows.set(p.content);
      this.total.set(p.totalElements);
    } catch (e) {
      this.error.set(errorMessage(e, this.i18n.t('nx.trash.loadFailed')));
    } finally {
      this.loading.set(false);
    }
  }

  async restore(r: TrashRecord): Promise<void> {
    this.busy.set(r.id);
    try {
      await firstValueFrom(this.api.restore(this.type(), r.id));
      this.rows.update(list => list.filter(x => x.id !== r.id));
      this.total.update(n => Math.max(0, n - 1));
      this.toast.show(this.i18n.t('nx.trash.restored', { name: this.title(r) || this.i18n.t('nx.trash.untitled') }));
      this.restored.emit(r);
    } catch (e) {
      this.toast.show(errorMessage(e, this.i18n.t('nx.trash.restoreFailed')), { type: 'error' });
    } finally {
      this.busy.set(null);
    }
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected title = trashTitle;
  protected detail = trashDetail;
  protected amount = trashAmount;
  protected when = trashWhen;
  protected date = formatDate;
  protected money = (v: number | null): string => formatCurrency(v);

  /** Finds a record in the trash by the words spoken: the whole name, or a name inside the words. */
  private async byName(said: string): Promise<TrashRecord> {
    const p = await firstValueFrom(this.api.list(this.type(), 0, 200));
    const words = normalize(said);
    const named = p.content.map(r => ({ r, n: normalize(trashTitle(r)) })).filter(x => x.n);
    const hit = named.find(x => x.n === words) ?? named.find(x => words.includes(x.n)) ?? named.find(x => x.n.includes(words));
    if (!hit) throw new VoiceError('nx.trash.voice.notFound', { name: said });
    return hit.r;
  }

  private registry = inject(VoiceRegistry);
  private destroyRef = inject(DestroyRef);

  /** Handler ids carry the type (trash.deals.open), so two trash buttons on one page never replace each other. */
  ngOnInit(): void {
    const t = this.type();
    this.destroyRef.onDestroy(this.registry.provide({
      [`trash.${t}.open`]: () => {
        if (!this.allowed()) throw new VoiceError('nx.trash.voice.notAllowed');
        this.show();
      },
      [`trash.${t}.restore`]: async (name: unknown) => {
        if (!this.allowed()) throw new VoiceError('nx.trash.voice.notAllowed');
        await this.restore(await this.byName(String(name ?? '')));
      },
    }));
  }
}
