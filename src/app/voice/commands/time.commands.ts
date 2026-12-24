import { VoiceCommand } from '../voice-parser';

const SELF = 'SELF_SERVICE';
/** Validation is for managers only (someone reports to them in Hierarchies). */
const MANAGER = 'TEAM_MANAGER';
const HR_READ = 'HR_READ';
const ROUTE = '/payroll';

const EN_SHOW = '[show|open|display] (me) (my|the)';
const FR_SHOW = '[affiche|afficher|affichez|ouvre|ouvrir|ouvrez|montre|montrer|montrez] (moi) (ma|mon|mes|la|le|les)';

/**
 * HR step 4 by voice: Pointage (the employee's own week, leave and payslips), Validation (the manager's team) and the
 * HR month of time. Nothing is sent or decided by voice alone: sending the week asks first, the rest opens screens.
 */
export function timeCommands(): VoiceCommand[] {
  const on = (module: string, authority: string, tab: string, id: string, en: string[], fr: string[], handler = id): VoiceCommand => ({
    id, module, authority, phrases: { en, fr },
    run: async (ctx, s) => {
      await ctx.go(ROUTE, { tab });
      const name = s['name'];
      await ctx.call(handler, ...(name == null ? [] : [String(name)]));
    },
  });
  return [
    on('pointage', SELF, 'pointage', 'time.week.open',
      [`${EN_SHOW} [timesheet|time sheet|week|hours this week]`, 'fill in my [timesheet|hours]'],
      [`${FR_SHOW} [feuille de temps|semaine|heures de la semaine]`, '[remplis|remplir|saisir|saisis] mes heures']),
    on('pointage', SELF, 'pointage', 'time.week.submit',
      ['[send|submit] my [timesheet|week|hours] (to my manager)'],
      ['[envoie|envoyer|envoyez|soumets|soumettre] ma [feuille de temps|semaine] (à mon responsable)', '[envoie|envoyer|envoyez] mes heures (à mon responsable)']),
    on('pointage', SELF, 'pointage', 'time.leave.new',
      ['[ask for|request|book] (some|a) [leave|time off|holiday|day off]', 'take (a) [leave|day off|holiday]'],
      ['[demande|demander|demandez|pose|poser|posez] (un|des) [congé|congés|jour de congé]', 'prendre (un|des) [congé|congés]']),
    on('pointage', SELF, 'pointage', 'time.payslips.open',
      [`${EN_SHOW} [payslips|pay slips|payslip]`, 'where is my payslip'],
      [`${FR_SHOW} [bulletins|bulletins de paie|fiches de paie|fiche de paie]`, 'où est mon bulletin (de paie)']),
    on('validation', MANAGER, 'validation', 'validation.timesheets.open',
      [`${EN_SHOW} [team timesheets|timesheets to validate|team's timesheets]`, 'which timesheets [are waiting|to validate]'],
      [`${FR_SHOW} [feuilles de temps de l'équipe|feuilles de temps à valider|pointages à valider]`, 'quelles feuilles de temps sont à valider']),
    on('validation', MANAGER, 'validation', 'validation.timesheet.open',
      ['[open|review|check] (the) [timesheet|week|hours] of {name}'],
      ['[ouvre|ouvrir|ouvrez|vérifie|vérifier|vérifiez] (la) [feuille de temps|semaine|pointage] de {name}']),
    on('validation', MANAGER, 'validation', 'validation.leave.open',
      [`${EN_SHOW} [team leave requests|leave requests to approve|team's leave]`],
      [`${FR_SHOW} [demandes de congé de l'équipe|congés à valider|congés de l'équipe]`]),
    on('validation', MANAGER, 'validation', 'validation.absence.new',
      ['[record|add|log] (an) absence for {name}', '[record|add|log] (an) absence'],
      ['[enregistre|enregistrer|enregistrez|ajoute|ajouter|ajoutez|saisis|saisir] (une) absence pour {name}', '[enregistre|enregistrer|enregistrez|ajoute|ajouter|ajoutez|saisis|saisir] (une) absence']),
    on('hr', HR_READ, 'hr', 'hr.time.open',
      [`${EN_SHOW} [month's time|time of the month|overtime of the month|monthly time]`, '[confirm|check] the [time|overtime] (of the month)'],
      [`${FR_SHOW} [temps du mois|heures supplémentaires du mois|pointage du mois]`, '[confirme|confirmer|vérifie|vérifier] (le|les) [temps|heures supplémentaires] du mois']),
    on('hr', HR_READ, 'hr', 'hr.accounts.open',
      [`${EN_SHOW} employee accounts`, 'who can sign in', '[invite|give access to] (an) employee'],
      [`${FR_SHOW} comptes des salariés`, 'qui peut se connecter', '[invite|inviter|invitez] (un) salarié']),
  ];
}
