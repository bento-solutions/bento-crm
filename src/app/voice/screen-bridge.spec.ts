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
