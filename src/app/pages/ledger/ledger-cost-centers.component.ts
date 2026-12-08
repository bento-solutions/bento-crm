import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { CostCenter, LedgerApi } from '../../services/domains/ledger.service';
import { MissionApi, MissionSummary } from '../../services/domains/mission.service';
import { errorDetail } from './ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

interface CostCenterForm {
  id?: string;
  code: string;
  name: string;
  missionId: string | null;
}

/**
 * General Ledger → Cost centers: analytic codes put on entry lines, by function or person (a legacy mission link is kept as data).
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-cost-centers',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, ToggleComponent],
  template: `
    <section class="card px-3 pb-4 pt-4">
      <p class="flex items-start gap-2 px-2 pb-3 text-[13px] text-secondary">
        <app-icon name="info" [size]="18" class="flex-none" />{{ 'ledger.cc.help' | translate }}
      </p>
      <div class="flex flex-wrap items-center gap-3 px-2 pb-3">
        <div class="flex items-center gap-2 text-[13px]">
          <app-toggle [checked]="showInactive()" (checkedChange)="showInactive.set($event)" [label]="'ledger.showInactive' | translate" />
          <span aria-hidden="true">{{ 'ledger.showInactive' | translate }}</span>
        </div>
        @if (canWrite()) {
          <button type="button" class="btn btn-black ms-auto" (click)="openForm()"><app-icon name="add" [size]="18" />{{ 'ledger.cc.add' | translate }}</button>
        }
      </div>

      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'ledger.code' | translate }}</th>
            <th>{{ 'ledger.cc.name' | translate }}</th>
            <th>{{ 'ledger.cc.mission' | translate }}</th>
            <th>{{ 'ledger.status' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (c of shown(); track c.id) {
              <tr>
                <td class="num whitespace-nowrap font-medium">{{ c.code }}</td>
                <td class="min-w-40">{{ c.name }}</td>
                <td class="t-muted">{{ c.missionName || '—' }}</td>
                <td>
                  @if (c.active) { <span class="chip chip-pos">{{ 'ledger.active' | translate }}</span> }
                  @else { <span class="chip chip-neutral">{{ 'ledger.inactive' | translate }}</span> }
                </td>
                <td class="whitespace-nowrap text-end">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="openForm(c)">{{ 'ledger.edit' | translate }}</button>
                    <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="toggleActive(c)">{{ (c.active ? 'ledger.deactivate' : 'ledger.reactivate') | translate }}</button>
                    <button type="button" class="btn btn-ghost btn-sm text-danger" [disabled]="busy()" (click)="remove(c)">{{ 'ledger.delete' | translate }}</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5">
                <app-empty-state icon="hub" [title]="(loading() ? 'ledger.loading' : 'ledger.cc.emptyTitle') | translate"
                                 [text]="loading() ? '' : ('ledger.cc.emptyText' | translate)" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'ledger.cc.editTitle' : 'ledger.cc.add') | translate"
        [closeLabel]="'ledger.cancel' | translate" (closed)="form.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'ledger.code' | translate }}</span>
            <input class="field" name="ledger-cc-code" maxlength="20" [disabled]="!!f.id" [(ngModel)]="f.code" /></label>
          <label class="block"><span class="field-label">{{ 'ledger.cc.name' | translate }}</span>
            <input class="field" name="ledger-cc-name" maxlength="200" [(ngModel)]="f.name" /></label>
          <label class="block"><span class="field-label">{{ 'ledger.cc.mission' | translate }}</span>
            <select class="field" name="ledger-cc-mission" [(ngModel)]="f.missionId">
              <option [ngValue]="null">{{ 'ledger.cc.noMission' | translate }}</option>
              @for (m of missions(); track m.id) { <option [ngValue]="m.id">{{ m.name }}@if (m.partnerName) { · {{ m.partnerName }} }</option> }
            </select>
            <span class="mt-1.5 block text-[12px] text-secondary">{{ 'ledger.cc.missionHint' | translate }}</span></label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'ledger.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.name.trim() || !f.code.trim()" (click)="save(f)">{{ 'ledger.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class LedgerCostCentersComponent implements OnInit {
  private api = inject(LedgerApi);
  private missionApi = inject(MissionApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  centers = signal<CostCenter[]>([]);
  missions = signal<MissionSummary[]>([]);
  loading = signal(true);
  busy = signal(false);
  showInactive = signal(false);
  form = signal<CostCenterForm | null>(null);

  shown = computed(() => this.centers()
    .filter(c => this.showInactive() || c.active)
    .sort((a, b) => a.code.localeCompare(b.code)));

  canWrite(): boolean { return this.state.hasAuthority('LEDGER_WRITE'); }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.costCenters(true).subscribe({
      next: c => { this.centers.set(c ?? []); this.loading.set(false); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  openForm(c?: CostCenter): void {
    if (!this.missions().length) {
      this.missionApi.list().subscribe({ next: m => this.missions.set(m ?? []), error: () => { /* no mission to pick */ } });
    }
    this.form.set(c ? { id: c.id, code: c.code, name: c.name, missionId: c.missionId ?? null } : { code: '', name: '', missionId: null });
  }

  save(f: CostCenterForm): void {
    this.busy.set(true);
    const call = f.id
      ? this.api.updateCostCenter(f.id, { name: f.name.trim(), missionId: f.missionId })
      : this.api.createCostCenter({ code: f.code.trim(), name: f.name.trim(), missionId: f.missionId });
    call.subscribe({
      next: saved => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t(f.id ? 'ledger.cc.saved' : 'ledger.cc.created'), { type: 'success' });
        this.upsert(saved);
      },
      error: e => this.fail(e),
    });
  }

  toggleActive(c: CostCenter): void {
    this.busy.set(true);
    this.api.updateCostCenter(c.id, { active: !c.active }).subscribe({
      next: saved => {
        this.busy.set(false);
        this.toast.show(this.i18n.t(saved.active ? 'ledger.cc.reactivated' : 'ledger.cc.deactivated'), { type: 'success' });
        this.upsert(saved);
      },
      error: e => this.fail(e),
    });
  }

  async remove(c: CostCenter): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.cc.confirmDelete', { code: c.code }),
      confirmLabel: this.i18n.t('ledger.delete'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.deleteCostCenter(c.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('ledger.cc.deleted'), { type: 'success' });
        this.centers.update(list => list.filter(x => x.id !== c.id));
      },
      error: e => this.fail(e),
    });
  }

  private upsert(saved: CostCenter): void {
    this.centers.update(list => (list.some(x => x.id === saved.id) ? list.map(x => (x.id === saved.id ? saved : x)) : [...list, saved]));
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  // Voice commands of this tab (voice/commands/ledger.commands.ts) act through these.
  private async find(spoken: unknown): Promise<CostCenter> {
    for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const wanted = normalize(String(spoken));
    const list = this.centers();
    const hit = list.find(c => normalize(c.code) === wanted) ?? list.find(c => normalize(c.name) === wanted) ?? list.find(c => normalize(c.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private mayWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tgl.voice.readOnly');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'ledger.cc.inactive': on => this.showInactive.set(on !== false),
    'ledger.cc.form': () => { this.mayWrite(); this.openForm(); },
    /** "Create cost center ADM called Administration": saved as the form's own button would. */
    'ledger.cc.create': (code, name) => {
      this.mayWrite();
      this.openForm();
      const f: CostCenterForm = { code: String(code ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 20), name: String(name ?? '').trim().slice(0, 200), missionId: null };
      this.form.set(f);
      if (f.code && f.name) this.save(f);
    },
    'ledger.cc.edit': async center => { this.mayWrite(); this.openForm(await this.find(center)); },
    'ledger.cc.rename': async (center, name) => {
      this.mayWrite();
      const c = await this.find(center);
      this.save({ id: c.id, code: c.code, name: String(name).trim().slice(0, 200), missionId: c.missionId ?? null });
    },
    'ledger.cc.active': async (center, active) => {
      this.mayWrite();
      this.showInactive.set(true);
      const c = await this.find(center);
      if (c.active !== (active !== false)) this.toggleActive(c);
    },
    'ledger.cc.delete': async center => { this.mayWrite(); await this.remove(await this.find(center)); },
  }));
}
