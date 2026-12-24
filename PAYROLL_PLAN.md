# Payroll engine — plan (Step 1, awaiting approval)

Branch `feature/payroll-engine` in both repos:
- Front end: `bento-crm-next` (this worktree).
- Back end: `bento-api`, own worktree at `C:\Users\ASUSTUF16\Desktop\bento-api-payroll-engine`, branched from `origin/main` (259c161).

Nothing is built yet. Decisions marked **[DÉCISION]** need your answer (summarised in §12).

---

## 1. Current model (what exists today)

### Back end (`bento-api`, package `com.bento.crm.payroll`)

| Piece | What it does |
|---|---|
| `V54__payroll.sql` | Tables `employee`, `payroll_run`, `payroll_run_allocation`. |
| `V55__employee_dependents.sql` | `employee.dependents INT NOT NULL DEFAULT 0 CHECK (0..6)`. |
| `EmployeeService` | CRUD on employees (soft delete). |
| `PayrollRunService` | The **manual** mode: the user types the month's totals; `save()` posts one OD entry, `delete()` reverses it. Unique run per `(organization, period)`. |
| `PayrollCalculator` + `PayrollRules` | **Already on main**: an estimate per employee (prorated by calendar days, CNSS capped at 6,000, AMO, 35 %/25 % expenses, IR scale, 600 DH per dependant). Rates are Java constants. Exposed as `GET /payroll-runs/compute?period=` (saves nothing). The front end uses it to pre-fill the manual form, and `CashPlanService` uses it for months with no run. |
| `PayrollController` | `/employees`, `/payroll-runs`, `/payroll-runs/compute`. Rights: `LEDGER_READ` / `LEDGER_WRITE`. |
| `BentoBusinessTools` (MCP) | `payroll_*` tools read employees, runs and `compute`. Another session is changing this file in `bento-api-agent`, so this work will not touch it. |

**Employee columns today:** first/last name, `cin`, `cnss_number`, `job_title`, `department`, `contract_type` (CDI/CDD/ANAPEC/INTERN/OTHER), `hire_date`, `exit_date`, `monthly_gross`, `cost_center_id`, email, phone, notes, `dependents` (0–6).

**`payroll_run`:** `period` (YYYY-MM), `run_date`, `gross_salaries`, `employee_social`, `income_tax`, `other_deductions`, `net_pay` (derived), `employer_social`, `notes`, `entry_id`.

### How the journal entry is posted today (`PayrollRunService.lines`)

