import { MAIN_TABS, SETTINGS_PILLS, SubPill } from '../../tabs';
import { VoiceCommand, VoicePeriod } from '../voice-parser';

/** Spoken names of a page, English then French. Several names are separated by "|". */
type Names = [en: string, fr: string];

/**
 * Spoken names of the pills. A pill that a module command or EXTRA_PAGES already opens (bank, ledger
 * and inventory tabs, aging, recovery...) has no entry here, so no phrase is claimed twice; the coverage
 * test checks that every pill is reached by one command or the other.
 */
export const PILL_NAMES: Record<string, Names> = {
  'overview.dashboard': ['overview|dashboard|home', "vue d'ensemble|tableau de bord|accueil"],
  'overview.day': ['my day', 'ma journée'],
  'overview.assistant': ['assistant', 'assistant'],
  'overview.alerts': ['alerts|notifications', 'alertes|notifications'],
  'crm.pipeline': ['deals|sales|pipeline|sales pipeline', 'affaires|ventes|pipeline|pipeline des ventes'],
  'crm.leads': ['crm|leads|leads and prospects', 'crm|leads|pistes|leads et prospects'],
  'crm.groups': ['groups|customer groups|partner groups', 'groupes|groupes de clients|groupes de partenaires'],
  'crm.marketing': ['campaigns|marketing', 'campagnes|marketing'],
  'crm.tickets': ['tickets|support tickets|support', 'tickets|tickets de support|support'],
  'crm.inbox': ['inbox|messages|whatsapp inbox|conversations', 'messagerie|messages|conversations'],
  'crm.documents': ['documents|drive|files|shared files', 'documents|drive|fichiers|fichiers partagés'],
  'crm.planner': ['analytics|scenario planner|scenarios', 'analyses|planificateur de scénarios|scénarios'],
  'crm.salesPerformance': ['sales performance', 'performance commerciale'],
  'crm.c360': ['customer 360', 'client 360'],
  'work.tasks': ['tasks|activity|to do list', 'tâches|activité'],
  'work.missions': ['missions', 'missions'],
  'work.calendar': ['calendar|agenda', 'calendrier|agenda'],
  'work.checklists': ['checklists|document checklists', 'checklists|listes de contrôle|checklists de documents'],
  'work.automation': ['automation|automations|workflows', 'automatisation|automatisations'],
  'work.import': ['data import|data imports', 'import de données|imports de données'],
  'receivables.partners': ['customers|clients|customer list|partners', 'clients|liste des clients|partenaires'],
  'receivables.invoices': ['invoices|customer invoices|invoicing', 'factures|factures clients|facturation'],
  'receivables.delivery': ['delivery notes|delivery slips', 'bons de livraison'],
  'receivables.recurring': ['recurring|recurring invoices', 'récurrentes|factures récurrentes'],
  'receivables.balances': ['balances|receivable balances|customer balances', 'soldes|soldes clients'],
  'payables.suppliers': ['suppliers|vendors', 'fournisseurs'],
  'payables.bills': ['supplier bills|bills|vendor bills|supplier invoices', "factures fournisseurs|factures d'achat"],
  'payables.expenses': ['expenses', 'dépenses'],
  'payables.documentsInbox': ['document inbox|documents inbox|incoming documents|received documents', 'documents reçus|boîte de réception des documents'],
  'cash.position': ['bank|bank accounts', 'banque|comptes bancaires'],
  'cash.payments': ['payments', 'paiements|règlements'],
  'cash.cashPlan': ['cash plan|cash coverage|treasury plan', 'plan de trésorerie|couverture de trésorerie'],
  'gl.accounts': ['ledger|accounting', 'comptabilité|livres comptables'],
  'gl.assets': ['assets|fixed assets', 'immobilisations'],
  'gl.tax': ['tax calendar|taxes', 'calendrier fiscal|échéances fiscales'],
  'inventory.stock': ['inventory|stock|products', 'stock|inventaire|produits'],
  'inventory.warehouses': ['warehouses|stock locations', 'entrepôts|dépôts'],
  'hr.employees': ['payroll|employees|staff|staff list|hr|human resources', 'paie|salariés|employés|personnel|liste du personnel|rh|ressources humaines'],
  'hr.hierarchies': ['hierarchies|hierarchy', 'hiérarchies|hiérarchie'],
  'hr.pointage': ['clocking|self service|my space', 'pointage|libre service|mon espace'],
  'hr.validation': ['validation|team validation', 'validation|validation de l equipe'],
  'hr.declarations': ['declarations|payroll declarations|social and tax declarations', 'déclarations|déclarations sociales|déclarations sociales et fiscales'],
  'hr.recruitment': ['recruitment|hiring|job openings|recruiting', 'recrutement|recrutements|offres d emploi'],
  'hr.compliance': ['compliance|labour law compliance|compliance checks', 'conformité|contrôles de conformité|conformité au code du travail'],
  'hr.hr': ['hr management|leave and absences|absences', 'gestion rh|gestion des ressources humaines|congés et absences|absences'],
  'settings.organization': ['organization settings|organisation settings|company settings', "paramètres de l'organisation|paramètres de la société"],
  'settings.users': ['users|user settings|team members', 'utilisateurs|membres'],
  'settings.teams': ['teams', 'équipes'],
  'settings.groups': ['chat groups|group settings', 'groupes de discussion|paramètres des groupes'],
  'settings.whatsapp': ['whatsapp settings', 'paramètres whatsapp'],
  'settings.billing': ['billing|subscription|billing settings', 'abonnement|paramètres de facturation'],
  'settings.payments': ['payment settings|online payments', 'paramètres de paiement|paiements en ligne'],
  'settings.inboxes': ['inboxes|document inboxes|inbox settings', 'boîtes de réception'],
  'settings.stock': ['stock settings|warehouse settings', 'paramètres de stock'],
  'settings.invoiceTemplate': ['invoice template', 'modèle de facture'],
  'settings.access': ['access management|access rights|user access', "gestion des accès|droits d'accès|accès des utilisateurs"],
  'settings.apiTokens': ['api tokens', "jetons d'api|jetons api"],
  'settings.claudeAssistant': ['ai assistant|assistant settings|claude assistant', "assistant ia|paramètres de l'assistant|assistant claude"],
  'settings.brands': ['brand settings', 'paramètres des marques'],
  'settings.categories': ['categories', 'catégories'],
};

