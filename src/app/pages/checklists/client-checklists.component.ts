import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ChecklistApi, ChecklistStatus, ChecklistSummary } from '../../services/domains/checklist.service';
import { shortDate } from '../../shared/bank.util';
import { checklistProgress } from '../../portal/portal.util';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';

/** A client's document checklists, compact, on the client's page; links to the Checklists page. Logic carried over from bento-crm. */
@Component({
  selector: 'app-client-checklists',
  imports: [RouterLink, TranslatePipe, IconComponent],
  host: { class: 'block' },
  template: `
    <section class="card px-5 py-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-3">
          <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="checklist" [size]="18" /></span>
          <h2 class="card-title truncate">{{ 'checklists.title' | translate }}</h2>
        </div>
        <a class="btn btn-white btn-sm flex-none" routerLink="/checklists" [queryParams]="{ partnerId: partnerId() }">{{ 'checklists.seeAll' | translate }}</a>
      </div>
      @if (failed()) {
        <p class="mt-3 flex items-center gap-2 text-[13px] text-danger" role="alert"><app-icon name="error" [size]="18" /> {{ 'checklists.loadFailed' | translate }}</p>
      }
      <div class="mt-2 grid gap-0.5">
        @for (c of lists(); track c.id) {
          <a class="-mx-2 flex min-w-0 items-center gap-3 rounded-[14px] px-3 py-2 hover:bg-white" routerLink="/checklists" [queryParams]="{ partnerId: partnerId(), open: c.id }">
            <div class="min-w-0 flex-1">
              <div class="truncate text-[14px] font-medium">{{ c.title }}@if (c.period) { <span class="font-normal text-secondary"> · {{ c.period }}</span> }</div>
              <div class="num text-[12px] text-secondary">
                {{ 'checklists.acceptedOf' | translate: { done: c.accepted, total: c.items } }}
                @if (c.missing > 0) { · <span class="text-conf-mid">{{ 'checklists.missingN' | translate: { n: c.missing } }}</span> }
                @if (c.toCheck > 0) { · <span class="font-medium text-black">{{ 'checklists.toCheckN' | translate: { n: c.toCheck } }}</span> }
                @if (c.dueDate) { · <span [class.text-danger]="c.overdue">{{ date(c.dueDate) }}</span> }
              </div>
            </div>
            <div class="hidden w-20 flex-none min-[640px]:block">
              <div class="h-1.5 overflow-hidden rounded-full bg-tile">
                <span class="block h-full rounded-full" [class]="c.items > 0 && c.accepted === c.items ? 'bg-primary' : 'bg-black'" [style.width.%]="progress(c)"></span>
              </div>
            </div>
            <span class="chip flex-none" [class]="statusTone(c.status)">{{ ('checklists.status.' + c.status) | translate }}</span>
          </a>
        } @empty {
          @if (!failed()) { <p class="py-2 text-[13px] text-secondary">{{ 'checklists.noneForClient' | translate }}</p> }
        }
      </div>
    </section>
  `,
})
export class ClientChecklistsComponent {
  private api = inject(ChecklistApi);

  partnerId = input.required<string>();
  lists = signal<ChecklistSummary[]>([]);
  failed = signal(false);

  constructor() {
    effect(() => {
      const id = this.partnerId();
      untracked(() => {
        if (!id) return;
        this.api.list(id).subscribe({
          next: l => { this.lists.set(l ?? []); this.failed.set(false); },
          error: () => this.failed.set(true),
        });
      });
    });
  }

  progress(c: ChecklistSummary): number { return checklistProgress(c); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  statusTone(s: ChecklistStatus): string { return s === 'COMPLETE' ? 'chip-pos' : s === 'CANCELLED' ? 'chip-neutral' : 'chip-axis'; }

  // Voice commands (voice/commands/portal.commands.ts): the same link as "Open checklists".
  private router = inject(Router);
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'portal.client.checklists': () => { void this.router.navigate(['/checklists'], { queryParams: { partnerId: this.partnerId() } }); },
  }));
}
