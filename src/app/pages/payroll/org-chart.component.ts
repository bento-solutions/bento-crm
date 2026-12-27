import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { OrgUnit } from '../../services/domains/hr.service';
import { TreeUnit, chartLayout } from './hr-core';

/**
 * The org chart, always whole inside the width it is given: levels side by side while the units stay readable, then the
 * lowest levels as columns, and one indented list on a phone (chartLayout). It never scrolls sideways; Arabic mirrors.
 */
@Component({
  selector: 'app-org-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  imports: [NgTemplateOutlet, TranslatePipe],
  styles: [`
    /* The chart follows the width of the card and never sets it, even for the moment between a resize and the new layout. */
    :host { contain: inline-size; overflow: clip; overflow-clip-margin: 4px; }
    ul { margin: 0; padding: 0; list-style: none; position: relative; }
    li { position: relative; }
    .row { display: flex; justify-content: center; }
    .row > li { display: flex; flex-direction: column; align-items: center; padding-top: 18px; }
    /* The gap sits on the unit, not on its branch: it would add up at every level. */
    .row > li > div { margin-inline: 6px; }
    .row > li::before, .row > li::after { content: ''; position: absolute; top: 0; inset-inline-end: 50%; width: 50%; height: 18px; border-top: 1px solid var(--color-line); }
    .row > li::after { inset-inline-end: auto; inset-inline-start: 50%; border-inline-start: 1px solid var(--color-line); }
    .row > li:only-child::before, .row > li:only-child::after { display: none; }
    .row > li:only-child { padding-top: 0; }
    .row > li:first-child::before, .row > li:last-child::after { border: 0 none; }
    .row > li:last-child::before { border-inline-end: 1px solid var(--color-line); border-start-end-radius: 6px; }
    .row > li:first-child::after { border-start-start-radius: 6px; }
    .row .row { padding-top: 18px; }
    .row .row::before { content: ''; position: absolute; top: 0; inset-inline-start: 50%; height: 18px; border-inline-start: 1px solid var(--color-line); }
    .row.top > li { padding-top: 0; }
    .row.top > li::before, .row.top > li::after { display: none; }
    .stack { padding-inline-start: 16px; }
    .stack > li { padding-top: 6px; }
    .stack > li::before { content: ''; position: absolute; top: 0; bottom: 0; inset-inline-start: -8px; border-inline-start: 1px solid var(--color-line); }
    .stack > li:last-child::before { bottom: auto; height: 28px; }
    .stack > li::after { content: ''; position: absolute; top: 28px; inset-inline-start: -8px; width: 8px; border-top: 1px solid var(--color-line); }
    .all { margin-inline: auto; }
    .all > li + li { margin-top: 6px; }
    .name { overflow-wrap: anywhere; }
  `],
  template: `
    @if (width()) {
      @let l = layout();
      <ul [class]="l.list ? 'all' : 'row top'" [style.max-width.px]="l.list ? l.width : null">
        @for (u of roots(); track u.id) { <ng-container [ngTemplateOutlet]="node" [ngTemplateOutletContext]="{ $implicit: u }" /> }
      </ul>
    }

    <ng-template #node let-u>
      @let l = layout();
      @let stacked = u.depth >= l.stackFrom;
      <li>
        <!-- A unit listed under another takes the width that is left; the others share one width. -->
        <div [style.width.px]="!l.list && u.depth <= l.stackFrom ? l.width : null">
          <button type="button" class="card w-full border border-line text-start shadow-none"
            [class]="l.list ? 'flex items-center gap-3 px-3 py-1.5' : 'block px-3 py-2'" [class.cursor-default]="!editable()" (click)="editable() && pick.emit(u)">
            @if (l.list) {
              <span class="min-w-0 flex-1">
                <span class="name block text-[13px] font-semibold leading-tight">{{ u.name }}</span>
                <span class="name block text-[12px] text-secondary">{{ ('nx.hr.level.' + u.level) | translate }} · {{ u.managerName || ('nx.hr.unit.noManager' | translate) }}</span>
              </span>
              <span class="flex flex-none flex-col items-end gap-0.5 text-[11px] min-[640px]:flex-row min-[640px]:items-center min-[640px]:gap-3">
                <span class="chip chip-neutral num">{{ u.costCenterCode || u.postsToCode || '—' }}</span>
                <span class="text-secondary">{{ 'nx.hr.unit.people' | translate: { n: u.headcount } }}</span>
              </span>
            } @else {
              <span class="name block text-[11px] uppercase tracking-wide text-faint">{{ ('nx.hr.level.' + u.level) | translate }}</span>
              <span class="name block text-[13px] font-semibold leading-tight">{{ u.name }}</span>
              <span class="block truncate text-[12px] text-secondary">{{ u.managerName || ('nx.hr.unit.noManager' | translate) }}</span>
              <span class="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                <span class="chip chip-neutral num">{{ u.costCenterCode || u.postsToCode || '—' }}</span>
                <span class="ms-auto text-secondary">{{ 'nx.hr.unit.people' | translate: { n: u.headcount } }}</span>
              </span>
            }
          </button>
          @if (stacked && u.children.length) { <ng-container [ngTemplateOutlet]="kids" [ngTemplateOutletContext]="{ $implicit: u, look: 'stack' }" /> }
        </div>
        @if (!stacked && u.children.length) { <ng-container [ngTemplateOutlet]="kids" [ngTemplateOutletContext]="{ $implicit: u, look: 'row' }" /> }
      </li>
    </ng-template>

    <ng-template #kids let-u let-look="look">
      <ul [class]="look">@for (c of u.children; track c.id) { <ng-container [ngTemplateOutlet]="node" [ngTemplateOutletContext]="{ $implicit: c }" /> }</ul>
    </ng-template>
  `,
})
export class OrgChartComponent {
  roots = input.required<TreeUnit[]>();
  editable = input(false);
  pick = output<OrgUnit>();
  protected width = signal(0);
  protected layout = computed(() => chartLayout(this.roots(), this.width()));

  constructor() {
    const resize = new ResizeObserver(([e]) => this.width.set(Math.floor(e.contentRect.width)));
    resize.observe(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => resize.disconnect());
  }
}
