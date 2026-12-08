import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiClientError } from '../core/services/base-api.service';
import { CATEGORY_COLORS, CategoriesService, Category, CategoryColor } from '../services/domains/categories.service';
import { CrmStateService } from '../services/crm-state.service';
import { ToastService } from '../services/toast.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { CategoryPillComponent, categoryTone } from '../shared/ui/category-pill.component';
import { ConfirmService } from '../shared/ui/confirm.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/**
 * Settings → Categories: the single-word coloured labels that say which product or project a
 * ticket or task belongs to (CRMbento, Orthoflow…). Create, rename, recolour and delete; the
 * list shows how many tickets and tasks use each one. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-categories',
  imports: [TrashButtonComponent, FormsModule, TranslatePipe, PageComponent, IconComponent, CategoryPillComponent],
  template: `
    <app-page [label]="'nx.stb.cat.title' | translate" [figure]="'' + categories.categories().length" [loading]="!categories.isLoaded()"
      [action]="editing() === null && canWrite() ? ('nx.stb.cat.new' | translate) : ''" (act)="startCreate()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.stb.cat.subtitle' | translate }}</p>

      <div class="grid max-w-[860px] gap-2">
        @if (editing() !== null) {
          <section class="card grid gap-4 px-5 py-4">
            <h2 class="card-title">{{ (editing() === 'new' ? 'nx.stb.cat.new' : 'nx.stb.cat.edit') | translate }}</h2>
            <div class="flex flex-wrap items-start gap-x-6 gap-y-4">
              <div class="grow basis-56">
                <label for="category_name" class="field-label">{{ 'nx.stb.cat.name' | translate }}</label>
                <input id="category_name" class="field" maxlength="24" [placeholder]="'nx.stb.cat.namePlaceholder' | translate" autocomplete="off"
                  [ngModel]="name()" (ngModelChange)="name.set($event)" (keydown.enter)="save()" />
                <p class="mt-1.5 text-[12px]" [class]="nameError() ? 'text-danger' : 'text-secondary'">
                  {{ nameError() || ('nx.stb.cat.nameHint' | translate) }}
                </p>
              </div>
              <div>
                <span class="field-label" id="category_colour">{{ 'nx.stb.cat.colour' | translate }}</span>
                <div class="flex h-[42px] items-center gap-2" role="radiogroup" aria-labelledby="category_colour">
                  @for (c of colors; track c) {
                    <!-- The swatch is the category's own colour (data), as its pill shows it everywhere. -->
                    <button type="button" role="radio" class="size-6 rounded-full border-2 border-surface p-0" [attr.aria-checked]="color() === c"
                      [class]="color() === c ? 'outline outline-2 outline-black' : ''" [style.background]="tone(c)"
                      [attr.aria-label]="('nx.stb.cat.color.' + c) | translate" [title]="('nx.stb.cat.color.' + c) | translate" (click)="color.set(c)"></button>
                  }
                </div>
              </div>
              <div>
                <span class="field-label">{{ 'nx.stb.cat.preview' | translate }}</span>
                <div class="flex h-[42px] items-center">
                  <span class="chip chip-white min-w-0 gap-1.5">
                    <span class="size-2 shrink-0 rounded-full bg-secondary" [style.background]="tone(color())" aria-hidden="true"></span>
                    <span class="truncate">{{ name().trim() || ('nx.stb.cat.previewName' | translate) }}</span>
                  </span>
                </div>
              </div>
            </div>

            @if (serverError()) {
              <p class="rounded-[14px] bg-neg-bg px-4 py-3 text-[13px] text-neg" role="alert">{{ serverError() }}</p>
            }

            <div class="flex gap-1">
              <button type="button" class="btn btn-black" [disabled]="busy() || !!nameError() || !name().trim()" (click)="save()">
                {{ (editing() === 'new' ? 'nx.stb.cat.create' : 'nx.stb.cat.saveChanges') | translate }}
              </button>
              <button type="button" class="btn btn-white" (click)="cancel()">{{ 'nx.common.cancel' | translate }}</button>
            </div>
          </section>
        }

        <section class="card px-5 py-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="card-title">{{ 'nx.stb.cat.all' | translate }}</h2>
            <!-- Business types have no list of their own yet (row X-06 adds it here); their trash sits beside the categories. -->
            <app-trash-button type="businessTypes" [named]="true" />
          </div>
          <div class="mt-2 divide-y divide-line">
            @for (c of categories.categories(); track c.id) {
              <div class="flex flex-wrap items-center justify-between gap-3 py-3">
                <div class="flex min-w-0 items-center gap-4">
                  <app-category-pill [category]="c" />
                  <span class="num text-[12px] text-secondary">{{ usage(c) }}</span>
                </div>
                @if (canWrite()) {
                  <div class="flex shrink-0 items-center gap-1">
                    <button type="button" class="btn btn-white btn-sm" (click)="startEdit(c)">
                      <app-icon name="edit" [size]="16" /> {{ 'nx.stb.cat.editBtn' | translate }}
                    </button>
                    <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="remove(c)">
                      <app-icon name="delete" [size]="16" /> {{ 'nx.common.delete' | translate }}
                    </button>
                  </div>
                }
              </div>
            } @empty {
              <p class="py-1 text-[12px] text-secondary">{{ 'nx.stb.cat.none' | translate }}</p>
            }
          </div>
        </section>
      </div>
    </app-page>
  `,
})
export class SettingsCategoriesComponent {
  protected categories = inject(CategoriesService);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmService);
  private i18n = inject(TranslationService);

  protected readonly colors = CATEGORY_COLORS;

  protected editing = signal<string | null>(null); // category id being edited, or 'new'
  protected name = signal('');
  protected color = signal<CategoryColor>('blue');
  protected busy = signal(false);
  protected serverError = signal('');

  protected canWrite = () => this.state.hasAuthority('TICKETS_WRITE') || this.state.hasAuthority('TASKS_WRITE');

  protected nameError = computed(() => {
    const n = this.name();
    if (/\s/.test(n.trim())) return this.i18n.t('nx.stb.cat.oneWord');
    return '';
  });

  constructor() {
    // Always re-read here: the usage counts shown next to each category change as tickets are edited.
    this.categories.load(true);
  }

  startCreate() {
    this.name.set('');
    this.color.set(this.nextColor());
    this.serverError.set('');
    this.editing.set('new');
  }

  startEdit(c: Category) {
    this.name.set(c.name);
    this.color.set(c.color);
    this.serverError.set('');
    this.editing.set(c.id);
  }

  cancel() {
    this.editing.set(null);
  }

  async save() {
    const id = this.editing();
    const name = this.name().trim();
    if (id === null || !name || this.nameError() || this.busy()) return;
    this.busy.set(true);
    this.serverError.set('');
    try {
      if (id === 'new') await firstValueFrom(this.categories.create(name, this.color()));
      else await firstValueFrom(this.categories.update(id, name, this.color()));
      this.editing.set(null);
      this.categories.load(true);
    } catch (e) {
      this.serverError.set((e as ApiClientError)?.detail || this.i18n.t('nx.stb.cat.saveFailed'));
    } finally {
      this.busy.set(false);
    }
  }

  async remove(c: Category) {
    const tickets = c.ticketCount ?? 0;
    const tasks = c.taskCount ?? 0;
    const used = tickets || tasks
      ? ' ' + this.i18n.t('nx.stb.cat.deleteUsed', { tickets: this.countLabel('ticket', tickets), tasks: this.countLabel('task', tasks) })
      : '';
    if (!(await this.confirmDialog.ask({ title: this.i18n.t('nx.stb.cat.deleteTitle', { name: c.name }), message: this.i18n.t('nx.stb.cat.deleteText') + used, confirmLabel: this.i18n.t('nx.stb.cat.deleteConfirm'), danger: true }))) return;
    try {
      await firstValueFrom(this.categories.remove(c));
    } catch (e) {
      this.toast.show((e as ApiClientError)?.detail || this.i18n.t('nx.stb.cat.deleteFailed'), { type: 'error' });
    }
  }

  /** A colour not yet taken, so new categories start out distinguishable. */
  private nextColor(): CategoryColor {
    const used = new Set(this.categories.categories().map(c => c.color));
    return CATEGORY_COLORS.find(c => !used.has(c)) ?? CATEGORY_COLORS[0];
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The data colour a category colour name is drawn with (the same one its pill uses). */
  protected tone(c: CategoryColor): string | null {
    return categoryTone(c);
  }
  /** "1 ticket", "3 tasks": singular and plural are separate sentences in every language. */
  private countLabel(what: 'ticket' | 'task', n: number): string {
    return this.i18n.t(`nx.stb.cat.${what}${n === 1 ? '1' : 'N'}`, { n });
  }
  protected usage(c: Category): string {
    return `${this.countLabel('ticket', c.ticketCount ?? 0)} · ${this.countLabel('task', c.taskCount ?? 0)}`;
  }

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  /** The page may have just been opened by the command: the list gets a moment to arrive. */
  private async categoryNamed(spoken: unknown): Promise<Category> {
    for (let waited = 0; !this.categories.categories().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const wanted = normalize(String(spoken)).replace(/ /g, '');
    const list = this.categories.categories();
    const hit = list.find(c => normalize(c.name).replace(/ /g, '') === wanted) ?? list.find(c => normalize(c.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** Saves through the form's own save; what the form would refuse is said in the voice bar. */
  private async saveByVoice(): Promise<void> {
    if (this.nameError()) throw new VoiceError('nx.stb.cat.oneWord');
    await this.save();
    if (this.serverError()) throw new VoiceError('nx.stb.cat.saveFailed');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.categories.form': () => this.startCreate(),
    'settings.categories.create': async name => { this.startCreate(); this.name.set(String(name).trim()); await this.saveByVoice(); },
    'settings.categories.edit': async name => this.startEdit(await this.categoryNamed(name)),
    'settings.categories.rename': async (name, to) => { this.startEdit(await this.categoryNamed(name)); this.name.set(String(to).trim()); await this.saveByVoice(); },
    'settings.categories.color': async (name, color) => { this.startEdit(await this.categoryNamed(name)); this.color.set(color as CategoryColor); await this.saveByVoice(); },
    'settings.categories.delete': async name => this.remove(await this.categoryNamed(name)),
  }));
}
