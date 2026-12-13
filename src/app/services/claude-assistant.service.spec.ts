import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeAssistantService, recordContext } from './claude-assistant.service';
import { CrmStateService } from './crm-state.service';

/** A server-sent stream, as /assistant/voice/ask and /confirm send it. */
function sse(events: [string, unknown][]): Response {
  const body = events.map(([name, data]) => `event:${name}\ndata:${JSON.stringify(data)}\n\n`).join('');
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

describe('assistant conversation log (chat box)', () => {
  let svc: ClaudeAssistantService;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: CrmStateService, useValue: { isAuthenticated: signal(false), currentUserId: signal(null), refresh: () => undefined } }],
    });
    svc = TestBed.inject(ClaudeAssistantService);
    svc.health.set('ready');
    vi.spyOn(svc, 'check').mockResolvedValue('ready');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the question, the steps and the answer', async () => {
    fetchMock.mockResolvedValueOnce(sse([
      ['start', { conversationId: 'c1' }],
      ['progress', { label: 'Checking what is owed' }],
      ['reply', { conversationId: 'c1', text: 'Atlas owes the most: 12 000,00 MAD.' }],
      ['done', { changed: [] }],
    ]));
    await svc.ask('Who owes us the most?', 'typed');
    const log = svc.log();
    expect(log.map(e => e.role)).toEqual(['user', 'assistant']);
    expect(log[0]).toMatchObject({ text: 'Who owes us the most?', via: 'typed' });
    expect(log[1]).toMatchObject({ text: 'Atlas owes the most: 12 000,00 MAD.', steps: ['Checking what is owed'] });
  });

  it('marks a proposed change confirmed, and a later one cancelled when something else is asked', async () => {
    fetchMock.mockResolvedValueOnce(sse([
      ['start', { conversationId: 'c1' }],
      ['reply', { conversationId: 'c1', text: 'I will create the task.', proposal: { summary: 'Task: call Atlas tomorrow', tools: ['tasks_create'] } }],
      ['done', { changed: [] }],
    ]));
    await svc.ask('Remind me to call Atlas', 'spoken');
    expect(svc.log()[1]).toMatchObject({ decision: 'pending', proposal: { summary: 'Task: call Atlas tomorrow' } });

    fetchMock.mockResolvedValueOnce(sse([
      ['start', { conversationId: 'c1' }],
      ['reply', { conversationId: 'c1', text: 'Done: task T-12 created.' }],
      ['done', { changed: [] }],
    ]));
    await svc.confirm();
    expect(svc.log()[1].decision).toBe('confirmed');
    expect(svc.log().at(-1)?.text).toBe('Done: task T-12 created.');

    fetchMock.mockResolvedValueOnce(sse([
      ['reply', { conversationId: 'c1', text: 'I will send it.', proposal: { summary: 'Send reminder', tools: ['x'] } }],
      ['done', { changed: [] }],
    ]));
    await svc.ask('Send a reminder', 'typed');
    fetchMock.mockResolvedValueOnce(sse([['reply', { text: 'Fine.' }], ['done', { changed: [] }]]));
    await svc.ask('Actually, how much is owed?', 'typed');
    const proposals = svc.log().filter(e => e.proposal);
    expect(proposals.map(e => e.decision)).toEqual(['confirmed', 'cancelled']);
  });

  it('says how the request came, shows each queued call with its arguments, and what each one did', async () => {
    const step1 = { tool: 'crm_create_partner', label: 'Creating the contact', arguments: { name: 'Atlas', city: 'Casablanca' } };
    const step2 = { tool: 'invoices_create_customer_invoice', label: 'Creating the invoice', arguments: { partnerId: '$1.id', lines: [{ description: 'Audit', qty: 2 }] } };
    fetchMock.mockResolvedValueOnce(sse([
      ['start', { conversationId: 'c1' }],
      ['reply', { conversationId: 'c1', text: 'I will create Atlas and its invoice.', proposal: { summary: 'Atlas + invoice', tools: ['crm_create_partner', 'invoices_create_customer_invoice'], steps: [step1, step2] } }],
      ['done', { changed: [] }],
    ]));
    await svc.ask('Bill Atlas for the audit', 'typed');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).via).toBe('typed');
    expect(svc.proposal()?.steps).toEqual([step1, step2]);
    expect(svc.proposal()?.summary).toBe('Atlas + invoice');
    expect(svc.awaitingConfirm()).toBe(true);

    // The confirmation's reply says what each call did, and proposes the next change.
    fetchMock.mockResolvedValueOnce(sse([
      ['start', { conversationId: 'c1' }],
      ['progress', { tool: 'crm_create_partner', label: 'Creating the contact' }],
      ['progress', { tool: 'invoices_create_customer_invoice', label: 'Creating the invoice' }],
      ['reply', { conversationId: 'c1', text: 'Done. Shall I attach the order?',
        results: [{ tool: 'crm_create_partner', label: 'Creating the contact', ok: true }, { tool: 'invoices_create_customer_invoice', label: 'Creating the invoice', ok: false, message: 'VAT rate missing' }],
        proposal: { summary: 'Attach the order', tools: ['files_attach'], steps: [{ tool: 'files_attach', label: 'Attaching the file', arguments: { fileId: 'f-1' } }] } }],
      ['done', { changed: ['crm_create_partner'] }],
    ]));
    await svc.confirm();
    const last = svc.log().at(-1)!;
    expect(last.results?.map(r => r.ok)).toEqual([true, false]);
    expect(last.results?.[1].message).toBe('VAT rate missing');
    expect(last.steps).toEqual([]);
    expect(last.decision).toBe('pending');
    expect(svc.awaitingConfirm()).toBe(true);
    expect(svc.log().filter(e => e.proposal).map(e => e.decision)).toEqual(['confirmed', 'pending']);

    // A reply without a proposal (the field left out) proposes nothing.
    fetchMock.mockResolvedValueOnce(sse([['reply', { conversationId: 'c1', text: 'Fine.' }], ['done', { changed: [] }]]));
    await svc.ask('No thanks', 'spoken');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body).via).toBe('spoken');
    expect(svc.proposal()).toBeNull();
    expect(svc.phase()).toBe('answered');

    // The reply that describes the change is not repeated as the proposal's summary.
    fetchMock.mockResolvedValueOnce(sse([['reply', { conversationId: 'c1', text: 'I will log the call.', proposal: { summary: 'I will log the call.', tools: ['crm_log_activity'], steps: [] } }], ['done', { changed: [] }]]));
    await svc.ask('Log it', 'typed');
    expect(svc.proposal()?.summary).toBe('');
    expect(svc.log().at(-1)?.text).toBe('I will log the call.');
  });

  it('names the record a page shows, with its title', () => {
    const id = '3f9559a9-5d66-43fa-807b-6188f8533a24';
    document.body.innerHTML = `<main><app-hero><p>Atlas Distribution</p></app-hero><h2>Details</h2>
      <div role="dialog" aria-modal="true"><h1>Create invoice</h1></div></main>`;
    expect(recordContext(`/partners/lead/${id}?tab=info`)).toEqual({ route: `/partners/lead/${id}?tab=info`, recordType: 'PARTNER', recordId: id, recordTitle: 'Atlas Distribution' });
    expect(recordContext(`/receivables/balances/${id}`)['recordType']).toBe('PARTNER');
    expect(recordContext(`/sales/deals/${id}`)['recordType']).toBe('DEAL');
    // The hero's big figure is an h1: the hero's label names the record, unless the page marks its title.
    document.body.innerHTML = `<main><app-hero><p>Atlas Distribution</p><h1>0 lead score</h1></app-hero></main>`;
    expect(recordContext(`/partners/lead/${id}`)['recordTitle']).toBe('Atlas Distribution');
    document.body.innerHTML = `<main><app-hero><p>Ticket #3f9559a9</p><h1>2/5</h1></app-hero><h1><span data-record-title>Printer jam</span></h1></main>`;
    expect(recordContext(`/tickets/${id}`)).toMatchObject({ recordType: 'TICKET', recordTitle: 'Printer jam' });
    expect(recordContext('/sales/deals')).toEqual({ route: '/sales/deals' });
    document.body.innerHTML = '';
  });

  it('shows an error in the conversation, and a new chat clears it', async () => {
    fetchMock.mockResolvedValueOnce(sse([['error', { message: 'Stopped' }]]));
    await svc.ask('Hello', 'typed');
    expect(svc.log()[1].error?.key).toBe('nx.claude.err.helper');
    svc.reset();
    expect(svc.log()).toEqual([]);
  });

  it('uploads attached files and sends their ids with the next question', async () => {
    const http = TestBed.inject(HttpTestingController);
    const pdf = new File(['%PDF-1.4'], 'BC-118.pdf', { type: 'application/pdf' });
    const big = new File(['x'], 'huge.csv', { type: 'text/csv' });
    Object.defineProperty(big, 'size', { value: 16 * 1024 * 1024 });
    svc.attach([pdf, big]);
    expect(svc.attachments().map(a => a.state)).toEqual(['uploading', 'failed']);
    expect(svc.attachments()[1].error).toBe('nx.aichat.err.tooBig');

    const req = http.expectOne(r => r.url.endsWith('/assistant/voice/files'));
    expect(req.request.body instanceof FormData).toBe(true);
    req.flush({ fileId: 'f-1', kind: 'pdf' });
    await Promise.resolve();
    expect(svc.attachments()[0]).toMatchObject({ state: 'ready', fileId: 'f-1' });

    fetchMock.mockResolvedValueOnce(sse([['reply', { conversationId: 'c1', text: 'Order BC-118.' }], ['done', { changed: [] }]]));
    await svc.ask('', 'typed');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.fileIds).toEqual(['f-1']);
    expect(svc.log()[0].files).toEqual([{ name: 'BC-118.pdf', kind: 'pdf' }]);
    expect(svc.attachments()).toEqual([]);
  });
});