Journal `OD`, date = `run_date` (default: the period's last day), source `PAYROLL`, label `Paie YYYY-MM`:

| Account | Debit | Credit |
|---|---|---|
| 6171 Rémunérations du personnel | gross_salaries (split by cost centre %) | |
| 6174 Charges sociales | employer_social (split by cost centre %) | |
| 4441 CNSS | | employee_social + employer_social |
| 4452 État, IR | | income_tax |
| 4432 Rémunérations dues au personnel | | other_deductions |
| 4432 | | net_pay |

If a run is edited, its entry is reversed (`LockPolicy.REJECT` when the period is locked) and posted again.

### Bank clearing (`LedgerAutoPostingService`, around line 832)

When **any** non-deleted `payroll_run` exists for the organisation (`payrollActive`), bank lines categorised `SALARIES` go to 4432, `SOCIAL_CHARGES` go to 4441, and `TAXES` lines matching the IR pattern go to 4452.

### Front end (`bento-crm-next`)

- `/payroll` → `PayrollComponent`, with an **Employees** tab (`payroll-employees.component.ts`) and a **Runs** tab (`ledger/ledger-payroll.component.ts`, also under General Ledger → Payroll).
- The run form has a "Compute from employees" button that calls `/payroll-runs/compute` and fills the totals, plus a cost-centre split editor and an entry preview.
- Service: `services/domains/payroll.service.ts`.

### Gaps against the brief

- Rates are hard-coded, have no dates and no recorded source.
- There is no seniority bonus, overtime, allowances, unpaid leave or advances.
- Payslips are not stored, so there is no audit trail, no locking and no PDF.
- There is no marital status and no recurring allowances.
- There is no per-organisation choice between manual and calculated mode.

---

## 2. Parameters: values in force on 1 Jan 2026 and their sources

Rule applied: a value counts as **confirmed** only if I read it in an official text (DGI / CNSS / Bulletin officiel). Anything I only found on payroll blogs or secondary sites is seeded **NULL `[À VÉRIFIER]`**. The figure shown for those is what the existing code and secondary sites use, **not** a seeded value.

Official texts read:
- **CGI 2026** (DGI, `tax.gov.ma/.../CGI+2026+FR.pdf`).
- **Note circulaire n° 737** (LF 2026, `finances.gov.ma/Publication/dgi/2026/NC737LF2026.pdf`).
- **CNSS page "Paiement des cotisations"** (`cnss.ma/fr/employeur/affilie/demarches-et-procedures/paiement-des-cotisations`). This page does **not** publish the rate table as text, and the CNSS FAQ pages could not be read.

| Code | Value 1 Jan 2026 | Source | Status |
|---|---|---|---|
| `IR_SCALE` (annual) | 0–40,000: 0 % · 40,001–60,000: 10 % · 60,001–80,000: 20 % · 80,001–100,000: 30 % · 100,001–180,000: 34 % · above: 37 % | CGI 2026 **art. 73-I** (LF n° 60-24 art. 8, 2025); NC 737 confirms no change for 2026 | ✅ confirmed |
| `FAMILY_DEDUCTION_PER_DEPENDANT` | 600 DH/year | CGI 2026 **art. 74-I**, LF n° 50-25 art. 7; NC 737 §II-1 (revenus acquis from 1 Jan 2026) | ✅ confirmed |
| `FAMILY_DEDUCTION_MAX` | 3,600 DH/year (6 dependants) | same | ✅ confirmed |
| `PRO_EXPENSES_RATE_LOW_INCOME` | 35 % if gross annual taxable ≤ 78,000 | CGI 2026 **art. 59-I-A** | ✅ confirmed |
| `PRO_EXPENSES_RATE_HIGH_INCOME` | 25 % above 78,000 | CGI 2026 art. 59-I-A | ✅ confirmed |
| `PRO_EXPENSES_THRESHOLD_YEAR` | 78,000 DH | CGI 2026 art. 59-I-A | ✅ confirmed |
| `PRO_EXPENSES_CAP_YEAR` | 35,000 DH | CGI 2026 art. 59-I-A | ✅ confirmed |
| `AMO_SOLIDARITY_EMPLOYER` | 1.85 % | cnss.ma "Paiement des cotisations" (art. 114 of loi 65-00) | ✅ confirmed |
| `CNSS_PS_EMPLOYEE` (prestations sociales, includes IPE) | 4.48 % | secondary sites only. cnss.ma confirms that IPE 0.19 % is *included* but gives no total | ⚠️ NULL `[À VÉRIFIER]` |
| `CNSS_PS_EMPLOYER` (includes IPE 0.38 %) | 8.98 % | as above | ⚠️ NULL `[À VÉRIFIER]` |
| `CNSS_PS_CEILING_MONTH` | 6,000 DH | secondary sites only | ⚠️ NULL `[À VÉRIFIER]` |
| `AMO_EMPLOYEE` | 2.26 % | the cnss.ma FAQ shows in search results ("2,26 % répartie…") but the page would not load | ⚠️ NULL `[À VÉRIFIER]` |
| `AMO_EMPLOYER_BASE` | 2.26 % (+ 1.85 % solidarity = 4.11 %) | as above | ⚠️ NULL `[À VÉRIFIER]` |
| `FAMILY_ALLOWANCE_EMPLOYER` (prestations familiales) | 6.40 %, no ceiling | the cnss.ma FAQ shows in search results; page not readable | ⚠️ NULL `[À VÉRIFIER]` |
| `TRAINING_TAX_EMPLOYER` (TFP) | 1.60 % | secondary sites (TFP created by décret 2-73-633, cited on cnss.ma; rate not stated there) | ⚠️ NULL `[À VÉRIFIER]` |
| `SENIORITY_BRACKETS` | 2 y: 5 % · 5 y: 10 % · 12 y: 15 % · 20 y: 20 % · 25 y: 25 % | Code du travail **art. 350** (official text not yet read) | ⚠️ NULL `[À VÉRIFIER]` |
| `SMIG_HOURLY` | 17.92 DH/h | décret n° 2-25-983 (BO n° 7469, 29 Dec 2025), per secondary sites only | ⚠️ NULL `[À VÉRIFIER]` (reference only, used for a warning) |
| `LEGAL_HOURS_MONTH` | 191 h | Code du travail art. 184 (2,288 h/year), official text not read | ⚠️ NULL `[À VÉRIFIER]` |
| `OVERTIME_RATES` | +25 % / +50 % / +100 % | Code du travail art. 201, official text not read | ⚠️ NULL `[À VÉRIFIER]` |

> **Discrepancy found in existing code:** the brief remembered 500 DH. The current code on main uses **600 DH**, which is correct for 2026 (art. 74-I as amended by LF 2026). The 500 DH figure was the 2025 value.

**Consequence.** The engine **refuses to calculate** a month if a parameter it needs is NULL, and the error lists the missing codes. To demo December 2026, the CNSS/AMO/AF/TFP rates, the ceiling and the seniority brackets must be confirmed before that. In Step 2 I will:
1. try the décrets in the Bulletin officiel (sgg.gov.ma) and the Code du travail on an official site, and
2. ask you or your accountant for the official CNSS rate sheet if I still cannot read it.

**[DÉCISION Q1]**

---

## 3. Proposed model changes (additive migrations only)

`V58__payroll_engine.sql`. The number will be checked at merge time, because `bento-api-agent` may also add V58.

### 3.1 Parameters (global, the same for every organisation)

```sql
payroll_parameter (
  id UUID PK, code VARCHAR(60), value NUMERIC(19,6) NULL,     -- NULL = [À VÉRIFIER]
  unit VARCHAR(10),                                           -- RATE | MAD | HOURS | YEARS
  effective_from DATE NOT NULL, effective_to DATE NULL,
  source_ref VARCHAR(300) NOT NULL,                           -- e.g. 'CGI 2026 art. 59-I-A'
  source_url VARCHAR(500), status VARCHAR(12) NOT NULL,       -- CONFIRMED | A_VERIFIER
  notes VARCHAR(1000), created_at ...,
  UNIQUE (code, effective_from)
)
payroll_scale (                                               -- IR brackets, seniority brackets, overtime
  id UUID PK, scale VARCHAR(30),                              -- IR_ANNUAL | SENIORITY | OVERTIME
  effective_from DATE, effective_to DATE NULL, position INT,
  lower_bound NUMERIC(19,2), upper_bound NUMERIC(19,2) NULL, rate NUMERIC(9,6) NULL,
  source_ref, source_url, status, notes
)
```

- The value used is the row where `effective_from ≤ the period's last day < effective_to`.
- The run stores a **snapshot** (JSONB) of every value it used, so a later change of the data does not alter a validated payslip.
- Values are changed **only by a new migration**, not by tenants.
- Seed: `V59__payroll_parameters_2026.sql` (§2), `effective_from = 2026-01-01`.

### 3.2 Employee

Existing columns are reused: `cin`, `cnss_number`, `hire_date`, `exit_date`, `job_title`, `monthly_gross` (= **base salary**), `dependents`, `contract_type`.

Additions:
- `employee.marital_status VARCHAR(10) NULL`: SINGLE / MARRIED / DIVORCED / WIDOWED. It is printed on the payslip. It does not drive the IR by itself: the IR uses `dependents`, which by art. 74-II counts spouse + children.
- `employee.seniority_date DATE NULL`: the date seniority runs from, when it differs from the hire date (staff transferred with their seniority). NULL means `hire_date`.
- New table `employee_allowance`: recurring items, one row each.
  - Columns: `employee_id`, `label`, `amount`, `taxable BOOL`, `cnss_subject BOOL`, `position`, soft delete.
  - Examples: prime de transport (non-taxable, not CNSS), prime de responsabilité (taxable, CNSS).
- `dependents` keeps its `CHECK (0..6)`, which is not touched. Art. 74 caps the deduction at 6 people, so "6 or more" is stored as 6. The UI says so, and a unit test feeds 8 dependants to the pure calculator to prove the 3,600 cap.

### 3.3 Organisation

New table `payroll_settings`, keyed by `organization_id`:
- `mode` VARCHAR(12): MANUAL (default) or CALCULATED.
- `default_payment_day` INT NULL.
- `updated_at`, `updated_by`.

Default MANUAL means every existing organisation keeps today's behaviour.

The employer identity on the payslip (legal name, address, CNSS number) comes from the existing `invoice_template` (`legal_name`, `address`, `cnss`), so nothing is duplicated.

### 3.4 Calculated runs and payslips

```
payroll_calc_run (
  id, organization_id, period CHAR(7), status VARCHAR(10),    -- DRAFT | VALIDATED
  payment_date DATE, parameters_snapshot JSONB,
  payroll_run_id UUID NULL REFERENCES payroll_run(id),        -- set on validation
  calculated_at, validated_at, validated_by, created_*, updated_*, version, deleted_at,
  UNIQUE (organization_id, period) WHERE deleted_at IS NULL
)
payslip (
  id, organization_id, calc_run_id, employee_id,
  -- snapshot of the employee at calculation time (printed on the PDF)
  employee_name, cin, cnss_number, job_title, marital_status, dependents, hire_date,
  contract_type, cost_center_id, base_salary,
  days_worked, days_in_month, seniority_years, seniority_rate,
  gross, gross_taxable, gross_cnss, cnss_employee, amo_employee, pro_expenses,
  net_taxable, ir_before_family, family_deduction, ir, non_taxable_allowances,
  advances, net_pay, cnss_employer, amo_employer, family_allowance, training_tax,
  employer_total, warnings VARCHAR(1000)
)
payslip_line (                                                -- every step, in order: the audit trail
  id, payslip_id, position, code, label_fr,
  section VARCHAR(12),                                        -- GAIN | DEDUCTION | EMPLOYER | INFO
  base NUMERIC(19,2) NULL, rate NUMERIC(9,6) NULL, quantity NUMERIC(9,2) NULL,
  amount NUMERIC(19,2), parameter_code VARCHAR(60) NULL       -- which parameter row was used
)
payslip_item (                                                -- one-off inputs for the month
  id, calc_run_id, employee_id,
  kind VARCHAR(24),                       -- BONUS_TAXABLE | BONUS_NON_TAXABLE | OVERTIME_25 | OVERTIME_50
                                          -- | OVERTIME_100 | UNPAID_LEAVE_DAYS | ADVANCE
  label, quantity NUMERIC(9,2) NULL, amount NUMERIC(19,2) NULL
)
```

`payroll_run`, `payroll_run_allocation` and `employee` (apart from the 2 added columns) are **untouched**.

---

## 4. Calculation pipeline (per employee, per month)

The calculation is pure and has no database access: `PayrollEngine.payslip(EmployeeSnapshot, items, Parameters, YearMonth)`. Every step adds a `payslip_line`.

1. **Presence.** Days employed = from max(hire, 1st of the month) to min(exit, last day of the month).
   - An employee with no day employed in the month gets no payslip.
   - **[DÉCISION Q3]** Proration basis: calendar days (today's code), 26 working days, or 30 days.
2. **Base salary earned** = base × days employed ÷ days basis − unpaid leave (base ÷ days basis × days of leave).
3. **Seniority bonus** = seniority rate × (base earned + taxable recurring allowances, **[À VÉRIFIER]** against art. 350) for completed years at the period's last day.
   - Brackets: 2/5/12/20/25 years → 5/10/15/20/25 %.
4. **Overtime** = hours × (base ÷ legal hours) × (1 + majoration) for each overtime kind.
5. **Taxable allowances**: recurring (taxable) + one-off taxable bonuses.
6. **Gross** = 2 + 3 + 4 + 5 (taxable, CNSS-subject gross).
   - Separately: **gross CNSS** = gross + CNSS-subject non-taxable items (none by default).
7. **CNSS employee** = min(gross CNSS, ceiling) × 4.48 %.
8. **AMO employee** = gross CNSS × 2.26 % (no ceiling).
9. **Professional expenses**:
   - rate = 35 % if gross × 12 ≤ 78,000, else 25 %;
   - amount = min(gross × rate, 35,000 ÷ 12).
   - The base excludes benefits in kind (art. 59-I). Bento has no benefits in kind in phase 1.
10. **Net taxable** = gross − professional expenses − CNSS employee − AMO employee, floored at 0. Deductions per art. 59-I, II (pension: CNSS long-term) and III (short-term, AMO).
11. **IR before family** = annual scale(net taxable × 12) ÷ 12.
12. **Family deduction** = min(dependants, 6) × 600 ÷ 12, at most the IR before family.
13. **IR** = 11 − 12, floored at 0.
14. **Net pay** = gross − CNSS − AMO − IR + non-taxable allowances − advances.
    - The calculation is refused if the net pay is negative. The message names the employee.
15. **Employer**:
    - CNSS = min(gross CNSS, ceiling) × 8.98 %;
    - AMO = gross CNSS × 4.11 % (2.26 + 1.85);
    - family allowance = gross CNSS × 6.40 %;
    - training tax = gross CNSS × 1.60 %.
16. **Warnings** are stored on the payslip and do not block:
    - prorated base below the SMIG;
    - ANAPEC / INTERN contracts (possible exemptions, kept from today's `CHECK_EXEMPTION`);
    - missing CIN or CNSS number.

### Rounding (to be confirmed by the accountant)

- Every line amount is rounded to **0.01 MAD, half-up**, at the step where it appears. Later steps use the rounded figures, so each payslip line can be re-checked by hand.
- **CGI art. 167** says the sums that serve as the tax base are rounded *à la dizaine de dirhams supérieure*, and each payment to the Trésor *au dirham supérieur*. Most Moroccan payroll practice does not round each payslip this way. **[DÉCISION Q4]** Should the net taxable base be rounded up to the next 10 DH and the IR to the next dirham on each payslip, or should we keep centime precision as today's code does?
- The rule chosen will be in the parameters (`IR_BASE_ROUNDING`) so it can change without code.

---

## 5. Payroll run workflow and the journal entry

- **Calculate the month** (`CALCULATED` mode) creates a `payroll_calc_run` in DRAFT with one payslip per employee employed that month.
- **Add one-off items** (bonus, overtime hours, unpaid leave days, advance), then **Recalculate**. Recalculation re-reads the employees and the parameters and keeps the items.
- **Validate**, in one transaction:
  1. The run is locked (status VALIDATED; payslips and items are read-only).
  2. The totals and the cost-centre split (same rule as today's `allocations()`) are given to the **existing `PayrollRunService.save()`**, which posts the **same entry** as today:
     - `gross_salaries` = Σ gross + Σ non-taxable allowances → 6171;
     - `employer_social` = Σ employer CNSS + AMO + AF + TFP → 6174 and 4441;
     - `employee_social` = Σ CNSS + AMO employee → 4441;
     - `income_tax` = Σ IR → 4452;
     - `other_deductions` = Σ advances → 4432;
     - net → 4432.
  3. `payroll_calc_run.payroll_run_id` is set.
  4. Because a `payroll_run` now exists, `payrollActive` is true and bank clearing on 4432 / 4441 / 4452 works **unchanged**.
- **Advances.** The advance paid during the month leaves the bank as `SALARIES` and goes to 4432 (today's rule). The run credits 4432 with net + advances, so 4432 clears to zero once the net is paid. Nothing changes in the clearing.
- **Reopen** (undo a validation): calls the existing `delete()`, which reverses the entry and is refused when the ledger period is locked, then puts the run back to DRAFT. **[DÉCISION Q5]** Keep it, or make validation final?
- **Guard (the only change to existing code paths).** `PayrollRunService.save()` and `delete()` refuse a `payroll_run` linked to a VALIDATED calculated run, so the manual form cannot change a calculated month behind its payslips. The entry structure is not changed.
- One month = one `payroll_run`. That uniqueness is already enforced, so a manual and a calculated run can never both post the same month.

---

## 6. API changes (all additive, under `LEDGER_READ` / `LEDGER_WRITE` like today)

| Method | Path | Purpose |
|---|---|---|
| GET / PUT | `/payroll-settings` | `{mode, defaultPaymentDay}` |
| GET | `/payroll-parameters?date=YYYY-MM-DD` | Read-only: every value in force, with source and status |
| GET / POST / PUT | `/employees…` | DTO gains optional `maritalStatus`, `seniorityDate`, `allowances[]`. Old clients that omit them keep working: null means unchanged. |
| GET | `/payroll-calcs?year=` | Calculated runs with status and totals |
| POST | `/payroll-calcs` `{period, paymentDate}` | Calculate the month (DRAFT) |
| GET | `/payroll-calcs/{id}` | Run + payslips + lines + items |
| PUT | `/payroll-calcs/{id}/items` | Replace the one-off items (list) |
| POST | `/payroll-calcs/{id}/recalculate` | |
| POST | `/payroll-calcs/{id}/validate` | Lock + post the entry; returns the run with `payrollRunId`, `entryId` |
| POST | `/payroll-calcs/{id}/reopen` | Only if Q5 = keep |
| DELETE | `/payroll-calcs/{id}` | DRAFT only |
| GET | `/payroll-calcs/{id}/payslips/{payslipId}/pdf` | One bulletin de paie |
| GET | `/payroll-calcs/{id}/payslips.zip` | All the month's PDFs (`java.util.zip`, no dependency) |

`GET /payroll-runs/compute` keeps its URL and JSON shape. **[DÉCISION Q6]** Should it delegate to the new engine (the cash plan and the MCP tools then get seniority and allowances, and read the parameter table), or stay as it is in phase 1? I recommend delegating: one calculator, with a test proving identical output for employees without seniority or allowances.

---

## 7. UI changes (`bento-crm-next`)

- **Payroll → Settings** (owner/admin): a mode switch, *Saisir les totaux du prestataire* vs *Calculer la paie dans Bento*, with an explanation. It does not hide or change past runs.
- **Employees form**:
  - new fields: marital status and seniority date;
  - the dependants hint reads "conjoint + enfants à charge, 6 max";
  - a **recurring allowances** editor (label, amount, taxable, CNSS);
  - CIN and CNSS number are flagged when missing in calculated mode.
- **Runs tab** in `CALCULATED` mode:
  - a list of months with a status chip (Brouillon / Validé) and the totals;
  - **Calculer le mois** (period + payment date);
  - a run detail table, one row per employee: gross, CNSS+AMO, IR, net, employer cost, warnings;
  - a drawer for one-off items;
  - **Recalculer**, then **Valider** (confirm dialog: "locks the payslips and posts the payroll entry"), with a link to the posted entry;
  - downloads: **PDF** per employee and **ZIP** for the month.
  - In `MANUAL` mode the tab is exactly as today.
- **Payslip view**: every `payslip_line` with base, rate and amount, in the PDF's order.
- **Parameters** (read-only): values in force, source, and an `[À VÉRIFIER]` badge.
- Everything is translated via `scripts/i18n-nx.py` (FR/EN; AR if the file carries AR). Signals, Tailwind v4, and the page kit already used by `payroll.component.ts`.

---

## 8. Payslip PDF

Content (French), per Code du travail **art. 370** and the arrêté fixing the payslip mentions. The exact arrêté reference is **[À VÉRIFIER]**; the content follows the brief:

- **Employer:** legal name, address, CNSS affiliation number (from `invoice_template`).
- **Employee:** name, CIN, CNSS number, job, hire date, marital status, dependants, period, days worked.
- **Gains:** base, seniority (years, rate), overtime (hours, rate), each allowance and bonus, gross.
- **Deductions** with base and rate: CNSS, AMO, professional expenses (shown as information), net taxable, IR (before and after family deduction), advances, non-taxable allowances.
- **Totals:** net pay, payment date and method.
- **Employer contributions** (information): CNSS, AMO, AF, TFP.
- Footer: "Bulletin établi par Bento — conservez-le sans limitation de durée."

**PDF library — proposing 2 options (you choose; no dependency is added without your OK):**

| | Option A — **OpenPDF 2.0.3** (already in `pom.xml`) | Option B — **OpenHTMLtoPDF** (`openhtmltopdf-pdfbox`) |
|---|---|---|
| New dependency | **None**. Invoices and orders already use it (`PdfDocumentService`). | Yes (+ Apache PDFBox). |
| Layout | Java tables, the same code style as invoices | HTML/CSS template, easier to restyle |
| Risk | Lowest | New library, larger build, licence check (LGPL) |
| **Recommendation** | ✅ **A** | |

---

## 9. Test plan

Back-end tests use JUnit 5, like the existing `PayrollCalculatorTest` / `PayrollTest`. They run in Docker Maven against a copy of the worktree.

**Unit (pure engine, one test class per step):**
- presence and proration: full month, hire on the 15th, exit on the 10th, hire and exit in the same month;
- seniority: 1 y 11 m (0 %), exactly 2 y, 5 y, 12 y, 20 y, 25 y, 30 y;
- overtime 25 / 50 / 100 %;
- unpaid leave days;
- CNSS below the ceiling (5,000), at it (6,000) and above it (15,000);
- AMO with no ceiling;
- professional expenses: 35 % branch, 25 % branch, the cap reached (gross 20,000);
- IR: exempt bracket (net taxable ≤ 3,333.33), each bracket boundary, top bracket;
- family deduction: 0, 1, 6 and 8 dependants (capped at 3,600/year), and deduction > IR (IR floored at 0);
- non-taxable allowance and advances in the net; negative net refused;
- rounding at each line;
- a NULL parameter refuses the calculation with its code;
- parameter selection by effective date (2025 vs 2026 family deduction: 500 vs 600).

**Golden tests (≥ 5 full examples)**, written out line by line in `PAYROLL_TEST_CASES.md`, marked `[À VALIDER PAR L'EXPERT-COMPTABLE]`:
1. SMIG-level employee, single, 0 dependants (IR-exempt).
2. 8,000 DH, married, 2 children, 3 years' seniority (above the CNSS ceiling).
3. 25,000 DH executive, 6+ dependants, 13 years' seniority, transport allowance (expenses cap, 37 %).
4. Hire on 16 Dec 2026 (partial month) with overtime hours.
5. 12,000 DH with a taxable bonus, 2 unpaid leave days and a 1,500 DH advance.

**Integration (Testcontainers Postgres):**
- calculate → items → recalculate → validate posts an entry that **balances** and uses **exactly 6171, 6174, 4441, 4452, 4432** with the same line structure as a manual run with the same totals (regression);
- a validated run cannot be edited through `/payroll-runs`;
- reopen reverses it;
- bank clearing to 4432 / 4441 / 4452 still happens after validation;
- MANUAL mode: all existing `PayrollTest` tests pass unchanged;
- the PDF opens and contains the mandatory mentions (text extraction), and the ZIP has one file per payslip.

**Front end:** typecheck, build and `npm test`, with specs for the service and the run detail component.

**Manual check on the local demo org "Atlas Test":** run December 2026, calculate, validate, download, and take screenshots of the run, one PDF and the journal entry.

---

## 10. Migration plan

- `V58__payroll_engine.sql`: new tables + 2 new nullable columns on `employee` + `payroll_settings`. No `ALTER`/`DROP` of existing columns or constraints.
- `V59__payroll_parameters_2026.sql`: the §2 seed, NULLs marked `A_VERIFIER`.
- Applied **only** to the local Docker database `crm_main_test` (container `bento-local-postgres`), by restarting `bento-local-backend` from this branch's build.
- If `bento-api-agent` merges its own V58 first, I renumber before any merge (as was done for V53–V55).
- Rollback on local: the tables are new, so dropping them restores the previous state. Existing data is never rewritten.

---

## 11. Phase 2 (out of scope, not built)

- CNSS electronic declaration export (DAMANCOM / BDS).
- Annual IR statement (état 9421) and annual IR regularisation.
- Leave accrual (congés payés) and leave pay.
- Multi-company payroll.
- Also deferred: CIMR / supplementary pension, benefits in kind, special professional-expense categories (art. 59-I-B/C), ANAPEC/IDMAJ exemptions as rules (phase 1 only warns), exempt allowances' legal caps enforced automatically (phase 1: the user marks each allowance taxable or not), and payslip e-mailing.

---

## 12. Decisions needed before Step 2

1. **Q1, unconfirmed rates.** Can you or your accountant send the official CNSS rate sheet (or the décrets) for prestations sociales + ceiling, AMO, AF and TFP, and confirm Code du travail art. 350 / 184 / 201? Until then those parameters stay NULL and the engine refuses to calculate, which would block the December 2026 demo.
2. **Q2, PDF library.** Option A (OpenPDF, already present, no new dependency) or B?
3. **Q3, proration basis** for a partial month and unpaid leave: calendar days (as today), 26 working days, or 30 days?
4. **Q4, IR rounding.** Centime precision, or art. 167 rounding (base to the next 10 DH, IR to the next dirham)?
5. **Q5, reopen** a validated run (reverses the entry when the period is not locked): yes or no?
6. **Q6.** Should `/payroll-runs/compute` (cash plan, MCP tools) delegate to the new engine?
7. **Q7, guard.** OK to add the guard in `PayrollRunService` that refuses editing or deleting a manual run linked to a validated calculated run? It does not change the entry or the clearing.

Sources read: [CGI 2026 (DGI)](https://www.tax.gov.ma/wps/wcm/connect/08712531-1e81-4e28-a38b-2bd9edf8e09e/CGI+2026+FR.pdf?MOD=AJPERES) · [Note circulaire 737, LF 2026](https://www.finances.gov.ma/Publication/dgi/2026/NC737LF2026.pdf) · [CNSS, Paiement des cotisations](https://www.cnss.ma/fr/employeur/affilie/demarches-et-procedures/paiement-des-cotisations)
