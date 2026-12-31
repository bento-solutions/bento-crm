import { VoiceCommand, VoiceContext } from '../voice-parser';

// ── Calendar (/calendar): moving through it, its views, a new event, the sources it shows, its display, its search and Google Calendar ──
const READ = 'CALENDAR_READ';
const WRITE = 'CALENDAR_WRITE';
const ROUTE = '/calendar';

const EN_IN = '[in|on|of] the [calendar|agenda]';
const FR_IN = "[du calendrier|de l'agenda|dans le calendrier|dans l'agenda|sur le calendrier|sur l'agenda]";
const EN_SHOW = '[show|display|switch|open] (me)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|passe|passer|ouvre|ouvrir]';
const EN_NEW = '[create|new|add|schedule|plan] (a|an|a new)';
const FR_NEW = '[crée|créer|créez|nouveau|nouvel|nouvelle|ajoute|ajouter|planifie|planifier] (un|une|un nouvel|un nouveau|une nouvelle)';
const EN_EVENT = '[event|meeting|appointment]';
const FR_EVENT = '[événement|réunion|rendez-vous]';

const VIEWS: [view: string, en: string, fr: string][] = [
  ['month', 'month|monthly', 'mois|mensuelle'],
  ['week', 'week|weekly', 'semaine|hebdomadaire'],
  ['day', 'day|daily', 'jour|journée'],
];

/** What the calendar shows, as the filter of each is said. */
const SOURCES: [key: string, en: string, fr: string][] = [
  ['events', 'events|meetings|appointments', 'événements|réunions|rendez-vous'],
  ['tasks', 'tasks', 'tâches'],
  ['missions', 'missions|projects', 'missions|projets'],
  ['tax', 'tax deadlines|taxes', 'échéances fiscales|impôts'],
  ['leave', 'leave|absences|time off', 'congés|absences'],
  ['invoices', 'invoices|bills|invoice due dates', 'factures|échéances de factures'],
];

/** What "Display" switches, as showing or hiding each is said. */
const DISPLAY: [flag: string, en: string, fr: string][] = [
  ['weekends', 'weekend|weekends', 'week-end|week-ends|weekend|weekends'],
  ['hideDone', 'finished items|completed items|done items', 'éléments terminés|éléments finis'],
];

const on = async (ctx: VoiceContext, handler: string, ...args: unknown[]): Promise<void> => {
  await ctx.go(ROUTE);
  await ctx.call(handler, ...args);
};

/**
 * The calendar by voice. Opening it is a page command (navigation.commands.ts, "work.calendar").
 * A new event opens its form, filled in with the title that was said, to check and save: nothing is sent to guests by voice.
 */
