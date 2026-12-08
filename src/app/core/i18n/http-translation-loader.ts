import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { TranslationDictionary, TranslationLoader } from './translation-loader';
import { LanguageCode } from './language';
import { I18N_VERSION } from './i18n-version';

/** Fetches translation dictionaries from static JSON under /public/i18n/.
 *  Kept separate from TranslationService so the fetch strategy can be
 *  swapped (e.g. a fake loader in tests) without touching consumers. */
@Injectable()
export class HttpTranslationLoader extends TranslationLoader {
  private http = inject(HttpClient);

  load(lang: LanguageCode): Observable<TranslationDictionary> {
    // The server caches these files for a year: the version makes each change a new URL.
    return this.http.get<TranslationDictionary>(`/i18n/${lang}.json?v=${I18N_VERSION}`);
  }
}
