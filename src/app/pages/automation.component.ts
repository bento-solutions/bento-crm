import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, signal, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CrmStateService, AutomationRuleGroup, AutomationAction, AutomationExecutionLog, TRIGGER_FIELD_MAP, FieldDescriptor, ConditionOperator, AutomationTrigger, AutomationActionType } from '../services/crm-state.service';
import { AutomationRulesService, AutomationRule } from '../services/domains/automation-rules.service';
import { DataStatusBannerComponent } from '../shared/data-status-banner.component';
import { errorMessage } from '../shared/error-message.util';
import { ConfirmService } from '../shared/ui/confirm.service';
import { ToastService } from '../services/toast.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { PageComponent } from '../kit/page.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { DrawerComponent } from '../kit/drawer.component';
import { ToggleComponent } from '../kit/toggle.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { integer } from '../kit/money';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

const RULE_TEMPLATES: Omit<AutomationRule, 'id'>[] = [
  {
    name: 'High-Value Deal Alert',
    description: 'When a deal exceeding 50,000 MAD is created, notify the manager.',
    isActive: true,
    trigger: 'DealCreated',
    priority: 2,
    stopOnMatch: false,
    conflictStrategy: 'all-execute',
    version: 1,
    isTemplate: true,
    conditionGroups: [
      {
        id: 'temp-grp-1',
        logicalOperator: 'AND',
        conditions: [{ fieldKey: 'amount', operator: 'greaterThan', value: 50000 }]
      }
    ],
    actions: [
      {
        id: 'temp-act-1',
        type: 'NotifyManager',
        params: {
          assignee: 'Achraf (Manager)',
          taskTitle: 'High-Value Deal Created',
          taskDescription: 'Review the high-value deal and verify client details.',
          taskTeam: 'Sales'
        }
      }
    ]
  },
  {
    name: 'New Lead Auto-Assign',
    description: 'Auto-assign new leads from MedCare to salesperson Youssef El Alami.',
    isActive: true,
    trigger: 'LeadCreated',
    priority: 1,
    stopOnMatch: true,
    conflictStrategy: 'first-wins',
    version: 1,
    isTemplate: true,
    conditionGroups: [
      {
        id: 'temp-grp-1',
        logicalOperator: 'AND',
        conditions: [{ fieldKey: 'companyName', operator: 'contains', value: 'MedCare' }]
      }
    ],
    actions: [
      {
        id: 'temp-act-1',
        type: 'AssignSalesperson',
        params: { assignee: 'Youssef El Alami' }
      }
    ]
  },
  {
    name: 'Stale Deal Follow-up',
    description: 'When a deal is in Proposal Sent stage, set a follow-up task.',
    isActive: true,
    trigger: 'DealUpdated',
    priority: 3,
    stopOnMatch: false,
    conflictStrategy: 'all-execute',
    version: 1,
    isTemplate: true,
    conditionGroups: [
      {
        id: 'temp-grp-1',
        logicalOperator: 'AND',
        conditions: [{ fieldKey: 'stage', operator: 'equals', value: 'Proposal sent' }]
      }
    ],
    actions: [
      {
        id: 'temp-act-1',
        type: 'CreateFollowUpTask',
        params: {
          taskTitle: 'Stale Deal Follow-up',
          taskDescription: 'Deal has been in Proposal Sent stage. Follow up with client regarding feedback.',
          taskTeam: 'Sales'
        }
      }
    ]
  },
  {
    name: 'Support Escalation',
    description: 'When a critical support ticket is created, notify support team.',
    isActive: true,
    trigger: 'TicketCreated',
    priority: 1,
    stopOnMatch: true,
    conflictStrategy: 'first-wins',
    version: 1,
    isTemplate: true,
    conditionGroups: [
      {
        id: 'temp-grp-1',
        logicalOperator: 'AND',
        conditions: [{ fieldKey: 'priority', operator: 'equals', value: 'High' }]
      }
    ],
    actions: [
      {
        id: 'temp-act-1',
        type: 'NotifyManager',
        params: {
          assignee: 'Khadija (Ops Manager)',
          taskTitle: 'Critical Ticket Alert',
          taskDescription: 'A high-priority ticket was created. Immediate action required.',
          taskTeam: 'Support'
        }
      }
    ]
  }
];

type Tab = 'rules' | 'templates' | 'logs';
type RuleTemplate = Omit<AutomationRule, 'id'>;

/** The pre-built templates' names and descriptions, translated (keys carried from bento-crm). */
const TEMPLATE_KEYS: Record<string, { name: string; description: string }> = {
  'High-Value Deal Alert': { name: 'automation.highValueAlert', description: 'automation.highValueDesc' },
  'New Lead Auto-Assign': { name: 'automation.newLeadAutoAssign', description: 'automation.newLeadDesc' },
  'Stale Deal Follow-up': { name: 'automation.staleDealFollowUp', description: 'automation.staleDealDesc' },
  'Support Escalation': { name: 'automation.supportEscalation', description: 'automation.supportEscalationDesc' },
};

