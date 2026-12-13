import { afterEach, describe, expect, it } from 'vitest';
import { act, commits, readScreen } from './screen-bridge';

const page = (html: string) => { document.body.innerHTML = html; };

describe('screen bridge', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('reads the front dialog only, with labels, values, choices and locked buttons', () => {
    page(`
      <main><input aria-label="Search" value="x" /></main>
      <div role="dialog" aria-modal="true" aria-label="Create new invoice">
        <label class="block"><span class="field-label">Billing address</span><input class="field" /></label>
        <label for="due">Due date</label><input id="due" type="date" />
        <label><span class="field-label">Customer</span><select><option value="">— Select —</option><option value="1">ABCD</option></select></label>
        <label><input type="password" aria-label="Password" value="hunter2" /></label>
        <button type="button"><app-icon>add</app-icon> Add line</button>
        <button type="button">Save &amp; send</button>
        <button type="submit">Create</button>
      </div>`);
    const screen = readScreen();
    expect(screen).toContain('Screen: dialog "Create new invoice"');
    expect(screen).not.toContain('Search');
    expect(screen).toMatch(/f1 text "Billing address" = ""/);
    expect(screen).toMatch(/f2 date \(YYYY-MM-DD\) "Due date"/);
    expect(screen).toMatch(/f3 choice "Customer" = "— Select —" options: \["— Select —","ABCD"\]/);
    expect(screen).toMatch(/f4 text "Password" = "" \(secret: never filled\)/);
    expect(screen).not.toContain('hunter2');
    expect(screen).toMatch(/b1 button "Add line"$/m);
    expect(screen).toMatch(/b2 button "Save & send" \[locked\]/);
    expect(screen).toMatch(/b3 button "Create" \[locked\]/);
  });

  it('reads the text the page shows, row by row, before its fields and buttons', () => {
    page(`
      <main>
        <nav><a href="#p">Sales pipeline</a><a href="#l">Leads</a></nav>
        <app-avatar><span>AD</span></app-avatar>
        <h2>Atlas Distribution</h2>
        <p class="card-desc"><span>#1a2b3c4d</span> • Atlas SARL</p>
        <div class="card"><span class="num">42</span><span>Score</span></div>
        <dl><div><dt>ICE</dt><dd>001234567000089</dd></div><div><dt>City</dt><dd><a href="#c">Casablanca</a></dd></div></dl>
        <table><thead><tr><th>Invoice</th><th>Due</th></tr></thead>
          <tbody><tr><td>F-2026-001</td><td>1 200,00 MAD</td></tr></tbody></table>
        <label><span class="field-label">Status</span><select><option>New</option></select></label>
        <label class="flex"><span>Stage</span><select><option>New</option><option>Won</option></select></label>
        <button type="button">Mark as lost</button>
        <p hidden>Draft note</p>
        <span aria-hidden="true">add</span>
      </main>`);
    const lines = readScreen().split('\n');
    expect(lines.filter(l => l.startsWith('· '))).toEqual([
      '· Atlas Distribution',
      '· #1a2b3c4d • Atlas SARL',
      '· 42 Score',
      '· ICE: 001234567000089',
      '· City: Casablanca',
      '· Invoice | Due',
      '· F-2026-001 | 1 200,00 MAD',
    ]);
    // The text comes first, then the fields and buttons, which keep their own lines.
    expect(lines.findIndex(l => l.startsWith('f1'))).toBeGreaterThan(lines.findIndex(l => l.includes('F-2026-001')));
    expect(lines.join('\n')).toMatch(/f1 choice "Status" = "New"/);
    // A label around its choice is named without the options' words.
    expect(lines.join('\n')).toMatch(/f2 choice "Stage" = "New"/);
    // Navigation is listed with the links, not read as text.
    expect(lines.filter(l => l.startsWith('· ')).join(' ')).not.toContain('Sales pipeline');
    expect(lines.join('\n')).not.toContain('Draft note');
  });

  it('fills fields the way typing would, chooses options and presses only safe buttons', async () => {
    page(`
      <div role="dialog" aria-modal="true" aria-label="Invoice">
        <input aria-label="Billing address" />
        <input type="date" aria-label="Due date" />
        <select aria-label="Customer"><option value="">—</option><option value="u1">Units Consulting</option></select>
        <input type="checkbox" aria-label="Issue now" />
        <button type="button" id="add">Add line</button>
        <button type="button" id="save">Save draft</button>
      </div>`);
    readScreen();
    const typed: string[] = [];
    document.querySelector('input')!.addEventListener('input', e => typed.push((e.target as HTMLInputElement).value));
    let added = 0, saved = 0;
    document.getElementById('add')!.addEventListener('click', () => added++);
    document.getElementById('save')!.addEventListener('click', () => saved++);

    const result = await act([
      { do: 'fill', id: 'f1', value: 'Hickory, North Carolina 123' },
      { do: 'fill', id: 'f2', value: '2026-12-14' },
      { do: 'choose', id: 'f3', value: 'units' },
      { do: 'check', id: 'f4', value: true },
      { do: 'press', id: 'b1' },
      { do: 'press', id: 'b2' },
      { do: 'press', id: 'b9' },
    ], document, 0);

    expect(typed).toEqual(['Hickory, North Carolina 123']);
    expect((document.querySelector('input[type=date]') as HTMLInputElement).value).toBe('2026-12-14');
    expect((document.querySelector('select') as HTMLSelectElement).value).toBe('u1');
    expect((document.querySelector('input[type=checkbox]') as HTMLInputElement).checked).toBe(true);
    expect(added).toBe(1);
    expect(saved).toBe(0);
    expect(result.done).toEqual(['fill f1', 'fill f2', 'choose f3', 'check f4', 'press b1']);
    expect(result.refused[0]).toContain('locked');
    expect(result.refused[1]).toContain('no such item');
    expect(result.screen).toContain('"Hickory, North Carolina 123"');
  });

  it('lets tabs and links move around, even when their name sounds like a payment', async () => {
    page(`<main><div role="tab" id="t" aria-label="Payments">Payments</div><a href="#x">Supplier payments</a></main>`);
    readScreen();
    let clicked = 0;
    document.getElementById('t')!.addEventListener('click', () => clicked++);
    const r = await act([{ do: 'press', id: 'b1' }], document, 0);
    expect(r.done).toEqual(['press b1']);
    expect(clicked).toBe(1);
  });

  it('knows what commits, in English, French and Arabic', () => {
    for (const label of ['Save', 'Send invoice', 'Delete', 'Pay now', 'Enregistrer', 'Envoyer', 'Supprimer', 'Valider', 'حفظ', 'حذف']) {
      expect(commits(label), label).toBe(true);
    }
    for (const label of ['Add line', 'Next', 'Ajouter une ligne', 'Filter', 'Open', 'Cancel']) {
      expect(commits(label), label).toBe(false);
    }
  });
});
