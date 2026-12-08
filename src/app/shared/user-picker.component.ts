import { Component, ElementRef, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CrmStateService, CrmUser } from '../services/crm-state.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { AvatarComponent } from '../kit/avatar.component';
import { IconComponent } from '../kit/icon.component';

/**
 * Assignee picker showing each user's avatar next to their full name: a native select cannot render
 * an avatar inside an option, so this renders its own dropdown panel. Two-way bound via `value`
 * (a user id, or '' for unassigned). Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-user-picker',
  imports: [FormsModule, TranslatePipe, AvatarComponent, IconComponent],
  host: { class: 'block', '(document:click)': 'onDocumentClick($event)' },
  template: `
    <div class="relative">
      <button type="button" (click)="toggle()" class="field flex items-center gap-2 text-start" aria-haspopup="listbox" [attr.aria-expanded]="open()">
        @if (selectedUser(); as user) {
          <app-avatar [name]="user.displayName" [size]="24" />
          <span class="min-w-0 flex-1 truncate font-medium">{{ user.displayName }}</span>
        } @else {
          <span class="size-6 shrink-0 rounded-full border border-dashed border-faint"></span>
          <span class="min-w-0 flex-1 truncate text-secondary">{{ placeholder() || ('nx.sh.userPicker.unassigned' | translate) }}</span>
        }
        <app-icon name="expand_more" [size]="18" class="shrink-0 text-faint" />
      </button>

      @if (open()) {
        <div class="popover absolute z-20 mt-1 w-full overflow-hidden">
          <div class="border-b border-line p-2">
            <input type="text" class="field h-9 bg-surface" [ngModel]="query()" (ngModelChange)="query.set($event)"
              [placeholder]="'nx.sh.userPicker.search' | translate" [attr.aria-label]="'nx.sh.userPicker.search' | translate" />
          </div>
          <div class="max-h-64 overflow-y-auto p-1" role="listbox">
            @if (allowUnassigned()) {
              <button type="button" role="option" [attr.aria-selected]="!value()" (click)="select('')" class="flex w-full items-center gap-2 rounded-[8px] border-0 bg-transparent px-2.5 py-2 text-start text-[13px] hover:bg-surface">
                <span class="size-6 shrink-0 rounded-full border border-dashed border-faint"></span>
                <span class="italic text-secondary">{{ placeholder() || ('nx.sh.userPicker.unassigned' | translate) }}</span>
              </button>
            }
            @for (user of filteredUsers(); track user.id) {
              <button type="button" role="option" [attr.aria-selected]="user.id === value()" (click)="select(user.id)"
                class="flex w-full items-center gap-2 rounded-[8px] border-0 px-2.5 py-2 text-start text-[13px] hover:bg-surface" [class]="user.id === value() ? 'bg-surface' : 'bg-transparent'">
                <app-avatar [name]="user.displayName" [size]="28" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-medium">{{ user.displayName }}</span>
                  @if (user.jobTitle || user.role) {
                    <span class="block truncate text-[12px] text-secondary">{{ user.jobTitle || user.role }}</span>
                  }
                </span>
              </button>
            }
            @if (filteredUsers().length === 0) {
              <p class="px-3 py-2 text-[12px] italic text-secondary">{{ 'nx.sh.userPicker.none' | translate }}</p>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class UserPickerComponent {
  private state = inject(CrmStateService);
  private elementRef = inject(ElementRef);

  /** Selected user id, or '' for unassigned. */
  value = model<string>('');

  /** The text of the empty choice, already translated; "Unassigned" in the user's language when left empty. */
  placeholder = input('');
  allowUnassigned = input(true);

  /** Restricts the offered people; defaults to everyone in the org. */
  users = input<CrmUser[] | undefined>(undefined);

  open = signal(false);
  query = signal('');

  private sourceUsers = computed(() => this.users() ?? this.state.users());

  selectedUser = computed(() => this.sourceUsers().find(u => u.id === this.value()));

  filteredUsers = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.sourceUsers();
    if (!q) return list;
    return list.filter(u =>
      u.displayName.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.jobTitle?.toLowerCase().includes(q)
    );
  });

  toggle(): void {
    this.open.update(v => !v);
    if (!this.open()) this.query.set('');
  }

  select(userId: string): void {
    this.value.set(userId);
    this.open.set(false);
    this.query.set('');
  }

  onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.elementRef.nativeElement.contains(event.target)) {
      this.open.set(false);
      this.query.set('');
    }
  }
}
