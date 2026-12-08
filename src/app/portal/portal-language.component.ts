import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { LanguageCode, isSupportedLanguage } from '../core/i18n/language';

/** Language picker of the client portal (French, English, Arabic). Logic carried over from bento-crm. */
@Component({
  selector: 'app-portal-language',
  imports: [TranslatePipe],
  host: { class: 'inline-block flex-none' },
  template: `
    <select class="field h-[34px] w-auto cursor-pointer px-2.5 text-[12px] font-semibold" [value]="i18n.currentLang()" (change)="pick($event)" [attr.aria-label]="'portal.language' | translate">
      @for (l of i18n.availableLanguages; track l.code) {
        <option [value]="l.code" [selected]="l.code === i18n.currentLang()">{{ l.code.toUpperCase() }}</option>
      }
    </select>
  `,
})
export class PortalLanguageComponent {
  readonly i18n = inject(TranslationService);

  pick(event: Event): void {
    const code = (event.target as HTMLSelectElement).value;
    if (isSupportedLanguage(code)) this.i18n.setLanguage(code as LanguageCode).subscribe();
  }
}
