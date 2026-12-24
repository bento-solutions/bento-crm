# Release notes: Payroll engine and HR module

Branches: `feature/payroll-engine` in **bento-api** and **bento-crm-next** (front end).
Plan: `Bento Docs/HR_MODULE_PLAN.md`, steps 1 to 7. Status: reviewed and tested; `main` merged into both branches; pull requests open, **not merged or deployed**.

## What users get

| Area | What's new |
|---|---|
| **Payroll** (Paie) | The month is calculated in Bento: payslips (PDF) with every legal line. Also: pay elements and variables (import from a spreadsheet), CIMR, the breakdown by cost center, a simulation, and the journal entry posted on validation. |
| **Payroll settings** | Every legal rate and scale is data with its source text and status (confirmed / à vérifier / convention / organization). An organization can override a value from a date, with a reason; changes are audited. |
| **Employees** | A full profile (identity, contract, grade and step, unit, bank, family) with an org chart, grades and salary brackets, and promotions with history. Each employee also has a time basis and schedule, carried over from recruitment. |
| **Leave and absences** | Leave types and balances (1.5 days a month, plus seniority days, art. 231–232), sick leave (employer and CNSS days), public holidays, HR documents. Their effect on the payslip is calculated. |
| **Time** (Pointage) | Weekly timesheets, manager validation, HR's monthly confirmation. Overtime goes to the payroll only once the month is confirmed. |
| **Access** | Job roles and access roles in Settings, with an audit trail. Employees can be given an account to see their own payslips and leave. |
| **Declarations** | CNSS e-BDS (fixed-width file from the préétabli), the monthly IR summary (PDF), and the annual DTS (XML). Each is tracked as to prepare, filed or paid. |
| **Recruitment** | Openings, a candidate pipeline, interviews and notes, and hiring into an employee. Personal data of candidates not hired is purged after the organization's retention period (law 09-08). |
| **Compliance** | A monthly report: SMIG, overtime quota, day length, leave balances, payslip data, candidate retention. Each line cites its legal text. |

FR / EN / AR texts throughout; voice commands for reading (never for validating, purging or deleting).

## Before the first real payroll: values to set

On a fresh database these are **empty and marked [À VÉRIFIER]**, because no official source was confirmed. Payroll refuses to calculate while one it needs is empty. Each organization (or Bento, once confirmed) sets them in **Paie → Paramètres**:

- **Rates:** CNSS social benefits (employee and employer, and their monthly ceiling), AMO (employee and employer), family allowance (employer), vocational training tax.
- **Scales:** overtime (+25 / +50 / +100 %, art. 201; it must have exactly these three rows) and seniority bonus (art. 350).
- **Exemption caps:** transport, travel and meal allowances (CGI art. 57-1°).
- **Monthly legal hours** (191 h is a convention: 2,288 h ÷ 12).
- **Family deduction for 2027** (CGI art. 74): 700 DH a year per dependant, 4,200 DH at most, from 1 January 2027, according to the accountant, who cites a press article. The official text has not been read, so V74 adds both rows [À VÉRIFIER] with the figures in their notes and no value. **Every month from January 2027 is refused until both values are entered** in Paie → Paramètres (`FAMILY_DEDUCTION_PER_DEPENDANT` = 700, `FAMILY_DEDUCTION_MAX` = 4200), or filled in for everyone by a later migration once the text is confirmed. 2026 keeps 600 / 3,600.
- **The rest of the 2027 scale must be supplied.** No other 2027 value was given and none was invented: until new ones are entered, 2027 months go on with what is in force for 2026 (IR brackets, professional expenses, SMIG, and the rates each organization entered).
- **Candidate data retention** (months). No text gives a figure; CNDP deliberation 298-AU-2014, art. 6, only says "no longer than necessary". Nothing is purged until it is set.

Confirmed and in force: the IR scale and deductions, SMIG 17.92 MAD/h (2026) and 17.10 (2025), the 80 h overtime quota (100 h maximum), 44 h a week, 10 h a day, and the leave accrual rules.

Still unconfirmed, besides the list above: the exact list of mandatory payslip mentions (arrêté 346-05); the check uses the Code du travail, art. 370.

Seeded by V72 (each can be overridden by the organization):