/** Pages and sub-tabs that have no pill of their own (they are tabs inside a page, or opened from the avatar). */
export const EXTRA_PAGES: { key: string; route: string; tab?: string; authority?: string | string[]; names: Names }[] = [
  { key: 'profile', route: '/profile', names: ['profile|my profile|my account', 'profil|mon profil|mon compte'] },
  { key: 'settings', route: '/settings', names: ['settings', 'paramètres|réglages'] },
  { key: 'partners.prospects', route: '/partners', tab: 'Prospect', names: ['prospects', 'prospects'] },
  { key: 'sales.deals', route: '/sales', tab: 'deals', names: ['deal list|deals tab', 'liste des affaires'] },
  { key: 'sales.proposals', route: '/sales', tab: 'proposals', names: ['proposals|quotes|quotations', 'propositions|devis'] },
  { key: 'sales.pos', route: '/sales', tab: 'pos', names: ['purchase orders', 'bons de commande'] },
  { key: 'finance.customer', route: '/finance', tab: 'Customer', names: ['sales invoices', 'factures de vente'] },
  { key: 'finance.recovery', route: '/finance', tab: 'Recovery', names: ['recovery|collections|debt recovery', 'recouvrement'] },
  { key: 'finance.aging', route: '/finance', tab: 'Aging', names: ['customer aging|aging|aged receivables', 'balance âgée clients|balance âgée'] },
  { key: 'finance.supplierAging', route: '/finance', tab: 'SupplierAging', names: ['supplier aging|aged payables', 'balance âgée fournisseurs'] },
  { key: 'finance.expenseReports', route: '/finance/expense-reports', authority: 'PAYMENTS_READ', names: ['expense reports', 'notes de frais'] },
  { key: 'finance.recurringCustomer', route: '/finance/recurring', tab: 'CUSTOMER', names: ['recurring customer invoices', 'factures clients récurrentes'] },
  { key: 'finance.recurringVendor', route: '/finance/recurring', tab: 'VENDOR', names: ['recurring bills|recurring supplier bills', 'factures fournisseurs récurrentes'] },
  { key: 'bank.journal', route: '/bank', tab: 'journal', authority: 'PAYMENTS_READ', names: ['bank journal', 'journal de banque'] },
  { key: 'bank.register', route: '/bank', tab: 'register', authority: 'PAYMENTS_READ', names: ['cash register|cash', 'caisse'] },
  { key: 'ledger.ledger', route: '/ledger', tab: 'ledger', authority: 'LEDGER_READ', names: ['general ledger', 'grand livre|grand livre général'] },
  { key: 'ledger.entries', route: '/ledger', tab: 'entries', authority: 'LEDGER_READ', names: ['journal entries|journal', 'écritures|écritures comptables|journal'] },
  { key: 'ledger.accounts', route: '/ledger', tab: 'accounts', authority: 'LEDGER_READ', names: ['chart of accounts', 'plan comptable'] },
  { key: 'ledger.trial', route: '/ledger', tab: 'trial', authority: 'LEDGER_READ', names: ['trial balance', 'balance|balance générale'] },
  { key: 'ledger.vat', route: '/ledger', tab: 'vat', authority: 'LEDGER_READ', names: ['vat|vat return', 'tva|déclaration de tva'] },
  { key: 'ledger.closing', route: '/ledger', tab: 'closing', authority: 'LEDGER_READ', names: ['closing|period closing|year end closing', 'clôture|clôture comptable'] },
  { key: 'ledger.cutoff', route: '/ledger', tab: 'cutoff', authority: 'LEDGER_READ', names: ['cut off|cutoff', 'cut off|régularisations'] },
  { key: 'ledger.costCenters', route: '/ledger', tab: 'cost-centers', authority: 'LEDGER_READ', names: ['cost centers|cost centres', 'centres de coût|analytique'] },
  { key: 'ledger.setup', route: '/ledger', tab: 'setup', authority: 'LEDGER_READ', names: ['posting setup', 'paramétrage comptable'] },
  { key: 'payables.balances', route: '/payables/balances', authority: 'LEDGER_READ', names: ['payable balances|supplier balances', 'soldes fournisseurs'] },
  { key: 'marketing.email', route: '/marketing', tab: 'Email', names: ['email campaigns', 'campagnes email|campagnes e mail'] },
  { key: 'marketing.sms', route: '/marketing', tab: 'SMS', names: ['sms campaigns', 'campagnes sms'] },
  { key: 'marketing.whatsapp', route: '/marketing', tab: 'WhatsApp', names: ['whatsapp campaigns', 'campagnes whatsapp'] },
  { key: 'tasks.kanban', route: '/tasks', tab: 'kanban', names: ['kanban|kanban board|task board', 'kanban|tableau kanban|tableau des tâches'] },
];