export function calendarCommands(): VoiceCommand[] {
  const cmd = (id: string, authority: string, en: string[], fr: string[], handler: string, ...args: unknown[]): VoiceCommand => ({
    id, module: 'calendar', authority, phrases: { en, fr }, run: ctx => on(ctx, handler, ...args),
  });
  return [
    cmd('calendar.next', READ,
      [`next [month|week|day|period] ${EN_IN}`, `[go|move] forward ${EN_IN}`],
      [`[mois|semaine|jour|période] [suivant|suivante|prochain|prochaine] ${FR_IN}`, "[avance|avancer|avancez] [dans le calendrier|dans l'agenda]"],
      'calendar.next'),
    cmd('calendar.prev', READ,
      [`[previous|last] [month|week|day|period] ${EN_IN}`, `[go|move] [back|backward] ${EN_IN}`],
      [`[mois|semaine|jour|période] [précédent|précédente] ${FR_IN}`, "[recule|reculer|reculez] [dans le calendrier|dans l'agenda]"],
      'calendar.prev'),
    cmd('calendar.today', READ,
      [`[go to|back to|show|show me] today ${EN_IN}`, "[show|open] today's [calendar|agenda]"],
      [`[reviens à|revenir à|affiche|afficher|montre|montrer] aujourd'hui ${FR_IN}`, "[calendrier|agenda] d'aujourd'hui"],
      'calendar.today'),
    ...VIEWS.map(([view, en, fr]) => cmd(`calendar.view.${view}`, READ,
      [`${EN_SHOW} (the) [calendar|agenda] [by|in|to] (the) [${en}] (view)`, `[${en}] view ${EN_IN}`],
      [`${FR_SHOW} [le calendrier|l'agenda] [par|en|en vue] [${fr}]`, `vue [${fr}] ${FR_IN}`],
      'calendar.view', view)),
    {
      id: 'calendar.event.new.titled', module: 'calendar', authority: WRITE,
      phrases: {
        en: [`${EN_NEW} ${EN_EVENT} [called|named|titled|about] {title}`],
        fr: [`${FR_NEW} ${FR_EVENT} [appelé|appelée|nommé|nommée|intitulé|intitulée|sur] {title}`],
      },
      run: (ctx, s) => on(ctx, 'calendar.new', s['title']),
    },
    cmd('calendar.event.new', WRITE,
      [`${EN_NEW} ${EN_EVENT} ${EN_IN}`, `${EN_NEW} calendar ${EN_EVENT}`],
      [`${FR_NEW} ${FR_EVENT} ${FR_IN}`],
      'calendar.new'),
    ...SOURCES.flatMap(([key, en, fr]) => [
      cmd(`calendar.source.show.${key}`, READ,
        [`[show|display|include] (me) (the) [${en}] ${EN_IN}`],
        [`[affiche|afficher|affichez|montre|montrer|montrez|inclus|inclure] (les) [${fr}] ${FR_IN}`],
        'calendar.source', key, true),
      cmd(`calendar.source.hide.${key}`, READ,
        [`[hide|remove|exclude] (the) [${en}] [from|in|on] the [calendar|agenda]`],
        [`[masque|masquer|masquez|cache|cacher|cachez|enlève|enlever|retire|retirer] (les) [${fr}] ${FR_IN}`],
        'calendar.source', key, false),
    ]),
    ...DISPLAY.flatMap(([flag, en, fr]) => [
      cmd(`calendar.display.show.${flag}`, READ,
        [`[show|display|include] (me) (the) [${en}] ${EN_IN}`],
        [`[affiche|afficher|affichez|montre|montrer|montrez|inclus|inclure] (le|les) [${fr}] ${FR_IN}`],
        'calendar.display', flag, true),
      cmd(`calendar.display.hide.${flag}`, READ,
        [`[hide|remove|exclude] (the) [${en}] [from|in|on] the [calendar|agenda]`],
        [`[masque|masquer|masquez|cache|cacher|cachez|enlève|enlever|retire|retirer] (le|les) [${fr}] ${FR_IN}`],
        'calendar.display', flag, false),
    ]),
    cmd('calendar.hours.all', READ,
      [`[show|display] (me) [all|every] (the) [hours|hour] ${EN_IN}`],
      [`[affiche|afficher|affichez|montre|montrer|montrez] toutes les heures ${FR_IN}`],
      'calendar.display', 'allHours', true),
    cmd('calendar.hours.working', READ,
      [`[show|display] (me) (only) (the) [working|office|business] hours ${EN_IN}`],
      [`[affiche|afficher|affichez|montre|montrer|montrez] (seulement|uniquement) les heures [de travail|de bureau|ouvrées] ${FR_IN}`],
      'calendar.display', 'allHours', false),
    {
      id: 'calendar.search', module: 'calendar', authority: READ,
      phrases: {
        en: ['[search|look in] the [calendar|agenda] for {text}', 'find {text} [in|on] the [calendar|agenda]'],
        fr: ["[cherche|chercher|cherchez|recherche|rechercher|recherchez|trouve|trouver] {text} [dans le calendrier|dans l'agenda]"],
      },
      run: (ctx, s) => on(ctx, 'calendar.search', s['text']),
    },
    cmd('calendar.search.clear', READ,
      ['[clear|reset|remove] the [calendar|agenda] search'],
      ["[efface|effacer|effacez|vide|vider] la recherche [du calendrier|de l'agenda]"],
      'calendar.search', ''),
    {
      id: 'calendar.person', module: 'calendar', authority: READ,
      phrases: {
        en: ['filter the [calendar|agenda] [by|on|to] {name}'],
        fr: ["[filtre|filtrer|filtrez] [le calendrier|l'agenda] [par|sur] {name}"],
      },
      run: (ctx, s) => on(ctx, 'calendar.person', s['name']),
    },
    cmd('calendar.person.all', READ,
      [`[show|display] (me) [everyone|everybody|all people] ${EN_IN}`],
      [`[affiche|afficher|affichez|montre|montrer|montrez] tout le monde ${FR_IN}`],
      'calendar.person', ''),
    cmd('calendar.google.open', READ,
      ['[open|show] (the) google calendar [connection|settings|status]', '[connect|reconnect|disconnect] (the) google calendar'],
      ['[ouvre|ouvrir|affiche|afficher] [la connexion|les paramètres|le statut] [google agenda|google calendar]', '[connecte|connecter|reconnecte|reconnecter|déconnecte|déconnecter] google [agenda|calendar]'],
      'calendar.google'),
    cmd('calendar.sync', WRITE,
      ['[sync|synchronize|synchronise] (the) [calendar|agenda] (with google|now)'],
      ["[synchronise|synchroniser|synchronisez] [le calendrier|l'agenda] (avec google|maintenant)"],
      'calendar.sync'),
  ];
}
