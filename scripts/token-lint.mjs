// Fails when a colour literal appears outside src/styles/tokens.css.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = 'src';
const ALLOWED = join('src', 'styles', 'tokens.css');
// Carried over unchanged from bento-crm: logic files that hold colour data the new UI does not render.
const CARRIED = ['services/crm-state.service.ts', 'shared/ui/identity-color.ts', 'services/domains/', 'core/', 'services/api.service.ts', 'shared/whatsapp/wa-format.ts', 'pages/assets/asset-labels.ts', 'pages/bank/bank-labels.ts', 'pages/ledger/ledger-labels.ts', 'pages/delivery-notes/delivery-note-labels.ts', 'pages/expense-reports/expense-report-labels.ts', 'portal/portal.util.ts', 'shared/bento-grid.ts', 'shared/practice.util.ts', 'shared/bank.util.ts', 'shared/documents.util.ts']
  .map(p => join('src', 'app', p));
const HEX = /#[0-9a-fA-F]{3,8}\b(?![\w-])/g;
const FN = /\b(?:rgb|rgba|hsl|hsla|oklch)\(\s*[\d.]/g;
let bad = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.(ts|css|html)$/.test(name) || /\.spec\.ts$/.test(name)) continue;
    if (p === ALLOWED || CARRIED.some(c => p.startsWith(c))) continue;
    const lines = readFileSync(p, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const hits = [...(line.match(HEX) ?? []).filter(h => [4, 7, 9].includes(h.length) || h.length === 5), ...(line.match(FN) ?? [])];
      // '#' followed by 3 to 8 hex digits can also be an id or a template reference; only CSS-like contexts count.
      const real = hits.filter(h => !h.startsWith('#') || /[:\s'"`(,]#[0-9a-fA-F]{3,8}\b/.test(' ' + line) && !/\(#|\s#[a-zA-Z]+\s*[=>/]|#[a-zA-Z]+="|<[^>]*\s#[a-zA-Z]/.test(line));
      if (real.length) { bad++; console.error(`${relative('.', p).split(sep).join('/')}:${i + 1}  ${real.join(' ')}`); }
    });
  }
}
walk(ROOT);
if (bad) { console.error(`\n${bad} line(s) with a colour literal outside src/styles/tokens.css`); process.exit(1); }
console.log('token-lint: no colour literal outside src/styles/tokens.css');
