import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { Family } from '../../services/domains/employee-record.service';
import { familyTree, lastMarriage } from './family-core';

/** The employee, their spouse(s) and the children under their other parent. Mirrors by itself in Arabic. */
@Component({
  selector: 'app-family-tree',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [NgTemplateOutlet, TranslatePipe],
  styles: [`
    /* A wide family scrolls inside; it never widens the dialog on a phone. */
    :host { contain: inline-size; }
    .ft, .ft ul { display: flex; justify-content: center; margin: 0; padding: 0; list-style: none; position: relative; }
    .ft { width: max-content; min-width: 100%; }
    .ft ul { padding-top: 16px; }
    .ft ul::before { content: ''; position: absolute; top: 0; inset-inline-start: 50%; height: 16px; border-inline-start: 1px solid var(--color-faint); }
    .ft li { position: relative; padding: 16px 5px 0; display: flex; flex-direction: column; align-items: center; }
    .ft li::before, .ft li::after { content: ''; position: absolute; top: 0; inset-inline-end: 50%; width: 50%; height: 16px; border-top: 1px solid var(--color-faint); }
    .ft li::after { inset-inline-end: auto; inset-inline-start: 50%; border-inline-start: 1px solid var(--color-faint); }
    .ft li:only-child::before { display: none; }
    .ft li:only-child::after, .ft li:last-child::after { border-top: 0; }
    .ft li:first-child::before { border: 0; }
    .ft > li { padding-top: 0; }
    .ft > li::before, .ft > li::after { display: none; }
    .node { background: var(--color-white); border-radius: 12px; padding: 7px 12px; text-align: center; max-width: 160px; }
    .node.is-root { background: var(--color-black); color: var(--color-white); }
    .node.is-past { background: transparent; box-shadow: inset 0 0 0 1px var(--color-faint); }
  `],
  template: `
    <div class="hscroll" role="group" [attr.aria-label]="'nx.fm.tree' | translate">
      <ul class="ft">
        <li>
          <div class="node is-root text-[13px] font-semibold">{{ name() }}</div>
          @if (tree().branches.length || tree().children.length) {
            <ul>
              @for (b of tree().branches; track b.spouse.id) {
                <li>
                  <div class="node" [class.is-past]="!b.spouse.currentSpouse">
                    <div class="truncate text-[13px] font-medium">{{ b.spouse.name }}</div>
                    <div class="text-[11px] text-secondary">{{ ('nx.fm.tree.' + (b.spouse.currentSpouse ? 'spouse' : last(b.spouse)?.endReason ?? 'spouse')) | translate }}</div>
                  </div>
                  @if (b.children.length) {
                    <ul>@for (c of b.children; track c.id) { <ng-container [ngTemplateOutlet]="child" [ngTemplateOutletContext]="{ $implicit: c }" /> }</ul>
                  }
                </li>
              }
              @for (c of tree().children; track c.id) { <ng-container [ngTemplateOutlet]="child" [ngTemplateOutletContext]="{ $implicit: c }" /> }
            </ul>
          }
        </li>
      </ul>
    </div>
    <ng-template #child let-c>
      <li>
        <div class="node">
          <div class="truncate text-[13px] font-medium">{{ c.name }}</div>
          <div class="text-[11px] text-secondary">{{ 'nx.fm.age' | translate: { n: c.age ?? 0 } }}@if (c.relationship === 'ADOPTED_CHILD') { · {{ 'nx.fm.tree.adopted' | translate }} }</div>
        </div>
      </li>
    </ng-template>
  `,
})
export class FamilyTreeComponent {
  family = input.required<Family>();
  name = input.required<string>();
  protected tree = computed(() => familyTree(this.family()));
  protected last = lastMarriage;
}
