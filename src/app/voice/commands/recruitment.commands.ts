import { VoiceCommand } from '../voice-parser';

/** HR reads every opening; a hiring manager reads the openings they follow. */
const FOLLOW = ['HR_READ', 'HIRING_MANAGER'];
const HR_WRITE = 'HR_WRITE';
const ROUTE = '/payroll';
const MODULE = 'recruitment';

const EN_SHOW = '[show|open|display] (me) (the)';
const FR_SHOW = '[affiche|afficher|affichez|ouvre|ouvrir|ouvrez|montre|montrer|montrez] (moi) (la|le|les|l)';

/**
 * HR step 6 by voice: HR → Recruitment. Writing a new opening, adding a candidate, filtering the openings, opening one
 * by its title, switching the candidates between the board and the list, and the cost simulation of the post. V75: the
 * applications to review, the public link and its form, reading a CV into the candidate form, and opening the Hire form.
 * Moving a candidate, saving what a CV says and creating the employee stay buttons, never done by voice.
 */
export function recruitmentCommands(): VoiceCommand[] {
  const cmd = (id: string, authority: string | string[], en: string[], fr: string[]): VoiceCommand => ({
    id, module: MODULE, authority, phrases: { en, fr },
    run: async (ctx, s) => {
      await ctx.go(ROUTE, { tab: 'recruitment' });
      const words = s['name'];
      await ctx.call(id, ...(words == null ? [] : [String(words)]));
    },
  });
  return [
    cmd('recruitment.opening.new', HR_WRITE,
      ['[create|add|new] (a|a new) [job opening|opening|position to fill|vacancy|job offer]', 'we need to hire (someone)'],
      ["[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle|nouveau] (une|un|une nouvelle|un nouveau) [offre d'emploi|offre|poste à pourvoir|recrutement]", 'on doit recruter (quelqu un)']),
    cmd('recruitment.candidate.new', HR_WRITE,
      ['[add|new|create] (a|a new) [candidate|applicant|application]'],
      ['[ajoute|ajouter|ajoutez|nouveau|nouvelle|crée|créer|créez] (un|une|un nouveau|une nouvelle) [candidat|candidate|candidature]']),
    cmd('recruitment.openings.open', FOLLOW,
      [`${EN_SHOW} [open positions|open job openings|open vacancies|positions to fill]`],
      [`${FR_SHOW} [postes ouverts|offres ouvertes|postes à pourvoir|recrutements en cours]`]),
    cmd('recruitment.openings.all', FOLLOW,
      [`${EN_SHOW} all [openings|job openings|positions]`],
      [`${FR_SHOW} toutes les [offres|offres d'emploi|postes]`]),
    cmd('recruitment.opening.show', FOLLOW,
      [`${EN_SHOW} [opening|position|job opening] {name}`, '[candidates|applicants] for {name}'],
      [`${FR_SHOW} [offre|poste|recrutement] {name}`, '[candidats|candidatures] (pour|du poste|de l offre) {name}']),
    cmd('recruitment.view.board', FOLLOW,
      [`${EN_SHOW} [candidate board|hiring pipeline|pipeline board|recruitment pipeline]`],
      [`${FR_SHOW} [tableau des candidats|pipeline de recrutement|pipeline des candidats]`]),
    cmd('recruitment.view.list', FOLLOW,
      [`${EN_SHOW} [candidate list|list of candidates|list of applicants]`],
      [`${FR_SHOW} [liste des candidats|liste des candidatures]`]),
    cmd('recruitment.simulate', 'PAYROLL_READ',
      ['[what does|how much does] (this|the) [position|post|hire] cost', '[simulate|calculate] (the) cost of (this|the) [position|post|hire]'],
      ['combien coûte (ce|le) [poste|recrutement]', '[simule|simuler|simulez|calcule|calculer|calculez] (le) coût (du|de ce) [poste|recrutement]']),
    // Step 7, loi 09-08: shows who is kept past the retention period. The purge itself is a button, never by voice.
    cmd('recruitment.retention', 'HR_READ',
      [`${EN_SHOW} [candidate data retention|retention of candidate data]`, 'which candidates [should be purged|are kept too long]'],
      [`${FR_SHOW} [conservation des données des candidats|durée de conservation des candidats]`, 'quels candidats [faut il purger|sont gardés trop longtemps]']),
    cmd('recruitment.applications.show', FOLLOW,
      [`${EN_SHOW} [applications|new applications|applications to review] (for|of) {name}`, `${EN_SHOW} [new applications|applications to review]`],
      [`${FR_SHOW} [candidatures|nouvelles candidatures|candidatures à examiner] [du poste|de l offre|pour] {name}`, `${FR_SHOW} [nouvelles candidatures|candidatures à examiner]`]),
    cmd('recruitment.application.link', 'HR_READ',
      ['copy (the) application link', 'copy (the) application link [for|of] {name}'],
      ['[copie|copier|copiez] (le) lien de candidature', '[copie|copier|copiez] (le) lien de candidature [du poste|de l offre|pour] {name}']),
    cmd('recruitment.application.form', HR_WRITE,
      ['[set up|configure|edit] (the) application form', '[set up|configure|edit] (the) application form [for|of] {name}'],
      ['[configure|configurer|configurez|modifie|modifier|modifiez] (le) formulaire de candidature', '[configure|configurer|configurez|modifie|modifier|modifiez] (le) formulaire de candidature [du poste|de l offre|pour] {name}']),
    cmd('recruitment.cv.read', HR_WRITE,
      ['read (this|the) [cv|resume]', 'read (the) [cv|resume] of {name}'],
      ['[lis|lire|lisez] (ce|le) cv', '[lis|lire|lisez] (le) cv de {name}']),
    // Opens the Hire form; HR checks it and creates the employee with its button.
    cmd('recruitment.candidate.hire', HR_WRITE,
      ['hire (this|the) candidate', 'hire (the) candidate {name}'],
      ['[embauche|embaucher|embauchez] (ce|cette|le|la) [candidat|candidate]', '[embauche|embaucher|embauchez] (le|la) [candidat|candidate] {name}']),
  ];
}