- **Leave pay per day** = a month's salary ÷ 26 (`LEAVE_PAY_DAYS_PER_MONTH`, art. 238; a convention to confirm).
- **Loan repayments** at most 10 % of the salary due (`LOAN_REPAYMENT_MAX_RATE`, art. 386, confirmed).
- **13th month**: `YEAR_END_BONUS_MONTHS` = 0. An organization that pays one sets 1; the cut-off then accrues it.
  - Pay it with the "13e mois" element (TREIZIEME_MOIS): the cut-off only deducts what was paid that way. A 13th month typed as a one-off bonus is accrued again, and the cut-off line says so.
  - Interns (INTERN contracts) are left out of the 13th-month accrual.

## Open points (not in this release)

- **Yearly IR regularisation** (CGI art. 73 / the December recomputation): the IR is calculated month by month only.
- **IR on a 13th month or a large bonus is over-withheld** (confirmed by the accountant). The bonus is taxed as if that month's pay came every month of the year, so it falls in too high a bracket. Not changed in this release; the owner chooses later between:
  1. a **December recalculation** on the annual scale, with the refund on that payslip; or
  2. taxing the bonus at the **marginal rate on the annual income** in the month it is paid.
- **Interns and ANAPEC contracts** (Idmaj): payslips only carry a "check exemption" warning; no exemption is applied.
- **CNSS and AMO rates**: still [À VÉRIFIER] on a fresh database (see above).

## Behaviour changes for existing users

- **Payroll rights.** Payroll used to need the ledger rights, which the MANAGER role has. It now needs `PAYROLL_*` / `HR_*`, which come with ADMIN or with an access role (Settings → Access).
  - **A manager who ran payroll before gets 403 until they are given an access role.**
  - API tokens with `payroll:read` follow their owner's rights; that scope now also covers HR reading (leave, documents).
- **Access rules for payroll and finance** (approved by the user before the pull requests):
  - HR, Payroll and Payroll settings access roles **read the ledger and never write it**. Validating a payroll month still posts its entry with payroll rights alone.
  - The **Finance manager** job role sees the payroll **read-only** (months, payslips, employee records) through a new access role, *Payroll (read only)*. It used to have the full Payroll access role; it can no longer calculate, validate or reopen a month. An admin can still add *Payroll* to one person.
  - API scopes `payroll:read` and `payroll:write` also read the ledger (REST and MCP), never write it. Only payroll or HR rights grant them, not the ledger right alone. The *Financial manager* quick choice for tokens adds `payroll:read`.
- **Bento roles and invitations.** Nobody can give a Bento role (invitation, or change of role) that carries rights they don't hold themselves, nor change the role of someone whose rights exceed theirs.
  - An access desk that holds only *Users and access* can therefore no longer invite with a Bento role; an admin does it. HR still invites an employee to their own space.
- **People who come back.** Someone deactivated and then invited again returns with the invitation's role only: their old access roles and job role are removed, and the removal is in the access audit.
- **Linking your own account to an employee record** needs the payroll reading right on top of the HR one. An HR officer asks someone else to do it.
- **Employee list.** The list (screen, API) no longer carries the RIB, bank, home address and insurance number; they are read one employee at a time, when the record is opened.
- **Validation recalculates first.** If the payslips changed since the last calculation (time confirmed, leave approved, salary changed), the new draft is kept and validation stops with a message to review it.
- **Reopening a month** is refused once its CNSS or IR declaration, or the year's DTS, is filed or paid. Corrections go in a later month.

## Database

- Migrations **V61 to V74**. They only add things: new tables, and new columns (nullable, or with a default) on `employee`, `hr_candidate`, `payroll_element`, `employee_allowance` and `payslip`.
- V72 (payroll audit): flags on pay elements and allowances, two payslip columns, the leave paid to leavers set by HR (`payroll_leave_payout`), three parameters.
- V73 (access rules): updates the built-in Finance manager job role of organizations that already copied it, only where an admin has not changed it. Nothing else: access roles are defined in code.
- V74 (2027 family deduction): two parameter rows dated 2027-01-01, to verify, without a value. No existing row changes.
- V70 and V71 also update rows seeded by V62 (they confirm SMIG and the overtime quota).
- `main` stops at V60_1 (expense account per bill), so the numbers don't clash. `main` is merged into both branches (2026-12-18):
  - backend (`main` 77edc5c): no conflict;
  - front end (`main` 88fc649): conflicts in `settings-api-tokens.component.ts`, `scripts/i18n-nx.py`, the three `public/i18n/*.json` and the `i18n-version.ts` fingerprint. Resolved by keeping `main`'s `ledger:*` scope rows and presets with the branch's `payroll:*` rows, keeping both sides' texts, and regenerating with `python -I scripts/i18n-nx.py`.
- No new dependency; no change to the Dockerfile, CI or `.env`.
  - `main`'s move to a Java 25 runtime doesn't affect this code, which still compiles to Java 21.

