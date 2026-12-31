import { VoiceCommand } from '../voice-parser';
import { trashCommands } from './trash.commands';
import { adminCommands } from './admin.commands';
import { analyticsCommands } from './analytics.commands';
import { assetsCommands } from './assets.commands';
import { automationCommands } from './automation.commands';
import { bankCommands } from './bank.commands';
import { cashPlanCommands } from './cashplan.commands';
import { payrollCommands } from './payroll.commands';
import { accessCommands } from './access.commands';
import { timeCommands } from './time.commands';
import { declarationsCommands } from './declarations.commands';
import { recruitmentCommands } from './recruitment.commands';
import { complianceCommands } from './compliance.commands';
import { brandsCommands } from './brands.commands';
import { calendarCommands } from './calendar.commands';
import { dataImportCommands } from './data-import.commands';
import { dealCommands } from './deals.commands';
import { documentsCommands } from './documents.commands';
import { financeCommands } from './finance.commands';
import { driveCommands } from './drive.commands';
import { groupsCommands } from './groups.commands';
import { inboundCommands } from './inbound.commands';
import { inboxCommands } from './inbox.commands';
import { ledgerCommands } from './ledger.commands';
import { ledgerClosingCommands } from './ledger-closing.commands';
import { marketingCommands } from './marketing.commands';
import { miscCommands } from './misc.commands';
import { missionsCommands } from './missions.commands';
import { navigationCommands } from './navigation.commands';
import { partnersCommands } from './partners.commands';
import { portalCommands } from './portal.commands';
import { salesCommands } from './sales.commands';
import { settingsCommands } from './settings.commands';
import { shellCommands } from './shell.commands';
import { tasksCommands } from './tasks.commands';
import { ticketsCommands } from './tickets.commands';

/**
 * Every voice command of the product.
 * A new module adds its own "<module>.commands.ts" (English and French phrasings) and lists it here,
 * in the same change that builds the module. voice-coverage.spec.ts fails when a page has no command.
 */
export function allCommands(): VoiceCommand[] {
  return [...navigationCommands(), ...shellCommands(), ...analyticsCommands(), ...partnersCommands(), ...groupsCommands(), ...portalCommands(), ...brandsCommands(), ...marketingCommands(), ...salesCommands(), ...dealCommands(), ...financeCommands(), ...documentsCommands(), ...bankCommands(), ...cashPlanCommands(), ...payrollCommands(), ...ledgerCommands(), ...ledgerClosingCommands(), ...assetsCommands(), ...inboxCommands(), ...inboundCommands(), ...driveCommands(), ...automationCommands(), ...missionsCommands(), ...calendarCommands(), ...dataImportCommands(), ...adminCommands(), ...tasksCommands(), ...ticketsCommands(), ...settingsCommands(), ...accessCommands(), ...timeCommands(), ...declarationsCommands(), ...recruitmentCommands(), ...complianceCommands(), ...miscCommands(), ...trashCommands()];
}
