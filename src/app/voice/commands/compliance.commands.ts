import { VoiceCommand } from '../voice-parser';

const READ = ['HR_READ', 'PAYROLL_READ'];
const ROUTE = '/payroll';
const MODULE = 'compliance';

const EN_SHOW = '[show|open|display] (me) (the)';
const FR_SHOW = '[affiche|afficher|affichez|ouvre|ouvrir|ouvrez|montre|montrer|montrez] (moi) (la|le|les|l)';

/**
 * HR step 7 by voice: HR → Compliance. The month's errors or warnings, last month's report, the legal references, and
 * the questions people ask (who is below the SMIG, who has too much overtime). Read-only.
 */
export function complianceCommands(): VoiceCommand[] {
  const cmd = (id: string, en: string[], fr: string[]): VoiceCommand => ({
    id, module: MODULE, authority: READ, phrases: { en, fr },
    run: async ctx => {
      await ctx.go(ROUTE, { tab: 'compliance' });
      await ctx.call(id);
    },
  });
  return [
    cmd('compliance.errors',
      [`${EN_SHOW} [compliance errors|labour law errors|compliance problems]`, '[who is|is anyone] [below|under] the smig',
        'who [has|works] too much overtime'],
      [`${FR_SHOW} [erreurs de conformité|anomalies de conformité|problèmes de conformité]`, '[qui est|quelqu un est] [sous|en dessous du] (le) smig',
        'qui fait trop d heures supplémentaires']),
    cmd('compliance.warnings',
      [`${EN_SHOW} compliance warnings`], [`${FR_SHOW} avertissements de conformité`]),
    cmd('compliance.all',
      [`${EN_SHOW} all compliance checks`], [`${FR_SHOW} tous les contrôles de conformité`]),
    cmd('compliance.previous',
      [`${EN_SHOW} last month s compliance`, `${EN_SHOW} compliance (report) (of|for) last month`],
      [`${FR_SHOW} conformité du mois dernier`, `${FR_SHOW} contrôles de conformité du mois dernier`]),
    cmd('compliance.references',
      [`${EN_SHOW} [legal references|compliance references|labour law references]`, 'where do the legal values come from'],
      [`${FR_SHOW} [références légales|références de conformité|sources légales]`, 'd où viennent [le smig et les limites|les valeurs légales]']),
  ];
}
