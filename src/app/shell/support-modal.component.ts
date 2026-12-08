import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { SEARCH_ITEMS, SearchItem } from './search-items';

interface UploadedFile {
  name: string;
  size: number;
  type: string;
}

/**
 * Help & Support: pick the page that has a problem, describe it, and hand the message to the
 * user's own mail client or WhatsApp. Logic carried over from bento-crm (the page catalogue is
 * the shell's search catalogue, which replaced the modal's own older copy of it).
 */
@Component({
  selector: 'app-support-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent, SegmentedComponent],
  template: `
    <app-dialog [open]="open()" [width]="560" [title]="(submitted() ? 'nx.msc.support.thanks' : 'common.helpSupport') | translate" [closeLabel]="'support.close' | translate" (closed)="closeModal()">
      @if (!submitted()) {
        <div class="card grid gap-4 p-4">
          <!-- Feature / page selector (like the global search) -->
          <div class="feature-search-wrap">
            <label for="support-feature" class="field-label">{{ 'support.featureProblem' | translate }}</label>
            <div class="relative">
              <app-icon name="search" [size]="18" class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
              <input id="support-feature" class="field ps-10 pe-10" type="text" autocomplete="off" [ngModel]="featureSearch()" (ngModelChange)="onFeatureSearch($event)"
                (focus)="showFeatureDropdown.set(true)" [placeholder]="'support.searchMenus' | translate" />
              @if (selectedFeature()) {
                <button type="button" class="absolute end-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full border-0 bg-transparent text-secondary" (click)="clearFeature()" [attr.aria-label]="'support.clear' | translate">
                  <app-icon name="close" [size]="16" />
                </button>
              }
              @if (showFeatureDropdown() && featureSearch().length >= 1 && filteredFeatures().length > 0) {
                <div class="popover absolute inset-x-0 z-10 mt-1 max-h-56 overflow-y-auto p-1">
                  @for (item of filteredFeatures(); track $index) {
                    <button type="button" class="arow w-full items-start border-0 bg-transparent py-2 text-start" (click)="selectFeature(item)">
                      <app-icon [name]="item.subIcon || item.mainIcon" [size]="18" class="mt-0.5 flex-none text-secondary" />
                      <span class="min-w-0 flex-1">
                        <span class="flex items-baseline gap-2">
                          <span class="flex-none text-[11px] text-secondary">{{ item.mainMenu }}</span>
                          <span class="truncate text-[12px] font-semibold">{{ item.submenu || item.mainMenu }}</span>
                        </span>
                        <span class="mt-0.5 block text-[11px] leading-tight text-secondary">{{ item.action }}</span>
                      </span>
                    </button>
                  }
                </div>
              }
              @if (showFeatureDropdown() && featureSearch().length >= 1 && filteredFeatures().length === 0) {
                <div class="popover absolute inset-x-0 z-10 mt-1 p-3 text-center text-[13px] text-secondary">{{ 'nx.search.empty' | translate }}</div>
              }
            </div>
          </div>

          <!-- Contact method -->
          <div>
            <span class="field-label" id="support-contact">{{ 'support.contactVia' | translate }}</span>
            <app-segmented aria-labelledby="support-contact" [onWhite]="true" [options]="methods()" [value]="contactMethod()" (valueChange)="setMethod($event)" />
          </div>

          <!-- Description -->
          <label>
            <span class="field-label">{{ 'support.describeBug' | translate }}</span>
            <textarea class="field resize-none" rows="4" name="description" [ngModel]="description()" (ngModelChange)="description.set($event)" [placeholder]="'support.describeDetails' | translate"></textarea>
          </label>

          <!-- Drag and drop file upload -->
          <div>
            <span class="field-label">{{ 'nx.msc.support.attachments' | translate }} <span class="font-normal">{{ 'nx.msc.support.attachmentsHint' | translate }}</span></span>
            <button type="button" class="grid w-full place-items-center gap-0.5 rounded-[14px] border-2 border-dashed px-4 py-4 text-center"
              [class]="isDragging() ? 'border-black bg-primary-wash' : 'border-bar bg-white'"
              (dragover)="onDragOver($event)" (dragleave)="onDragLeave($event)" (drop)="onDrop($event)" (click)="fileInput.click()">
              <app-icon name="cloud_upload" [size]="24" class="text-secondary" />
              <span class="text-[13px] text-secondary"><span class="font-semibold text-black">{{ 'nx.msc.support.clickUpload' | translate }}</span> {{ 'nx.msc.support.orDrop' | translate }}</span>
              <span class="text-[12px] text-secondary">{{ 'nx.msc.support.fileTypes' | translate }}</span>
            </button>
            <input #fileInput type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx" (change)="onFileSelected($event)" class="hidden" [attr.aria-label]="'nx.msc.support.attachments' | translate" />

            @if (files().length > 0) {
              <ul class="m-0 mt-2 grid list-none gap-1 p-0">
                @for (file of files(); track file.name) {
                  <li class="tile-white flex items-center justify-between gap-2 px-3 py-1.5">
                    <span class="flex min-w-0 items-center gap-2">
                      <app-icon [name]="file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'videocam' : 'description'" [size]="16" class="flex-none text-secondary" />
                      <span class="truncate text-[13px]">{{ file.name }}</span>
                      <span class="num flex-none text-[12px] text-secondary">{{ formatSize(file.size) }}</span>
                    </span>
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-7 flex-none" (click)="removeFile(file.name)" [attr.aria-label]="'support.removeFile' | translate"><app-icon name="close" [size]="14" /></button>
                  </li>
                }
              </ul>
            }
          </div>

          <button type="button" class="btn btn-black h-11 w-full" (click)="submit()" [disabled]="!description().trim()">
            <app-icon name="send" [size]="18" />
            {{ 'nx.msc.support.sendVia' | translate: { channel: (contactMethod() === 'email' ? 'nx.e.channel.Email' : 'nx.e.channel.WhatsApp') | translate } }}
          </button>
        </div>
      } @else {
        <div class="card grid place-items-center gap-3 px-4 py-8 text-center">
          <span class="grid size-14 place-items-center rounded-full bg-primary"><app-icon name="check" [size]="28" /></span>
          <p class="max-w-sm text-[13px] text-secondary">{{ 'nx.msc.support.sent' | translate }}</p>
          <button type="button" class="btn btn-black mt-1" (click)="closeModal()">{{ 'nx.msc.support.done' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class SupportModalComponent {
  open = signal(false);
  featureSearch = signal('');
  showFeatureDropdown = signal(false);
  selectedFeature = signal<SearchItem | null>(null);
  contactMethod = signal<'email' | 'whatsapp'>('email');
  description = signal('');
  files = signal<UploadedFile[]>([]);
  submitted = signal(false);
  isDragging = signal(false);

  filteredFeatures = computed(() => {
    const q = this.featureSearch().toLowerCase().trim();
    if (!q) return SEARCH_ITEMS;
    return SEARCH_ITEMS.filter(item =>
      item.mainMenu.toLowerCase().includes(q) ||
      item.action.toLowerCase().includes(q) ||
      item.keywords.toLowerCase().includes(q) ||
      (item.submenu && item.submenu.toLowerCase().includes(q))
    ).slice(0, 12);
  });

  openModal() {
    this.open.set(true);
    this.submitted.set(false);
    this.selectedFeature.set(null);
    this.description.set('');
    this.files.set([]);
    this.featureSearch.set('');
    this.contactMethod.set('email');
    this.showFeatureDropdown.set(false);
  }

  closeModal() {
    this.open.set(false);
    this.showFeatureDropdown.set(false);
  }

  onFeatureSearch(value: string) {
    this.featureSearch.set(value);
    this.selectedFeature.set(null);
    if (value.length >= 1) {
      this.showFeatureDropdown.set(true);
    } else {
      this.showFeatureDropdown.set(false);
    }
  }

  clearFeature() {
    this.featureSearch.set('');
    this.selectedFeature.set(null);
    this.showFeatureDropdown.set(false);
  }

  selectFeature(item: SearchItem) {
    this.selectedFeature.set(item);
    this.featureSearch.set(item.submenu || item.mainMenu);
    this.showFeatureDropdown.set(false);
  }

  @HostListener('document:click', ['$event'])
  handleDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (this.showFeatureDropdown() && !target.closest('.feature-search-wrap')) {
      this.showFeatureDropdown.set(false);
    }
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(true);
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
    const droppedFiles = event.dataTransfer?.files;
    if (droppedFiles) {
      this.addFiles(Array.from(droppedFiles));
    }
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files) {
      this.addFiles(Array.from(input.files));
      input.value = '';
    }
  }

  addFiles(newFiles: File[]) {
    const current = this.files();
    const updated = [...current];
    for (const file of newFiles) {
      if (!updated.find(f => f.name === file.name && f.size === file.size)) {
        updated.push({ name: file.name, size: file.size, type: file.type });
      }
    }
    this.files.set(updated);
  }

  removeFile(fileName: string) {
    this.files.update(files => files.filter(f => f.name !== fileName));
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  /** The message handed to the mail client or WhatsApp is the old one, word for word (support reads it in English). */
  submit() {
    const feature = this.selectedFeature();
    const desc = this.description().trim();
    const fileList = this.files();
    const fileInfo = fileList.map(f => `${f.name} (${this.formatSize(f.size)})`).join(', ') || 'None';
    const featureLabel = feature ? (feature.submenu || feature.mainMenu) : 'Not specified';

    if (this.contactMethod() === 'email') {
      const subject = encodeURIComponent(`[Support] ${featureLabel} Issue`);
      const body = encodeURIComponent(
        `Feature / Page: ${featureLabel}\n\n` +
        `Description:\n${desc}\n\n` +
        `Attachments:\n${fileInfo}\n\n---\nSent from CRM Support`
      );
      window.open(`mailto:contact@varyocrm.com?subject=${subject}&body=${body}`, '_blank');
    } else {
      const text = encodeURIComponent(
        `*Support Request*\n\n*Feature:* ${featureLabel}\n\n*Description:*\n${desc}\n\n*Files:* ${fileInfo}`
      );
      window.open(`https://wa.me/212XXXXXXXXX?text=${text}`, '_blank');
    }

    this.submitted.set(true);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  protected methods = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    return [{ value: 'email', label: this.i18n.t('nx.e.channel.Email') }, { value: 'whatsapp', label: this.i18n.t('nx.e.channel.WhatsApp') }];
  });
  protected setMethod(value: string): void { this.contactMethod.set(value === 'whatsapp' ? 'whatsapp' : 'email'); }
}
