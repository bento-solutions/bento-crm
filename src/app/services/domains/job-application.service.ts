import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, timeout } from 'rxjs';
import { API_CONFIG } from '../../core/config/api-config';
import { ApplicationQuestion, ConsentTexts, ProofDocument } from './recruitment.service';

/** What the public application form shows (bento-api V75): the post itself, and nothing about the organization. */
export interface PublicOpening {
  title: string;
  description?: string | null;
  education?: string | null;
  experience?: string | null;
  skills?: string | null;
  languages?: string | null;
  contractType: string;
  timeBasis: string;
  workMode?: string | null;
  questions: ApplicationQuestion[];
  documents: ProofDocument[];
  consent: ConsentTexts;
  maxFileMb: number;
  maxTotalMb: number;
}

export interface JobApplication {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string | null;
  consent: boolean;
  language: string;
  answers: Record<string, string>;
}

/**
 * The candidate's side. It goes around the app's interceptors: a colleague signed in to Bento who opens the link sends
 * no token with it, and an expired session is not renewed (or closed) because of it.
 */
@Injectable({ providedIn: 'root' })
export class JobApplicationApi {
  private http = new HttpClient(inject(HttpBackend));

  private url(token: string): string { return `${API_CONFIG.baseUrl}/public/applications/${encodeURIComponent(token)}`; }

  opening(token: string): Observable<PublicOpening> { return this.http.get<PublicOpening>(this.url(token)).pipe(timeout(30_000)); }

  /** files: by part name, "cv" or "document-{id}". Several files on a phone can take minutes; never sent twice by itself. */
  apply(token: string, a: JobApplication, files: Record<string, File>): Observable<unknown> {
    const form = new FormData();
    form.append('application', new Blob([JSON.stringify(a)], { type: 'application/json' }));
    for (const [part, file] of Object.entries(files)) form.append(part, file, file.name);
    return this.http.post(this.url(token), form).pipe(timeout(600_000));
  }
}