/**
 * Automation: rules that assign, notify and update records automatically, the pre-built templates,
 * the execution log, the visual rule builder and the test sandbox. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-automation',
  imports: [TrashButtonComponent, FormsModule, TranslatePipe, DataStatusBannerComponent, PageComponent, SegmentedComponent, KpiCardComponent, DrawerComponent, ToggleComponent, IconComponent, EmptyStateComponent, PaginatorComponent],
  template: `
    <app-page [label]="'nx.aum.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="state.automationRulesLoading()"
      [action]="canCreate() ? ('nx.aum.createRule' | translate) : ''" (act)="openNewBuilder()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.aum.subtitle' | translate }}</p>

      <div class="hscroll mb-2 flex gap-1.5">
        <button type="button" class="btn btn-white btn-sm" (click)="openSandbox()"><app-icon name="science" [size]="16" />{{ 'nx.aum.testSandbox' | translate }}</button>
      </div>

      @if (state.automationRulesLoading()) {
        <app-data-status-banner [loading]="true" [variant]="'rows'" [columns]="5" [rows]="8" />
      } @else {
        <div class="mb-2 grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
          <app-kpi-card [value]="count(kpis().activeRules)" [label]="('nx.aum.kpi.activeRules' | translate) + ' · ' + ('nx.aum.kpi.rulesActive' | translate)" />
          <app-kpi-card [value]="count(kpis().totalExecutions)" [label]="('nx.aum.kpi.totalExecutions' | translate) + ' · ' + ('nx.aum.kpi.runsTotal' | translate)" />
          <app-kpi-card [value]="kpis().timeSavedHours" [label]="('nx.aum.kpi.timeSaved' | translate) + ' · ' + ('nx.aum.kpi.hoursSaved' | translate)" />
          <app-kpi-card [value]="lastRun()" [label]="('nx.aum.kpi.lastRun' | translate) + ' · ' + ('nx.aum.kpi.lastRunHint' | translate)" />
        </div>

        <div class="flex items-center gap-2">
          <div class="hscroll min-w-0 flex-1">
            <app-segmented class="min-w-[420px] min-[768px]:max-w-[560px]" [options]="segments()" [value]="activeTab()" (valueChange)="pickTab($event)" />
          </div>
          <app-trash-button type="automationRules" (restored)="trashRestored()" />
        </div>

        <div class="mt-2 grid gap-2">
          <!-- Rules -->
          @if (activeTab() === 'rules') {
            <section class="card px-3 py-4">
              @if (state.automationRules().length === 0) {
                <app-empty-state icon="auto_mode" [title]="'nx.aum.rules.emptyTitle' | translate" [text]="'nx.aum.rules.emptyText' | translate">
                  <button type="button" class="btn btn-white btn-sm" (click)="activeTab.set('templates')">{{ 'nx.aum.browseTemplates' | translate }}</button>
                  @if (canCreate()) {
                    <button type="button" class="btn btn-black btn-sm" (click)="openNewBuilder()">{{ 'nx.aum.createRule' | translate }}</button>
                  }
                </app-empty-state>
              } @else {
                <div class="hscroll">
                  <table class="ptable min-w-[760px]">
                    <thead><tr>
                      <th>{{ 'nx.aum.col.rule' | translate }}</th>
                      <th>{{ 'nx.aum.col.trigger' | translate }}</th>
                      <th class="text-center">{{ 'nx.aum.col.priority' | translate }}</th>
                      <th class="text-end">{{ 'nx.aum.col.runs' | translate }}</th>
                      <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                    </tr></thead>
                    <tbody>
                      @for (rule of paginatedRules(); track rule.id) {
                        <tr>
                          <td class="min-w-[280px]">
                            <div class="flex items-start gap-3">
                              <app-toggle class="mt-0.5 flex-none" [checked]="rule.isActive" (checkedChange)="toggleActive(rule.id)" [disabled]="!canWrite()"
                                [label]="(rule.isActive ? 'nx.aum.disableRule' : 'nx.aum.enableRule') | translate: { name: rule.name }" />
                              <div class="min-w-0">
                                <div class="flex flex-wrap items-center gap-2 font-medium">
                                  {{ rule.name }}
                                  @if (rule.stopOnMatch) { <span class="chip chip-neutral">{{ 'nx.aum.stopOnMatch' | translate }}</span> }
                                </div>
                                @if (rule.description) { <p class="mt-1 max-w-[520px] text-[12px] text-secondary">{{ rule.description }}</p> }
                              </div>
                            </div>
                          </td>
                          <td><span class="chip chip-neutral"><app-icon name="bolt" [size]="14" />{{ ('nx.aum.trigger.' + rule.trigger) | translate }}</span></td>
                          <td class="text-center"><span class="chip num" [class]="(rule.priority || 0) > 2 ? 'chip-neutral' : 'chip-axis'">P{{ rule.priority || 0 }}</span></td>
                          <td class="t-num">{{ rule.executionCount || 0 }}</td>
                          <td class="text-end">
                            <div class="flex items-center justify-end gap-1">
                              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openSandbox(rule.id)" [title]="'nx.aum.simulate' | translate" [attr.aria-label]="'nx.aum.simulate' | translate"><app-icon name="science" [size]="16" /></button>
                              @if (canCreate()) {
                                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="duplicateRule(rule)" [title]="'nx.aum.duplicateRule' | translate" [attr.aria-label]="'nx.aum.duplicateRule' | translate"><app-icon name="content_copy" [size]="16" /></button>
                              }
                              @if (canWrite()) {
                                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="editRule(rule)" [title]="'nx.aum.editRule' | translate" [attr.aria-label]="'nx.aum.editRule' | translate"><app-icon name="edit" [size]="16" /></button>
                              }
                              @if (canDelete()) {
                                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="deleteRule(rule.id)" [title]="'nx.aum.deleteRule' | translate" [attr.aria-label]="'nx.aum.deleteRule' | translate"><app-icon name="delete" [size]="16" /></button>
                              }
                            </div>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                @if (state.automationRules().length > 0) {
                  <app-paginator [total]="automationRulesService.allAutomationRules().length" [sizes]="pageSizes"
                    [page]="rulesPage() - 1" (pageChange)="rulesPage.set($event + 1)" [size]="rulesPageSize()" (sizeChange)="rulesPageSize.set($event)" />
                }
              }
            </section>
          }

          <!-- Templates -->
          @if (activeTab() === 'templates') {
            <div class="grid grid-cols-1 gap-2 min-[768px]:grid-cols-2">
              @for (tpl of templates; track tpl.name) {
                <section class="card flex flex-col justify-between px-5 py-4">
                  <div>
                    <div class="mb-3 flex items-center justify-between gap-2">
                      <span class="chip chip-neutral"><app-icon name="bolt" [size]="14" />{{ ('nx.aum.trigger.' + tpl.trigger) | translate }}</span>
                      <span class="text-[11px] font-medium uppercase tracking-[.08em] text-faint">{{ 'nx.aum.template' | translate }}</span>
                    </div>
                    <h3 class="card-title">{{ templateName(tpl) }}</h3>
                    <p class="card-desc mt-1">{{ templateDescription(tpl) }}</p>

                    <div class="tile-white mt-3 grid gap-2 px-3 py-3 text-[12px]">
                      <div class="flex items-start gap-2">
                        <span class="w-12 flex-none font-semibold text-secondary">{{ 'nx.aum.if' | translate }}</span>
                        <div>
                          @for (grp of tpl.conditionGroups; track $index; let last = $last) {
                            <span>(@for (cond of grp.conditions; track $index; let isLast = $last) {<span>{{ fieldLabel(cond.fieldKey) }} {{ operatorLabel(cond.operator) | translate }} "{{ cond.value }}"{{ !isLast ? ' ' + ('nx.aum.and' | translate) + ' ' : '' }}</span>}){{ !last ? ' ' + ('nx.aum.or' | translate) + ' ' : '' }}</span>
                          }
                        </div>
                      </div>
                      <div class="flex items-start gap-2 border-t border-line pt-2">
                        <span class="w-12 flex-none font-semibold text-secondary">{{ 'nx.aum.then' | translate }}</span>
                        <div class="grid gap-1">
                          @for (action of tpl.actions; track $index) {
                            <div class="flex items-center gap-1.5"><app-icon name="subdirectory_arrow_right" [size]="14" class="rtl:-scale-x-100" /><span>{{ actionLabel(action.type) | translate }}</span></div>
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                  @if (canCreate()) {
                    <div class="mt-4 flex justify-end">
                      <button type="button" class="btn btn-black btn-sm" (click)="cloneTemplate(tpl)"><app-icon name="content_copy" [size]="16" />{{ 'nx.aum.cloneCustomize' | translate }}</button>
                    </div>
                  }
                </section>
              }
            </div>
          }

          <!-- Execution logs -->
          @if (activeTab() === 'logs') {
            <section class="card px-3 py-4">
              @if (state.automationExecutions().length === 0) {
                <app-empty-state icon="history" [title]="'nx.aum.logs.emptyTitle' | translate" [text]="'nx.aum.logs.emptyText' | translate" />
              } @else {
                <div class="hscroll">
                  <table class="ptable min-w-[760px]">
                    <thead><tr>
                      <th class="w-8"><span class="sr-only">{{ 'nx.aum.logs.details' | translate }}</span></th>
                      <th>{{ 'nx.aum.logs.rule' | translate }}</th>
                      <th>{{ 'nx.aum.logs.entity' | translate }}</th>
                      <th>{{ 'nx.aum.logs.executedAt' | translate }}</th>
                      <th class="text-center">{{ 'nx.col.status' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (log of state.automationExecutions(); track log.id) {
                        <tr>
                          <td>
                            <button type="button" class="btn btn-ghost btn-icon btn-sm w-8" (click)="toggleLogExpand(log.id)" [attr.aria-expanded]="expandedLogId() === log.id"
                              [attr.aria-label]="'nx.aum.logs.detailsOf' | translate: { name: log.ruleName }">
                              <app-icon name="chevron_right" [size]="18" class="transition-transform" [class]="expandedLogId() === log.id ? 'rotate-90' : 'rtl:-scale-x-100'" />
                            </button>
                          </td>
                          <td>
                            <div class="flex flex-wrap items-center gap-2 font-medium">
                              {{ log.ruleName }}
                              @if (log.dryRun) { <span class="chip chip-neutral">{{ 'nx.aum.dryRun' | translate }}</span> }
                            </div>
                            <span class="text-[11px] text-secondary">{{ 'nx.aum.logs.version' | translate: { version: log.ruleVersion, id: log.ruleId } }}</span>
                          </td>
                          <td>
                            <div class="font-medium">{{ log.entityLabel }}</div>
                            <span class="text-[12px] text-secondary">{{ 'nx.aum.logs.entityId' | translate: { type: entityLabel(log.entityType), id: log.entityId } }}</span>
                          </td>
                          <td class="t-muted num whitespace-nowrap">{{ log.executedAt }}</td>
                          <td class="text-center"><span class="chip" [class]="logBadge(log.status)">{{ ('nx.aum.logStatus.' + log.status) | translate }}</span></td>
                        </tr>
                        @if (expandedLogId() === log.id) {
                          <tr>
                            <td colspan="5">
                              <div class="grid grid-cols-1 gap-4 text-[13px] min-[768px]:grid-cols-2">
                                <div class="grid content-start gap-2">
                                  <h4 class="flex items-center gap-1.5 font-semibold"><app-icon name="fact_check" [size]="18" />{{ 'nx.aum.trace.conditions' | translate }}</h4>
                                  @for (grp of log.conditionsTrace; track grp.groupId; let idx = $index) {
                                    <div class="tile-white px-3 py-3">
                                      <div class="mb-2 flex items-center justify-between border-b border-line pb-2">
                                        <span class="text-[12px] font-semibold text-secondary">{{ 'nx.aum.groupN' | translate: { n: idx + 1 } }}</span>
                                        <span class="text-[12px] font-semibold" [class]="grp.passed ? 'text-conf-high' : 'text-danger'">{{ (grp.passed ? 'nx.aum.passed' : 'nx.aum.failed') | translate }}</span>
                                      </div>
                                      <div class="grid gap-2">
                                        @for (cond of grp.conditions; track cond.fieldKey) {
                                          <div class="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                            <div class="flex items-center gap-1">
                                              <app-icon [name]="cond.passed ? 'check' : 'close'" [size]="16" [class]="cond.passed ? 'text-conf-high' : 'text-danger'" />
                                              <span class="font-medium">{{ fieldLabel(cond.fieldKey) }}</span>
                                            </div>
                                            <div class="text-secondary">
                                              {{ 'nx.aum.expected' | translate }} <span class="chip chip-neutral font-mono" dir="ltr">{{ cond.expected }}</span> ·
                                              {{ 'nx.aum.actual' | translate }} <span class="chip chip-neutral font-mono" dir="ltr">{{ cond.actual || 'null' }}</span>
                                            </div>
                                          </div>
                                        }
                                      </div>
                                    </div>
                                  }
                                </div>
                                <div class="grid content-start gap-2">
                                  <h4 class="flex items-center gap-1.5 font-semibold"><app-icon name="play_circle" [size]="18" />{{ 'nx.aum.trace.actions' | translate }}</h4>
                                  @for (act of log.actionsExecuted; track act.actionId) {
                                    <div class="tile-white flex items-center justify-between gap-2 px-3 py-3">
                                      <div class="min-w-0">
                                        <span class="block text-[12px] font-semibold">{{ actionLabel(act.type) | translate }}</span>
                                        <span class="text-[11px] text-secondary">{{ 'nx.aum.actionId' | translate: { id: act.actionId } }}</span>
                                        @if (act.error) { <span class="mt-1 block break-words font-mono text-[11px] text-danger">{{ act.error }}</span> }
                                      </div>
                                      <span class="chip flex-none" [class]="act.status === 'ok' ? 'chip-pos' : 'chip-neg'">{{ (act.status === 'ok' ? 'nx.aum.success' : 'nx.aum.error') | translate }}</span>
                                    </div>
                                  }
                                  @if (log.actionsExecuted.length === 0) {
                                    <div class="tile-white px-3 py-4 text-center text-[12px] text-secondary">{{ 'nx.aum.noActionsRan' | translate }}</div>
                                  }
                                </div>
                              </div>
                            </td>
                          </tr>
                        }
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          }
        </div>
      }
      @if (state.automationRulesError()) {
        <app-data-status-banner class="mt-2" [error]="state.automationRulesError()" />
      }
    </app-page>

    <!-- Visual rule builder -->
    @if (isBuilderOpen()) {
      <app-drawer [open]="true" [title]="(editingRuleId() ? 'nx.aum.builder.editTitle' : 'nx.aum.builder.createTitle') | translate" [closeLabel]="'nx.common.close' | translate" (closed)="isBuilderOpen.set(false)">
        <ng-container head>
          <h2 class="card-title">{{ (editingRuleId() ? 'nx.aum.builder.editTitle' : 'nx.aum.builder.createTitle') | translate }}</h2>
        </ng-container>

        <div class="grid gap-3">
          <section class="card-white grid gap-3 p-4">
            <label class="block"><span class="field-label">{{ 'nx.aum.builder.name' | translate }}</span>
              <input type="text" class="field bg-surface" [(ngModel)]="ruleName" [placeholder]="'nx.aum.builder.namePh' | translate" /></label>
            <label class="block"><span class="field-label">{{ 'nx.col.description' | translate }}</span>
              <textarea class="field h-auto bg-surface py-2.5" rows="2" [(ngModel)]="ruleDescription" [placeholder]="'nx.aum.builder.descriptionPh' | translate"></textarea></label>
            <div class="grid grid-cols-2 gap-3">
              <label class="block"><span class="field-label">{{ 'nx.aum.col.trigger' | translate }}</span>
                <select class="field bg-surface" [(ngModel)]="ruleTrigger" (change)="resetBuilder()">
                  @for (t of triggers; track t) { <option [value]="t">{{ ('nx.aum.trigger.' + t) | translate }}</option> }
                </select></label>
              <label class="block"><span class="field-label">{{ 'nx.aum.col.priority' | translate }}</span>
                <select class="field bg-surface" [(ngModel)]="rulePriority">
                  @for (p of priorities; track p) { <option [ngValue]="p">{{ ('nx.aum.priority.' + p) | translate }}</option> }
                </select></label>
            </div>
          </section>

          <!-- Conflict / execution policy -->
          <section class="card-white grid gap-3 p-4">
            <div class="flex items-center gap-3">
              <app-toggle class="flex-none" [checked]="ruleStopOnMatch()" (checkedChange)="ruleStopOnMatch.set($event)" [label]="'nx.aum.builder.stopOnMatch' | translate" />
              <span class="text-[13px] font-medium" aria-hidden="true">{{ 'nx.aum.builder.stopOnMatch' | translate }}</span>
            </div>
            <label class="flex flex-wrap items-center gap-3"><span class="text-[12px] font-semibold text-secondary">{{ 'nx.aum.builder.conflict' | translate }}</span>
              <select class="field w-auto min-w-[220px] bg-surface" [(ngModel)]="ruleConflictStrategy">
                <option value="all-execute">{{ 'nx.aum.conflict.all-execute' | translate }}</option>
                <option value="first-wins">{{ 'nx.aum.conflict.first-wins' | translate }}</option>
              </select></label>
          </section>

          <!-- Conditions -->
          <section class="grid gap-2">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-[11px] font-medium uppercase tracking-[.08em] text-secondary">{{ 'nx.aum.builder.conditions' | translate }}</h3>
              <button type="button" class="btn btn-ghost btn-sm" (click)="addConditionGroup()"><app-icon name="add" [size]="16" />{{ 'nx.aum.builder.addGroup' | translate }}</button>
            </div>

            @for (grp of conditionGroups(); track grp.id; let gIdx = $index) {
              <div class="card-white grid gap-2 p-4">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] font-medium uppercase tracking-[.08em] text-secondary">{{ 'nx.aum.groupN' | translate: { n: gIdx + 1 } }}</span>
                  @if (conditionGroups().length > 1) {
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8" (click)="removeConditionGroup(gIdx)" [attr.aria-label]="'nx.aum.builder.removeGroup' | translate: { n: gIdx + 1 }"><app-icon name="delete" [size]="16" /></button>
                  }
                </div>
                @for (cond of grp.conditions; track $index; let cIdx = $index) {
                  <div class="flex flex-wrap items-center gap-2">
                    <select class="field min-w-[140px] flex-1 bg-surface" [(ngModel)]="cond.fieldKey" [attr.aria-label]="'nx.aum.builder.field' | translate">
                      @for (f of availableFields(); track f.key) { <option [value]="f.key">{{ fieldLabel(f.key, f.label) }}</option> }
                    </select>
                    <select class="field w-auto min-w-[150px] bg-surface" [(ngModel)]="cond.operator" [attr.aria-label]="'nx.aum.builder.operator' | translate">
                      @for (op of operators; track op.key) { <option [value]="op.key">{{ op.label | translate }}</option> }
                    </select>
                    @if (cond.operator !== 'isEmpty' && cond.operator !== 'isNotEmpty') {
                      <input type="text" class="field min-w-[120px] flex-1 bg-surface" [(ngModel)]="cond.value" [placeholder]="'nx.aum.builder.valuePh' | translate" [attr.aria-label]="'nx.aum.builder.value' | translate" />
                    }
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8" (click)="removeConditionFromGroup(gIdx, cIdx)" [attr.aria-label]="'nx.aum.builder.removeCondition' | translate"><app-icon name="close" [size]="16" /></button>
                  </div>
                }
                @if (grp.conditions.length === 0) {
                  <p class="text-[12px] italic text-secondary">{{ 'nx.aum.builder.noConditions' | translate }}</p>
                }
                <div><button type="button" class="btn btn-ghost btn-sm" (click)="addConditionToGroup(gIdx)"><app-icon name="add" [size]="14" />{{ 'nx.aum.builder.addCondition' | translate }}</button></div>
              </div>
              @if (gIdx < conditionGroups().length - 1) {
                <div class="flex justify-center"><span class="chip chip-neutral">{{ 'nx.aum.or' | translate }}</span></div>
              }
            }
          </section>

          <!-- Actions -->
          <section class="grid gap-2">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-[11px] font-medium uppercase tracking-[.08em] text-secondary">{{ 'nx.aum.builder.actions' | translate }}</h3>
              <button type="button" class="btn btn-ghost btn-sm" (click)="addAction()"><app-icon name="add" [size]="16" />{{ 'nx.aum.builder.addAction' | translate }}</button>
            </div>

            @for (act of ruleActions(); track act.id; let aIdx = $index) {
              <div class="card-white grid gap-3 p-4">
                <div class="flex items-center justify-between gap-2 border-b border-line pb-2">
                  <div class="flex min-w-0 items-center gap-2">
                    <span class="num grid size-6 flex-none place-items-center rounded-full bg-tile text-[12px] font-semibold">{{ aIdx + 1 }}</span>
                    <select class="field w-auto min-w-[200px] bg-surface" [(ngModel)]="act.type" [attr.aria-label]="'nx.aum.builder.actionType' | translate">
                      @for (at of actionTypes; track at.key) { <option [value]="at.key">{{ at.label | translate }}</option> }
                    </select>
                  </div>
                  <button type="button" class="btn btn-surface btn-icon btn-sm w-8" (click)="removeAction(aIdx)" [attr.aria-label]="'nx.aum.builder.removeAction' | translate: { n: aIdx + 1 }"><app-icon name="delete" [size]="16" /></button>
                </div>

                <div class="grid grid-cols-1 gap-3">
                  @if (act.type === 'AssignSalesperson' || act.type === 'NotifyManager') {
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.assignee' | translate }}</span>
                      <select class="field bg-surface" [(ngModel)]="act.params.assignee">
                        @for (a of assignees; track a.value) { <option [value]="a.value">{{ a.value }}{{ a.team ? ' · ' + (a.team | translate) : '' }}</option> }
                      </select></label>
                  }

                  @if (act.type === 'CreateFollowUpTask' || act.type === 'NotifyManager') {
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.taskTitle' | translate }}</span>
                      <input type="text" class="field bg-surface" [(ngModel)]="act.params.taskTitle" [placeholder]="'nx.aum.param.taskTitlePh' | translate" /></label>
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.taskDescription' | translate }}</span>
                      <textarea class="field h-auto bg-surface py-2.5" rows="2" [(ngModel)]="act.params.taskDescription" [placeholder]="'nx.aum.param.taskDescriptionPh' | translate"></textarea></label>
                    <div class="grid grid-cols-2 gap-2">
                      <label class="block"><span class="field-label">{{ 'nx.aum.param.targetTeam' | translate }}</span>
                        <select class="field bg-surface" [(ngModel)]="act.params.targetTeam">
                          @for (t of teams; track t) { <option [value]="t">{{ ('nx.aum.team.' + t) | translate }}</option> }
                        </select></label>
                      <label class="block"><span class="field-label">{{ 'nx.aum.param.dueOffset' | translate }}</span>
                        <input type="number" class="field num bg-surface" [(ngModel)]="act.params.taskDueDateOffsetDays" [placeholder]="'nx.aum.param.dueOffsetPh' | translate" /></label>
                    </div>
                  }

                  @if (act.type === 'SendEmailLog') {
                    <div class="grid grid-cols-2 gap-2">
                      <label class="block"><span class="field-label">{{ 'nx.aum.param.emailFrom' | translate }}</span>
                        <input type="text" class="field bg-surface" dir="ltr" [(ngModel)]="act.params.emailFrom" placeholder="crm@acme.ma" /></label>
                      <label class="block"><span class="field-label">{{ 'nx.aum.param.emailTo' | translate }}</span>
                        <input type="text" class="field bg-surface" dir="ltr" [(ngModel)]="act.params.emailTo" placeholder="contact@client.com" /></label>
                    </div>
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.emailSubject' | translate }}</span>
                      <input type="text" class="field bg-surface" [(ngModel)]="act.params.emailSubject" [placeholder]="'nx.aum.param.emailSubjectPh' | translate" /></label>
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.emailBody' | translate }}</span>
                      <textarea class="field h-auto bg-surface py-2.5" rows="2" [(ngModel)]="act.params.emailBody" [placeholder]="'nx.aum.param.emailBodyPh' | translate"></textarea></label>
                  }

                  @if (act.type === 'UpdateEntityField') {
                    <div class="grid grid-cols-2 gap-2">
                      <label class="block"><span class="field-label">{{ 'nx.aum.param.fieldKey' | translate }}</span>
                        <select class="field bg-surface" [(ngModel)]="act.params.fieldKey">
                          @for (f of availableFields(); track f.key) { <option [value]="f.key">{{ fieldLabel(f.key, f.label) }}</option> }
                        </select></label>
                      <label class="block"><span class="field-label">{{ 'nx.aum.param.fieldValue' | translate }}</span>
                        <input type="text" class="field bg-surface" [(ngModel)]="act.params.fieldValue" [placeholder]="'nx.aum.builder.valuePh' | translate" /></label>
                    </div>
                  }

                  @if (act.type === 'ChangeStage') {
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.targetStage' | translate }}</span>
                      <input type="text" class="field bg-surface" [(ngModel)]="act.params.targetStage" [placeholder]="'nx.aum.param.targetStagePh' | translate" /></label>
                  }

                  @if (act.type === 'CreateNote') {
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.noteContent' | translate }}</span>
                      <textarea class="field h-auto bg-surface py-2.5" rows="2" [(ngModel)]="act.params.noteContent" [placeholder]="'nx.aum.param.noteContentPh' | translate"></textarea></label>
                  }

                  @if (act.type === 'AddTag') {
                    <label class="block"><span class="field-label">{{ 'nx.aum.param.tagName' | translate }}</span>
                      <input type="text" class="field bg-surface" [(ngModel)]="act.params.tagName" [placeholder]="'nx.aum.param.tagNamePh' | translate" /></label>
                  }
                </div>
              </div>
            }
            @if (ruleActions().length === 0) {
              <div class="tile px-3 py-6 text-center text-[12px] text-secondary">{{ 'nx.aum.builder.noActions' | translate }}</div>
            }
          </section>

          <div class="flex justify-end gap-1 pt-1">
            <button type="button" class="btn btn-white" (click)="isBuilderOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" (click)="saveRule()">{{ 'nx.aum.builder.save' | translate }}</button>
          </div>
        </div>
      </app-drawer>
    }

    <!-- Simulation sandbox -->
    @if (isSandboxOpen()) {
      <app-drawer [open]="true" [title]="'nx.aum.sandbox.title' | translate" [closeLabel]="'nx.common.close' | translate" (closed)="isSandboxOpen.set(false)">
        <ng-container head>
          <h2 class="card-title">{{ 'nx.aum.sandbox.title' | translate }}</h2>
        </ng-container>

        <div class="grid gap-3">
          <p class="tile px-4 py-3 text-[12px] leading-relaxed">{{ 'nx.aum.sandbox.intro' | translate }}</p>

          <section class="card-white grid gap-3 p-4">
            <div class="grid grid-cols-1 gap-3 min-[768px]:grid-cols-2">
              <label class="block"><span class="field-label">{{ 'nx.aum.sandbox.entityType' | translate }}</span>
                <select class="field bg-surface" [(ngModel)]="sandboxEntityType" (change)="loadMockEntityList()">
                  @for (e of entityTypes; track e) { <option [value]="e">{{ entityLabel(e) }}</option> }
                </select></label>
              <label class="block"><span class="field-label">{{ 'nx.aum.sandbox.record' | translate }}</span>
                <select class="field bg-surface" [(ngModel)]="sandboxEntityId" (change)="updateSandboxPayload()">
                  @if (sandboxEntityType() === 'Lead') {
                    @for (l of state.leadsData(); track l.id) { <option [value]="l.id">{{ l.companyName }} ({{ l.name }})</option> }
                  } @else if (sandboxEntityType() === 'Deal') {
                    @for (d of state.deals(); track d.id) { <option [value]="d.id">{{ d.title }}</option> }
                  } @else if (sandboxEntityType() === 'Ticket') {
                    @for (t of state.tickets(); track t.id) { <option [value]="t.id">{{ t.title }}</option> }
                  }
                </select></label>
            </div>
            <label class="block"><span class="field-label">{{ 'nx.aum.sandbox.payload' | translate }}</span>
              <textarea class="field h-auto bg-surface py-2.5 font-mono text-[12px]" dir="ltr" rows="8" [(ngModel)]="sandboxRawPayload"></textarea></label>
            <div class="flex items-center gap-3">
              <app-toggle class="flex-none" [checked]="sandboxIsLiveRun()" (checkedChange)="sandboxIsLiveRun.set($event)" [label]="'nx.aum.sandbox.live' | translate" />
              <span class="text-[13px] font-medium" aria-hidden="true">{{ 'nx.aum.sandbox.live' | translate }} <span class="text-[12px] font-normal text-secondary">{{ 'nx.aum.sandbox.liveHint' | translate }}</span></span>
            </div>
          </section>

          @if (sandboxLogs().length > 0) {
            <section class="grid gap-2">
              <h3 class="text-[11px] font-medium uppercase tracking-[.08em] text-secondary">{{ 'nx.aum.sandbox.results' | translate }}</h3>
              @for (log of sandboxLogs(); track log.id) {
                <div class="card-white overflow-hidden text-[12px]">
                  <div class="flex items-center justify-between gap-2 border-b border-line px-4 py-3 font-semibold">
                    <span>{{ log.ruleName }}</span>
                    <span class="chip" [class]="log.status === 'success' ? 'chip-pos' : 'chip-neg'">{{ (log.status === 'success' ? 'nx.aum.sandbox.match' : 'nx.aum.sandbox.noMatch') | translate }}</span>
                  </div>
                  <div class="grid gap-3 p-4">
                    <div class="grid gap-2">
                      <div class="font-semibold text-secondary">{{ 'nx.aum.sandbox.conditionTrace' | translate }}</div>
                      @for (grp of log.conditionsTrace; track grp.groupId) {
                        <div class="tile grid gap-1.5 px-3 py-3">
                          @for (cond of grp.conditions; track cond.fieldKey) {
                            <div class="flex flex-wrap items-center justify-between gap-2">
                              <div class="flex items-center gap-1 font-semibold">
                                <app-icon [name]="cond.passed ? 'check' : 'close'" [size]="16" [class]="cond.passed ? 'text-conf-high' : 'text-danger'" />
                                <span>{{ fieldLabel(cond.fieldKey) }}</span>
                              </div>
                              <div class="text-secondary">
                                {{ 'nx.aum.expected' | translate }} <span class="chip chip-white font-mono" dir="ltr">{{ cond.expected }}</span> ·
                                {{ 'nx.aum.actual' | translate }} <span class="chip chip-white font-mono" dir="ltr">{{ cond.actual || 'null' }}</span>
                              </div>
                            </div>
                          }
                        </div>
                      }
                    </div>
                    @if (log.status === 'success') {
                      <div class="grid gap-2">
                        <div class="font-semibold text-secondary">{{ 'nx.aum.sandbox.simulatedActions' | translate }}</div>
                        @for (act of log.actionsExecuted; track act.actionId) {
                          <div class="tile flex items-center justify-between gap-2 px-3 py-3">
                            <span>{{ actionLabel(act.type) | translate }}</span>
                            <span class="chip chip-white">{{ 'nx.aum.sandbox.simulate' | translate }}</span>
                          </div>
                        }
                      </div>
                    }
                  </div>
                </div>
              }
            </section>
          }

          <div class="flex justify-end gap-1 pt-1">
            <button type="button" class="btn btn-white" (click)="isSandboxOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" (click)="runSandboxSimulation()" [disabled]="sandboxLoading()">
              @if (sandboxLoading()) { <app-icon name="sync" [size]="16" class="animate-spin" /> }
              {{ (sandboxIsLiveRun() ? 'nx.aum.sandbox.runLive' : 'nx.aum.sandbox.runDry') | translate }}
            </button>
          </div>
        </div>
      </app-drawer>
    }
  `,
})
export class AutomationComponent {
  private notify = inject(ToastService);
  private confirmDialog = inject(ConfirmService);
  private i18n = inject(TranslationService);
  state = inject(CrmStateService);
  automationRulesService = inject(AutomationRulesService);

  canCreate(): boolean { return this.state.hasAuthority('AUTOMATION_RULES_CREATE'); }
  canWrite(): boolean { return this.state.hasAuthority('AUTOMATION_RULES_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('AUTOMATION_RULES_DELETE'); }

  activeTab = signal<Tab>('rules');

  rulesPage = signal(1);
  rulesPageSize = signal(10);
  rulesTotalPages = computed(() => Math.max(1, Math.ceil(this.automationRulesService.allAutomationRules().length / this.rulesPageSize())));
  paginatedRules = computed(() => {
    const start = (this.rulesPage() - 1) * this.rulesPageSize();
    return this.automationRulesService.allAutomationRules().slice(start, start + this.rulesPageSize());
  });

  // Rule Builder Form State
  isBuilderOpen = signal<boolean>(false);
  editingRuleId = signal<string | null>(null);
  ruleName = signal<string>('');
  ruleDescription = signal<string>('');
  ruleTrigger = signal<AutomationTrigger>('LeadCreated');
  rulePriority = signal<number>(3);
  ruleStopOnMatch = signal<boolean>(false);
  ruleConflictStrategy = signal<'first-wins' | 'all-execute'>('all-execute');

  conditionGroups = signal<AutomationRuleGroup[]>([]);
  ruleActions = signal<AutomationAction[]>([]);

  // Sandbox State
  isSandboxOpen = signal<boolean>(false);
  sandboxRuleId = signal<string>('');
  sandboxEntityType = signal<'Lead' | 'Deal' | 'Ticket'>('Lead');
  sandboxEntityId = signal<string>('');
  sandboxRawPayload = signal<string>('');
  sandboxLogs = signal<AutomationExecutionLog[]>([]);
  sandboxIsLiveRun = signal<boolean>(false);
  sandboxLoading = signal<boolean>(false);

  // Field descriptors cache based on builder trigger
  availableFields = computed<FieldDescriptor[]>(() => {
    return TRIGGER_FIELD_MAP[this.ruleTrigger()] || [];
  });

  // KPI Computations
  kpis = computed(() => {
    const rules = this.automationRulesService.allAutomationRules();
    const activeCount = rules.filter(r => r.isActive).length;
    const totalExecs = this.state.automationExecutions().length;
    const timeSavedMin = totalExecs * 3; // Est. 3 mins saved per execution
    const lastExec = this.state.automationExecutions()[0]?.executedAt || 'None';

    return {
      activeRules: activeCount,
      totalExecutions: totalExecs,
      timeSavedHours: (timeSavedMin / 60).toFixed(1),
      lastExecution: lastExec
    };
  });

  // Operators List (labels are translation keys)
  operators: { key: ConditionOperator; label: string }[] = [
    { key: 'equals', label: 'automation.equals' },
    { key: 'notEquals', label: 'automation.notEquals' },
    { key: 'contains', label: 'automation.contains' },
    { key: 'notContains', label: 'automation.notContains' },
    { key: 'greaterThan', label: 'automation.greaterThan' },
    { key: 'lessThan', label: 'automation.lessThan' },
    { key: 'greaterThanOrEqual', label: 'automation.greaterThanEqual' },
    { key: 'lessThanOrEqual', label: 'automation.lessThanEqual' },
    { key: 'isEmpty', label: 'automation.isEmpty' },
    { key: 'isNotEmpty', label: 'automation.isNotEmpty' }
  ];

  // Action Types List (labels are translation keys)
  actionTypes: { key: AutomationActionType; label: string }[] = [
    { key: 'AssignSalesperson', label: 'automation.assignSalesperson' },
    { key: 'CreateFollowUpTask', label: 'automation.createFollowUp' },
    { key: 'SendEmailLog', label: 'automation.sendEmail' },
    { key: 'NotifyManager', label: 'automation.notifyManager' },
    { key: 'UpdateEntityField', label: 'automation.updateField' },
    { key: 'ChangeStage', label: 'automation.changeStage' },
    { key: 'CreateNote', label: 'automation.appendNote' },
    { key: 'AddTag', label: 'automation.addTag' }
  ];

  templates = RULE_TEMPLATES;

  // Selected Log Details Modal/Expanded row
  expandedLogId = signal<string | null>(null);

  constructor() {
    this.automationRulesService.load();
    this.resetBuilder();
  }

  // Builder Methods
  openNewBuilder() {
    if (!this.canCreate()) return;
    this.resetBuilder();
    this.isBuilderOpen.set(true);
  }

  resetBuilder() {
    this.editingRuleId.set(null);
    this.ruleName.set('');
    this.ruleDescription.set('');
    this.ruleTrigger.set('LeadCreated');
    this.rulePriority.set(3);
    this.ruleStopOnMatch.set(false);
    this.ruleConflictStrategy.set('all-execute');
    this.conditionGroups.set([
      {
        id: 'group-' + Date.now(),
        logicalOperator: 'AND',
        conditions: []
      }
    ]);
    this.ruleActions.set([]);
  }

  addConditionGroup() {
    this.conditionGroups.update(groups => [
      ...groups,
      {
        id: 'group-' + Date.now(),
        logicalOperator: 'AND',
        conditions: [{ fieldKey: this.availableFields()[0]?.key || '', operator: 'equals', value: '' }]
      }
    ]);
  }

  removeConditionGroup(index: number) {
    this.conditionGroups.update(groups => groups.filter((_, i) => i !== index));
  }

  addConditionToGroup(groupIndex: number) {
    this.conditionGroups.update(groups => groups.map((g, i) => {
      if (i === groupIndex) {
        return {
          ...g,
          conditions: [
            ...g.conditions,
            { fieldKey: this.availableFields()[0]?.key || '', operator: 'equals', value: '' }
          ]
        };
      }
      return g;
    }));
  }

  removeConditionFromGroup(groupIndex: number, condIndex: number) {
    this.conditionGroups.update(groups => groups.map((g, i) => {
      if (i === groupIndex) {
        return {
          ...g,
          conditions: g.conditions.filter((_, ci) => ci !== condIndex)
        };
      }
      return g;
    }));
  }

  addAction() {
    this.ruleActions.update(actions => [
      ...actions,
      {
        id: 'act-' + Date.now() + '-' + Math.random().toString(36).substring(2, 5),
        type: 'AssignSalesperson',
        params: {}
      }
    ]);
  }

  removeAction(index: number) {
    this.ruleActions.update(actions => actions.filter((_, i) => i !== index));
  }

  cloneTemplate(tpl: RuleTemplate) {
    if (!this.canCreate()) return;
    this.resetBuilder();
    this.ruleName.set(this.i18n.t('nx.aum.cloneName', { name: this.templateName(tpl) }));
    this.ruleDescription.set(this.templateDescription(tpl));
    this.ruleTrigger.set(tpl.trigger);
    this.rulePriority.set(tpl.priority || 3);
    this.ruleStopOnMatch.set(tpl.stopOnMatch || false);
    this.ruleConflictStrategy.set(tpl.conflictStrategy || 'all-execute');
    this.conditionGroups.set(JSON.parse(JSON.stringify(tpl.conditionGroups)));
    this.ruleActions.set(JSON.parse(JSON.stringify(tpl.actions)));
    this.isBuilderOpen.set(true);
  }

  editRule(rule: AutomationRule) {
    if (!this.canWrite()) return;
    this.editingRuleId.set(rule.id);
    this.ruleName.set(rule.name);
    this.ruleDescription.set(rule.description || '');
    this.ruleTrigger.set(rule.trigger);
    this.rulePriority.set(rule.priority || 3);
    this.ruleStopOnMatch.set(rule.stopOnMatch || false);
    this.ruleConflictStrategy.set(rule.conflictStrategy || 'all-execute');
    this.conditionGroups.set(JSON.parse(JSON.stringify(rule.conditionGroups)));
    this.ruleActions.set(JSON.parse(JSON.stringify(rule.actions)));
    this.isBuilderOpen.set(true);
  }

  saveRule() {
    const allowed = this.editingRuleId() ? this.canWrite() : this.canCreate();
    if (!allowed) return;
    if (!this.ruleName()) {
      this.notify.show(this.i18n.t('automation.errorRuleName'), { type: 'warning' });
      return;
    }

    const payload = {
      name: this.ruleName(),
      description: this.ruleDescription(),
      trigger: this.ruleTrigger(),
      isActive: true,
      priority: this.rulePriority(),
      stopOnMatch: this.ruleStopOnMatch(),
      conflictStrategy: this.ruleConflictStrategy(),
      conditionGroups: this.conditionGroups(),
      actions: this.ruleActions()
    };

    if (this.editingRuleId()) {
      this.automationRulesService.updateRule(this.editingRuleId()!, payload);
    } else {
      this.automationRulesService.addRule(payload);
    }

    this.isBuilderOpen.set(false);
    this.resetBuilder();
  }

  toggleActive(ruleId: string) {
    if (!this.canWrite()) return;
    const rule = this.automationRulesService.getRuleById(ruleId);
    if (rule) {
      this.automationRulesService.updateRule(ruleId, { isActive: !rule.isActive });
    }
  }

  async deleteRule(ruleId: string) {
    if (!this.canDelete()) return;
    if (await this.confirmDialog.ask({ title: this.i18n.t('nx.aum.confirmDelete.title'), message: this.i18n.t('nx.aum.confirmDelete.text'), confirmLabel: this.i18n.t('nx.aum.deleteRule'), danger: true })) {
      this.automationRulesService.deleteRule(ruleId);
    }
  }

  duplicateRule(rule: AutomationRule) {
    if (!this.canCreate()) return;
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, changeHistory: _changeHistory, ...rest } = rule;
    const copy = {
      ...rest,
      name: this.i18n.t('nx.aum.copyName', { name: rule.name }),
      executionCount: 0
    };

    this.automationRulesService.addRule(copy);
  }

  // Sandbox Methods
  openSandbox(ruleId?: string) {
    this.sandboxRuleId.set(ruleId || '');
    this.sandboxLogs.set([]);
    this.sandboxIsLiveRun.set(false);
    this.loadMockEntityList();
    this.isSandboxOpen.set(true);
  }

  loadMockEntityList() {
    const type = this.sandboxEntityType();
    if (type === 'Lead') {
      const leads = this.state.leadsData();
      this.sandboxEntityId.set(leads[0]?.id || '');
      this.updateSandboxPayload();
    } else if (type === 'Deal') {
      const deals = this.state.deals();
      this.sandboxEntityId.set(deals[0]?.id || '');
      this.updateSandboxPayload();
    } else if (type === 'Ticket') {
      const tickets = this.state.tickets();
      this.sandboxEntityId.set(tickets[0]?.id || '');
      this.updateSandboxPayload();
    }
  }

  updateSandboxPayload() {
    const type = this.sandboxEntityType();
    const id = this.sandboxEntityId();
    let entity: unknown = null;

    if (type === 'Lead') {
      entity = this.state.leadsData().find(l => l.id === id);
    } else if (type === 'Deal') {
      entity = this.state.deals().find(d => d.id === id);
    } else if (type === 'Ticket') {
      entity = this.state.tickets().find(t => t.id === id);
    }

    if (entity) {
      this.sandboxRawPayload.set(JSON.stringify(entity, null, 2));
    } else {
      this.sandboxRawPayload.set('{}');
    }
  }

  async runSandboxSimulation() {
    this.sandboxLoading.set(true);
    try {
      const entity = JSON.parse(this.sandboxRawPayload());
      const trigger = this.getTriggerForEntity(this.sandboxEntityType());
      const ruleId = this.sandboxRuleId();

      const label = `${this.sandboxEntityType()}: ${entity.name || entity.title || 'Sandbox'}`;

      if (this.sandboxIsLiveRun()) {
        // Mutation run
        await this.state.evaluateRules(trigger, entity, label);
        this.notify.show(this.i18n.t('automation.errorSimulation'), { type: 'success' });
        this.isSandboxOpen.set(false);
      } else {
        // Dry run
        const results = await this.state.evaluateRules(trigger, entity, label, ruleId || undefined);
        this.sandboxLogs.set(results);
      }
    } catch (e: unknown) {
      this.notify.show(this.i18n.t('nx.aum.sandbox.failed', { error: errorMessage(e) }), { type: 'error', duration: 6000 });
    } finally {
      this.sandboxLoading.set(false);
    }
  }

  getTriggerForEntity(type: 'Lead' | 'Deal' | 'Ticket'): AutomationTrigger {
    if (type === 'Lead') return 'LeadCreated';
    if (type === 'Deal') return 'DealCreated';
    return 'TicketCreated';
  }

  toggleLogExpand(logId: string) {
    this.expandedLogId.set(this.expandedLogId() === logId ? null : logId);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** A rule came back from the trash (PLAN.md row X-01): read the rules again. */
  protected trashRestored(): void {
    this.state.automationRulesLoaded.set(false);
    this.state.loadAutomationRules();
  }

  readonly tabs: Tab[] = ['rules', 'templates', 'logs'];
  readonly pageSizes = [10, 25, 50];
  readonly triggers: AutomationTrigger[] = ['LeadCreated', 'LeadUpdated', 'DealCreated', 'DealUpdated', 'TicketCreated', 'TicketUpdated'];
  readonly priorities = [1, 2, 3, 4];
  readonly teams = ['Sales', 'Operations', 'Support', 'Finance'] as const;
  readonly entityTypes = ['Lead', 'Deal', 'Ticket'] as const;
  /** The people a rule can assign to or notify (same list as bento-crm), with their team's label key. */
  readonly assignees: { value: string; team: string | null }[] = [
    { value: 'Youssef El Alami', team: 'nx.aum.team.Sales' },
    { value: 'Amine Bennani', team: 'nx.aum.team.Sales' },
    { value: 'Achraf (Manager)', team: 'nx.aum.team.Sales' },
    { value: 'Khadija (Ops Manager)', team: null },
    { value: 'Fatima Chraibi', team: 'nx.aum.team.Support' },
  ];

  segments = computed<SegOption[]>(() => this.tabs.map(t => ({ value: t, label: this.i18n.t('nx.aum.tab.' + t) })));
  /** Hero: the rules that are switched on, out of all of them. */
  hero = computed(() => ({
    figure: integer(this.kpis().activeRules),
    trailing: ' ' + this.i18n.t('nx.aum.heroTrailing', { n: this.automationRulesService.allAutomationRules().length }),
  }));
  lastRun = computed(() => { const v = this.kpis().lastExecution; return v === 'None' ? this.i18n.t('nx.aum.kpi.none') : v; });

  pickTab(value: string): void {
    if (this.tabs.includes(value as Tab)) this.activeTab.set(value as Tab);
  }
  count(n: number | null | undefined): string { return integer(n); }
  templateName(tpl: RuleTemplate): string { const k = TEMPLATE_KEYS[tpl.name]; return k ? this.i18n.t(k.name) : tpl.name; }
  templateDescription(tpl: RuleTemplate): string { const k = TEMPLATE_KEYS[tpl.name]; return k ? this.i18n.t(k.description) : tpl.description || ''; }
  operatorLabel(op: ConditionOperator): string { return this.operators.find(o => o.key === op)?.label ?? op; }
  actionLabel(type: AutomationActionType): string { return this.actionTypes.find(a => a.key === type)?.label ?? type; }
  entityLabel(type: string): string { return this.i18n.t('nx.aum.entity.' + type); }
  /** A field's translated label; a field the list does not know keeps the label the rule engine gives it. */
  fieldLabel(key: string, fallback?: string): string {
    const k = 'nx.aum.field.' + key;
    const label = this.i18n.t(k);
    return label && label !== k ? label : fallback || key;
  }
  logBadge(status: AutomationExecutionLog['status']): string {
    return status === 'success' ? 'chip-pos' : status === 'partial' ? 'chip-neutral text-conf-mid' : 'chip-neg';
  }

  private async rulesReady(): Promise<void> {
    for (let waited = 0; !this.automationRulesService.isLoaded() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  /** The rule that was said, by its name. */
  private async spokenRule(spoken: unknown): Promise<AutomationRule> {
    await this.rulesReady();
    const wanted = normalize(String(spoken ?? ''));
    const rules = this.automationRulesService.allAutomationRules();
    const hit = rules.find(r => normalize(r.name) === wanted) ?? (wanted ? rules.find(r => normalize(r.name).includes(wanted)) : undefined);
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken ?? '') });
    return hit;
  }
  private need(allowed: boolean): void {
    if (!allowed) throw new VoiceError('nx.tat.voice.notAllowed');
  }

  // Voice commands of this page (voice/commands/automation.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'automation.tab': tab => this.pickTab(String(tab)),
    /** "Create an automation rule called X": the builder with the name filled in; the user completes it and saves. */
    'automation.rule.new': name => {
      this.need(this.canCreate());
      this.openNewBuilder();
      if (name) this.ruleName.set(String(name));
    },
    'automation.rule.edit': async name => {
      this.need(this.canWrite());
      const rule = await this.spokenRule(name);
      this.activeTab.set('rules');
      this.editRule(rule);
    },
    'automation.rule.duplicate': async name => {
      this.need(this.canCreate());
      this.duplicateRule(await this.spokenRule(name));
      this.activeTab.set('rules');
    },
    'automation.rule.delete': async name => {
      this.need(this.canDelete());
      const rule = await this.spokenRule(name);
      this.activeTab.set('rules');
      await this.deleteRule(rule.id);
    },
    /** Switches a rule on (true) or off (false); nothing happens when it is already so. */
    'automation.rule.active': async (name, on) => {
      this.need(this.canWrite());
      const rule = await this.spokenRule(name);
      this.activeTab.set('rules');
      if (rule.isActive !== (on !== false)) this.toggleActive(rule.id);
    },
    'automation.rule.test': async name => { this.openSandbox((await this.spokenRule(name)).id); },
    /** The saved rule builder: what its own "Save" button does. */
    'automation.rule.save': () => {
      if (!this.isBuilderOpen()) throw new VoiceError('nx.aum.voice.noBuilder');
      this.saveRule();
    },
    'automation.builder.close': () => this.isBuilderOpen.set(false),
    'automation.builder.addCondition': () => {
      if (!this.isBuilderOpen()) throw new VoiceError('nx.aum.voice.noBuilder');
      const last = this.conditionGroups().length - 1;
      if (last < 0) this.addConditionGroup(); else this.addConditionToGroup(last);
    },
    'automation.builder.addGroup': () => {
      if (!this.isBuilderOpen()) throw new VoiceError('nx.aum.voice.noBuilder');
      this.addConditionGroup();
    },
    'automation.builder.addAction': () => {
      if (!this.isBuilderOpen()) throw new VoiceError('nx.aum.voice.noBuilder');
      this.addAction();
    },
    /** "Use the template X": the builder filled from a pre-built template. */
    'automation.template.clone': name => {
      this.need(this.canCreate());
      const wanted = normalize(String(name ?? ''));
      const names = (t: RuleTemplate) => [normalize(t.name), normalize(this.templateName(t))];
      const tpl = this.templates.find(t => names(t).includes(wanted)) ?? (wanted ? this.templates.find(t => names(t).some(n => n.includes(wanted))) : undefined);
      if (!tpl) throw new VoiceError('nx.voice.notFound', { name: String(name ?? '') });
      this.activeTab.set('templates');
      this.cloneTemplate(tpl);
    },
    'automation.sandbox.open': () => this.openSandbox(),
    'automation.sandbox.close': () => this.isSandboxOpen.set(false),
    /** The sandbox on leads, deals or tickets, with the first record of that kind loaded. */
    'automation.sandbox.entity': type => {
      if (!this.isSandboxOpen()) this.openSandbox();
      this.sandboxEntityType.set(type as 'Lead' | 'Deal' | 'Ticket');
      this.loadMockEntityList();
    },
    /** Runs the sandbox as it is set (dry run unless "live run" is switched on), opening it first when needed. */
    'automation.sandbox.run': async () => {
      if (!this.isSandboxOpen()) this.openSandbox();
      await this.runSandboxSimulation();
    },
    'automation.sandbox.live': on => {
      if (!this.isSandboxOpen()) this.openSandbox();
      this.sandboxIsLiveRun.set(on !== false);
    },
    'automation.log.toggle': name => {
      const wanted = normalize(String(name ?? ''));
      const logs = this.state.automationExecutions();
      const log = wanted ? logs.find(l => normalize(l.ruleName).includes(wanted)) : logs[0];
      if (!log) throw new VoiceError('nx.voice.notFound', { name: String(name ?? '') });
      this.activeTab.set('logs');
      this.expandedLogId.set(log.id);
    },
  }));
}
