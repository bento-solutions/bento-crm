import { Component, OnInit, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { MissionApi, MissionSummary } from '../services/domains/mission.service';

/** The projects shared by every picker on the page, loaded once. */
let cache: Promise<MissionSummary[]> | null = null;

/**
 * Picks the project (mission) a task, ticket or invoice belongs to. Two-way bound via `value`: a project id,
 * or '' for none. Lists live projects, the client's first when `partnerId` is set.
 */
@Component({
  selector: 'app-project-picker',
  imports: [FormsModule, TranslatePipe],
  host: { class: 'block' },
  template: `
    <label class="block"><span class="field-label">{{ (label() || 'nx.prj.project') | translate }}
      @if (optional()) { <span class="font-normal text-faint">{{ 'nx.atk.optional' | translate }}</span> }</span>
      <select class="field" [ngModel]="value()" (ngModelChange)="value.set($event)" [disabled]="disabled()" data-testid="project-picker">
        <option value="">{{ 'nx.prj.none' | translate }}</option>
        @for (p of sorted(); track p.id) {
          <option [value]="p.id">{{ p.name }}@if (p.partnerName) { — {{ p.partnerName }} }</option>
        }
      </select>
    </label>
  `,
})
export class ProjectPickerComponent implements OnInit {
  private api = inject(MissionApi);

  value = model<string>('');
  label = input<string>('');
  optional = input(true);
  disabled = input(false);
  /** The client whose projects come first. */
  partnerId = input<string | null | undefined>(null);

  private projects = signal<MissionSummary[]>([]);

  ngOnInit(): void {
    cache ??= new Promise(resolve => this.api.list().subscribe({ next: l => resolve(l ?? []), error: () => { cache = null; resolve([]); } }));
    cache.then(l => this.projects.set(l));
  }

  sorted(): MissionSummary[] {
    const client = this.partnerId();
    const live = this.projects().filter(p => p.status !== 'CANCELLED' || p.id === this.value());
    return [...live].sort((a, b) => Number(b.partnerId === client) - Number(a.partnerId === client) || a.name.localeCompare(b.name));
  }

  /** Forgets the cached list (after a project is created or renamed). */
  static refresh(): void { cache = null; }
}