## Fixed during the step 8 review

1. Validation posted the saved draft as it stood: overtime confirmed or leave approved after the calculation was left out of the payslips and the journal entry. It now recalculates first (see above).
2. A month could be reopened after its declarations were filed or paid.
3. An overtime scale entered with other lower bounds (or a missing row) paid overtime at ×1.00 without a word. Such a scale is now refused, and the engine refuses to calculate rather than pay without the increase.
4. The candidate purge deleted CV files before the database commit; files now go after it.
5. Two first openings of Leave at once could fail. The compliance report failed for an organization that had never opened Leave.
6. A promotion error message could show another organization's grade code.

## Fixed after the payroll audit (V72)

The user approved these fixes before any pull request ("Fix them first"). Points 5 to 7 change bank clearing and add cut-off entries.

1. **Seniority bonus base** (art. 353–354). It was the base salary only. It is now the salary, its accessories and the overtime, calculated last.
   - Each pay element and allowance says whether it counts. Defaults: taxable salary items count; expense refunds, non-taxable items, the cash-handling allowance (a responsibility) and the 13th month don't.
   - One-off bonuses typed in the month count in neither base (gratifications); a regular bonus is a pay element.
   - Commission pay (art. 354): the average seniority base of the 3 previous validated months.
2. **Overtime base** (art. 202). The hourly rate was the base salary ÷ 191. It is now the salary and the accessories that count (same flags), without the seniority bonus.
   - Audit case (8,000 base, 1,000 regular bonus, 5 years, 10 h +25 %, 4 h +50 %, 2 h +100 %): overtime **942.30 → 1,060.20**, seniority **800.00 → 1,006.02**.
3. **Leavers** (art. 249–252). The final payslip pays the leave owed: the balance on the exit date, plus the month started, within the year of leaving and the two before, nothing under a month of service.
   - Per day: a month's salary, accessories and seniority ÷ 26.
   - Bento proposes the days and flags them "to check"; HR can change them (0 included) in the month's items.
   - Taxable and subject to the CNSS like the salary [À VÉRIFIER with the accountant]; a note shows on the month.