const EN_OPEN = '[open|show|go to|display|take me to|bring up|switch to] (me) (the|my)';
const EN_TAIL = '(page|tab|screen|module|list)';
const FR_OPEN = "[ouvre|ouvrir|ouvrez|affiche|afficher|affichez|montre|montrer|montrez|va sur|aller sur|allez sur|va à|aller à|allez à|va dans|aller dans] (moi) (la page|l'onglet|l'écran|le module|la liste) (le|la|les|l'|mon|ma|mes|des|de|du|d'|aux|au)";

/** Period-filtered pages: "show the general ledger for the last 24 hours". The page reads ?from= and ?to=. */
const DATED = new Set(['ledger.ledger', 'ledger.entries', 'bank.journal', 'receivables.invoices', 'cash.payments', 'payables.expenses', 'payables.bills']);
const iso = (d: Date): string => d.toISOString();

function pageCommands(key: string, route: string, tab: string | undefined, authority: SubPill['authority'], names: Names): VoiceCommand[] {
  const query = tab ? { tab } : undefined;
  const open: VoiceCommand = {
    id: `nav.${key}`, module: 'navigation', authority, target: { route, tab },
    phrases: { en: [`${EN_OPEN} [${names[0]}] ${EN_TAIL}`], fr: [`${FR_OPEN} [${names[1]}]`] },
    run: ctx => ctx.go(route, query),
  };
  if (!DATED.has(key)) return [open];
  const dated: VoiceCommand = {
    id: `nav.${key}.period`, module: 'navigation', authority, target: { route, tab },
    phrases: {
      en: [`${EN_OPEN} (all) (the) [${names[0]}] (transactions|entries|lines|movements) [for|from|of|in|during|since] {when:period}`,
        `${EN_OPEN} (all) (the) [transactions|entries|lines|movements] [of|in|from] (the) [${names[0]}] [for|from|of|in|during|since] {when:period}`],
      fr: [`${FR_OPEN} (toutes|tous) (les) (transactions|écritures|lignes|mouvements) (du|de la|des|de) [${names[1]}] [pour|de|des|du|sur|depuis|pendant] {when:period}`],
    },
    run: (ctx, slots) => { const p = slots['when'] as VoicePeriod; return ctx.go(route, { ...query, from: iso(p.from), to: iso(p.to) }); },
  };
  return [open, dated];
}

export function navigationCommands(): VoiceCommand[] {
  const out: VoiceCommand[] = [];
  for (const main of MAIN_TABS) for (const p of main.pills) {
    const names = PILL_NAMES[`${main.key}.${p.key}`];
    if (names) out.push(...pageCommands(`${main.key}.${p.key}`, p.route, p.tab, p.authority, names));
  }
  for (const p of SETTINGS_PILLS) {
    const names = PILL_NAMES[`settings.${p.key}`];
    if (names) out.push(...pageCommands(`settings.${p.key}`, p.route, p.tab, p.authority, names));
  }
  for (const e of EXTRA_PAGES) out.push(...pageCommands(e.key, e.route, e.tab, e.authority, e.names));
  return out;
}
