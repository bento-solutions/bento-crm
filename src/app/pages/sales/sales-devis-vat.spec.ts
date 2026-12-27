import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { TranslationLoader } from '../../core/i18n/translation-loader';
import { TranslationService } from '../../services/translation.service';
import type { Proposal } from '../../services/crm-state.service';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { SalesComponent } from '../sales.component';
import { SalesProposalDialogsComponent } from './sales-proposal-dialogs.component';
import { SalesProposalSummaryComponent } from './sales-proposal-summary.component';

const EN: Record<string, string> = {
  'nx.tsl.pf.withVat': 'Add VAT to this quote',
  'nx.tsl.pr.noVat': 'Without VAT',
};

/** A devis of 1 000 at the default rate and 1 000 at its own 10 %: 2 300 with VAT, 2 000 without. */
const LINES = [
  { product: 'Audit', description: '', qty: 1, unitPrice: 1000, total: 1000 },
  { product: 'Formation', description: '', qty: 2, unitPrice: 500, total: 1000, vatRate: 0.1 },
];
const saved = (over: Partial<Proposal> = {}): Proposal => ({
  id: 'prop-1', title: 'Refonte', partnerId: 'partner-1', amount: 2000, status: 'Sent', lines: LINES.map(l => ({ ...l })),
  createdAt: '2026-12-01', deliveryMethod: 'Email', withVat: true, ...over,
});

describe('devis with or without VAT', () => {
  let sales: SalesComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SalesProposalDialogsComponent, SalesProposalSummaryComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: TranslationLoader, useValue: { load: () => of(EN) } }],
    });
    TestBed.inject(TranslationService).setLanguage('en').subscribe();
    sales = TestBed.runInInjectionContext(() => new SalesComponent());
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(sales.state, 'hasAuthority').mockReturnValue(true);
    sales.proposalsService.proposals.set([saved()]);
  });

  const sent = (method: string) => http.expectOne(r => r.method === method && /\/proposals(\/prop-1)?$/.test(r.url)).request.body;
  const dialog = (): ComponentFixture<SalesProposalDialogsComponent> => {
    const fixture = TestBed.createComponent(SalesProposalDialogsComponent);
    fixture.componentRef.setInput('host', sales);
    fixture.detectChanges();
    return fixture;
  };
  const vatSwitch = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).ownerDocument.querySelector<HTMLButtonElement>('button[role=switch][aria-label="Add VAT to this quote"]')!;

  it('starts a new devis with VAT, and the switch takes it off the total and the request', () => {
    sales.openCreateProposalModal();
    sales.newProposal.lines = LINES.map(l => ({ ...l, vendor: '' }));
    const fixture = dialog();
    expect(vatSwitch(fixture).getAttribute('aria-checked')).toBe('true');
    expect(sales.getNewProposalTotalTtc()).toBe(2300);

    vatSwitch(fixture).click();
    fixture.detectChanges();
    expect(vatSwitch(fixture).getAttribute('aria-checked')).toBe('false');
    expect(sales.getNewProposalTotalTtc()).toBe(2000);

    sales.saveProposal();
    expect(sent('POST')).toMatchObject({ withVat: false, status: 'DRAFT' });
  });

  it('sends withVat true when the switch is left alone', () => {
    sales.openCreateProposalModal();
    sales.saveProposal();
    expect(sent('POST').withVat).toBe(true);
  });

  it('opens an existing devis on its own choice; one saved before the switch is with VAT', () => {
    sales.openEditProposalModal(saved({ withVat: false }));
    expect(vatSwitch(dialog()).getAttribute('aria-checked')).toBe('false');
    sales.openEditProposalModal(saved({ withVat: undefined }));
    expect(sales.newProposal.withVat).toBe(true);
  });

  it('saves the switch on an existing devis, with the status and the fields the form does not show', () => {
    sales.openEditProposalModal(saved());
    sales.newProposal.withVat = false;
    sales.saveProposal();
    expect(sent('PATCH')).toMatchObject({ withVat: false, status: 'SENT', deliveryMethod: 'Email', partnerId: 'partner-1', title: 'Refonte' });
  });

  it('keeps the choice when the status alone changes', () => {
    sales.proposalsService.proposals.set([saved({ withVat: false })]);
    sales.proposalsService.updateStatus('prop-1', 'Rejected');
    expect(sent('PATCH')).toMatchObject({ withVat: false, status: 'REJECTED' });
  });

  it('confirms a devis with everything the server requires, and keeps its VAT choice', () => {
    sales.openConfirmProposalModal(saved({ withVat: false }));
    sales.confirmMethod.set('Call');
    sales.confirmNote.set('Agreed by phone');
    sales.submitConfirmProposal();
    const body = sent('PATCH');
    expect(body).toMatchObject({ status: 'CONFIRMED', withVat: false, partnerId: 'partner-1', title: 'Refonte', deliveryMethod: 'Email', confirmationMethod: 'Call', confirmationNote: 'Agreed by phone' });
    expect(body.lines).toHaveLength(2);
    expect(body.confirmedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
  });

  it('stores the proof with the devis first, and does not confirm when that fails', () => {
    const upload = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('/files'));
    const confirm = () => {
      sales.openConfirmProposalModal(saved());
      sales.confirmAttachment.set(new File(['x'], 'bon.pdf', { type: 'application/pdf' }));
      sales.submitConfirmProposal();
    };
    confirm();
    http.expectNone(r => r.method === 'PATCH');
    upload().flush({ id: 'file-1' });
    expect(sent('PATCH')).toMatchObject({ status: 'CONFIRMED', confirmationAttachmentFileId: 'file-1' });

    confirm();
    upload().flush(null, { status: 500, statusText: 'Server Error' });
    http.expectNone(r => r.method === 'PATCH');
  });

  it('marks a devis without VAT beside its total on the card and the drawer', () => {
    const fixture = TestBed.createComponent(SalesProposalSummaryComponent);
    fixture.componentRef.setInput('host', sales);
    fixture.componentRef.setInput('proposal', saved());
    fixture.detectChanges();
    expect(fixture.componentInstance.totalTtc()).toBe(2300);
    expect(fixture.nativeElement.textContent).not.toContain('Without VAT');

    fixture.componentRef.setInput('proposal', saved({ withVat: false }));
    fixture.detectChanges();
    expect(fixture.componentInstance.totalTtc()).toBe(2000);
    expect(fixture.nativeElement.textContent).toContain('Without VAT');
  });

  it('follows the voice commands while the form is open, and says so when it is not', async () => {
    const voice = TestBed.inject(VoiceRegistry);
    await expect(voice.call('sales.proposal.vat', 'off')).rejects.toMatchObject({ key: 'nx.tsl.voice.noQuoteForm' });
    sales.openCreateProposalModal();
    await voice.call('sales.proposal.vat', 'off');
    expect(sales.newProposal.withVat).toBe(false);
    await voice.call('sales.proposal.vat', 'on');
    expect(sales.newProposal.withVat).toBe(true);
  });
});