4. **Loans** (art. 386). A new element "Remboursement de prêt" (PRET, account 3431) is a loan repayment. A month's repayments over 10 % of the salary due are refused with the article. Salary advances are not loans and are not capped.
5. **CIMR bank lines** cleared 4441; they now clear 4443, or the account the organization set for CIMR in Paie → Comptes.
6. **"TELEPAIEMENT IR SUR SALAIRES"** was read as salaries (4432). "IR" as a whole word is now a tax (4452, or the organization's IR account); "VIREMENT SALAIRES" stays salaries. Salary and CNSS lines also follow the organization's payroll accounts.
7. **Cut-off** (Clôture → Cut-off): with the payroll, it proposes two new kinds of line. Nothing posts until the user posts the cut-off; it is reversed the next day.
   - Paid leave earned and not taken, and the 13th month earned and not paid: debit 6171, credit **4437** Charges du personnel à payer.
   - Their employer charges, at the ratio of each employee's last validated payslip: debit 6174, credit **4447** Charges sociales à payer.
   - 4437 and 4447 come from the official PCGE (Ministère des Finances); Bento creates them when the chart lacks them.
   - The leave accrued is what a leaver would be paid on that date, by the same rule as the final payslip: the balance, at most what the year and the two before it earned (art. 251). The started month is not added at a cut-off. When the limit leaves days out, the line says how many, for how many employees.
   - Example: an employee since 2010, no leave recorded in Bento, cut-off on 31 December 2026: **337.50 days → 66.00 days**, so 116,437.50 → 22,770.00 at 7,800 a month with 15 % seniority.

Conventions to confirm with the accountant:
- Overtime pay counts in the seniority base in full (art. 353 says "majorations"), and the seniority bonus does not count in the overtime rate.
- Art. 354's "average of the three previous months" is read as the seniority base of those months, not the net.
- The leave days: the two previous years are calendar years; the divisor is 26.
- The 10 % of art. 386 is taken on the net due before deductions from net.
- Cut-off charges use each employee's last payslip ratio (it carries the CNSS ceiling and the CIMR).
- The leave accrued at a cut-off uses the leavers' limit (art. 251: the year and the two before). Art. 240 (leave carried over two consecutive years at most) could be read as a tighter limit for employees who stay.

## Fixed after the release review

Back end:
1. The assistant tool that saves a payroll month asked for the ledger right; it now asks for the payroll writing right, like the screen.
2. The assistant tools that list employees and months, or compute a month, now need the same HR / payroll rights as the API. An old token of a ledger-only user could read salaries.
3. The employee list no longer carries bank details, address and insurance number.
4. Nobody can grant a Bento role with rights they don't hold.
5. A former admin invited again no longer recovers their old access.
6. An HR officer can no longer link their own account to an employee record.
7. A failure in the HR part no longer blocks sign-in, the session refresh or the profile call.
8. The 2027 family deduction (V74, see above).

Front end:
1. The Users page stays readable with `USERS_READ` (managers); editing needs `USERS_WRITE`.
2. A payroll entry links to General Ledger → Payroll for someone without the payroll reading right; that tab then says which access is missing instead of showing an error.
3. Typed payroll totals follow the payroll writing right, not the ledger's, so payroll-only users can add them.
4. A voice command that belongs to the other payroll mode says why it can't run (EN / FR / AR).
5. The org chart lines and salary bracket bars are mirrored in Arabic.
6. The employee form reads the full employee before editing, so saving keeps the bank details, address and insurance number the list no longer carries.
7. English names for the first two org chart levels; "today" is the local date, not the UTC one; the breakdown and the variables opened by voice are the latest month's, not the earliest's.

## Known limits

- When the HR part fails at sign-in, a newly invited employee may not see their own space until the next refresh or sign-in, which tries again.

- A candidate **deleted** by HR loses email, phone and CV at once, but keeps their name, notes and salaries until the retention purge (which needs the period to be set).
- Files uploaded by hand into an opening's "Recrutement" Drive folder are not reached by the purge.
- `InboundTest` (supplier invoices by email, outside this work) failed once in a full run and passed alone: a flaky test to look at separately.

## Tests

- **Latest, after the release review fixes** (2026-12-24, on `payroll-review-fixes`; `main` dad886f and c7dda9c merged in): back end **525 tests** in 107 classes, all passing; front end **343 tests** in 66 files, all passing; `ng build` passes (same bundle budget warning). The fixes were not checked by hand in a browser, and V74 ran on fresh test databases only, not on a copy of existing data.

- Backend (2026-12-18, `main` 77edc5c merged in, access rules applied): 505 tests, all passing.
  - New: `PayrollAccessFlowTest` (a payroll officer without `LEDGER_WRITE` validates a month and its entry is posted; HR reads the ledger and cannot change it; the Finance manager reads payslips and cannot calculate, reopen or edit employees; a `payroll:read` token reads the ledger; an accountant cannot grant `payroll:read`) and an MCP test (a `payroll:read` token reads the trial balance and cannot post an entry).
  - New: `PayrollAuditTest` (the audit's hand-worked figures) and `PayrollAuditFlowTest` (leaver, loan, posting, cut-off with its reversal; long service with no leave history, where the accrual and the leaver's payout give the same 66 days); the bank-clearing tests cover CIMR, "TELEPAIEMENT IR SUR SALAIRES" and the organization's accounts.
  - No existing golden figure changed: none of the worked examples combines seniority with overtime or a counted allowance. Real payslips that do will change from the next calculation; validated months keep their figures.
- Front end (2026-12-18, `main` 88fc649 merged in): 326 tests in 62 files pass; `tsc` and `ng build` pass (the initial bundle is over its 500 kB warning budget, as on `main`).
- Upgrade: a copy of the local V57 database (4 organizations, 373 invoices, 11 payroll runs), in a throwaway container, migrated by the merged app to V73: 17 migrations (`main`'s V58–V60.1, then V61–V73) in 1.1 s, data intact, app healthy, no error in the log. V73 applied to a copy of a V72 demo database updates its built-in Finance manager job role as intended.
  - Databases built from this branch before the merge (the HR demos and previews) lack `main`'s V58–V60.1 and are refused by Flyway as out of order. Recreate them; production is not affected.
- Demos: `demo-hr-step1` … `demo-hr-step7` (screens and API checks, on an isolated database).

## To release (needs the user's go-ahead)

1. Review the two pull requests; settle the accountant's points (see "Open points" and the conventions to confirm).
2. Merge them together (the front end needs the V61–V74 API). Merging the back end deploys it; the front end is released separately, through the bento-crm release repository.
3. Deploy: Flyway applies V61–V74 at startup. Back up the production database first.
4. After the deploy:
   - give managers who run payroll an access role;
   - enter the [À VÉRIFIER] values for each organization, the 2027 family deduction included (before the first 2027 month);
   - set the candidate retention period.
