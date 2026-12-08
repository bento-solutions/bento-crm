import { VoiceCommand } from '../voice-parser';

const EN_NEW = '[create|add|new|start] (a|a new|new) (collaboration|chat|team)';
const FR_NEW = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau] (un|un nouveau) groupe (de collaboration|de discussion)';
const EN_SEND = '[send|post|write]';
const FR_SEND = '[envoie|envoyer|envoyez|poste|poster|écris|écrire]';
const EN_PLAN = '[schedule|plan|add|new] (a|a new) group meeting';
const FR_PLAN = '[planifie|planifier|planifiez|programme|programmer|ajoute|ajouter] (une|une nouvelle) réunion [de groupe|du groupe]';

/**
 * Collaboration groups (/groups): group list, chat and meetings.
 * Commands that name a group, or create one, go to the page first. Commands about "this group" act on the
 * group that is open and do not navigate, so they never change which group is selected.
 */
export function groupsCommands(): VoiceCommand[] {
  return [
    {
      id: 'groups.create', module: 'groups', writes: true, authority: 'GROUPS_CREATE',
      phrases: {
        en: [`${EN_NEW} group (called|named) {name} [with|and invite|including] {member}`],
        fr: [`${FR_NEW} (appelé|nommé) {name} [avec|et invite|incluant] {member}`],
      },
      run: async (ctx, s) => { await ctx.go('/groups'); await ctx.call('groups.create', s['name'], s['member']); },
    },
    {
      // A group needs at least one member: the form opens with the name filled in, the user picks the members.
      id: 'groups.form.named', module: 'groups', authority: 'GROUPS_CREATE',
      phrases: { en: [`${EN_NEW} group (called|named) {name}`], fr: [`${FR_NEW} (appelé|nommé) {name}`] },
      run: async (ctx, s) => { await ctx.go('/groups'); await ctx.call('groups.form', s['name']); },
    },
    {
      id: 'groups.form', module: 'groups', authority: 'GROUPS_CREATE',
      phrases: { en: [`${EN_NEW} group`, 'open (the) (new) group form'], fr: [`${FR_NEW}`] },
      run: async ctx => { await ctx.go('/groups'); await ctx.call('groups.form'); },
    },
    {
      id: 'groups.open', module: 'groups',
      phrases: {
        en: ['[open|show|view|select] (me) (the) group {name}', '[open|show|view] (me) (the) [chat|conversation] of (the) group {name}'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer|sélectionne|sélectionner] (moi) (le) groupe {name}', '[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) la [discussion|conversation] du groupe {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/groups'); await ctx.call('groups.open', s['name']); },
    },
    {
      id: 'groups.tab.chat', module: 'groups',
      phrases: {
        en: ['[show|open|go to] (me) (the) group [chat|conversation|messages] (tab)'],
        fr: ['[affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) (l onglet) (la|les) [discussion|conversation|messages] du groupe'],
      },
      run: ctx => ctx.call('groups.tab', 'chat'),
    },
    {
      id: 'groups.tab.meetings', module: 'groups',
      phrases: {
        en: ['[show|open|go to] (me) (the) group meetings (tab)'],
        fr: ['[affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) (l onglet) (les) réunions du groupe'],
      },
      run: ctx => ctx.call('groups.tab', 'meetings'),
    },
    {
      id: 'groups.message.to', module: 'groups', writes: true, authority: 'GROUPS_WRITE',
      phrases: {
        en: [`${EN_SEND} (a) message [to|in] (the) group {name} [saying|that says] {text}`],
        fr: [`${FR_SEND} (un) message [au|dans le] groupe {name} [disant|pour dire] {text}`],
      },
      run: async (ctx, s) => { await ctx.go('/groups'); await ctx.call('groups.message', s['text'], s['name']); },
    },
    {
      id: 'groups.message', module: 'groups', writes: true, authority: 'GROUPS_WRITE',
      phrases: {
        en: [`${EN_SEND} (a) group message (saying|that says) {text}`, `${EN_SEND} (a) message [to|in] [this|the] group (saying|that says) {text}`, '[tell|message] [this|the] group (that) {text}'],
        fr: [`${FR_SEND} (un) message de groupe (disant|pour dire) {text}`, `${FR_SEND} (un) message [à ce|au|dans ce|dans le] groupe (disant|pour dire) {text}`, '[dis|dire|dites] [à ce|au] groupe (que) {text}'],
      },
      run: (ctx, s) => ctx.call('groups.message', s['text']),
    },
    {
      id: 'groups.meeting.new', module: 'groups', writes: true, authority: 'GROUPS_WRITE',
      phrases: {
        en: [`${EN_PLAN} (called|named|titled|about) {title} tomorrow at {hour:number} (o clock|h|hours)`],
        fr: [`${FR_PLAN} (appelée|nommée|intitulée|sur) {title} demain à {hour:number} (h|heure|heures)`],
      },
      run: (ctx, s) => ctx.call('groups.meeting.new', s['title'], s['hour']),
    },
    {
      // Without a date the meeting cannot be saved: the form opens with the title filled in.
      id: 'groups.meeting.form.titled', module: 'groups', authority: 'GROUPS_WRITE',
      phrases: { en: [`${EN_PLAN} (called|named|titled|about) {title}`], fr: [`${FR_PLAN} (appelée|nommée|intitulée|sur) {title}`] },
      run: (ctx, s) => ctx.call('groups.meeting.form', s['title']),
    },
    {
      id: 'groups.meeting.form', module: 'groups', authority: 'GROUPS_WRITE',
      phrases: { en: [`${EN_PLAN}`, 'open (the) group meeting form'], fr: [`${FR_PLAN}`] },
      run: ctx => ctx.call('groups.meeting.form'),
    },
    {
      id: 'groups.rename', module: 'groups', writes: true, authority: 'GROUPS_WRITE',
      phrases: {
        en: ['rename [this|the] group (to|as) {name}'],
        fr: ['[renomme|renommer|renommez] [ce|le] groupe (en) {name}'],
      },
      run: (ctx, s) => ctx.call('groups.rename', s['name']),
    },
    {
      id: 'groups.edit', module: 'groups', authority: 'GROUPS_WRITE',
      phrases: { en: ['[edit|modify] [this|the] group'], fr: ['[modifie|modifier|modifiez] [ce|le] groupe'] },
      run: ctx => ctx.call('groups.edit'),
    },
    {
      // Opens the page's own confirmation dialog; nothing is deleted until the user confirms there.
      id: 'groups.delete.this', module: 'groups', writes: true, authority: 'GROUPS_DELETE',
      phrases: { en: ['[delete|remove] this group'], fr: ['[supprime|supprimer|supprimez|efface|effacer] ce groupe'] },
      run: ctx => ctx.call('groups.delete'),
    },
    {
      id: 'groups.delete', module: 'groups', writes: true, authority: 'GROUPS_DELETE',
      phrases: { en: ['[delete|remove] (the) group {name}'], fr: ['[supprime|supprimer|supprimez|efface|effacer] (le) groupe {name}'] },
      run: async (ctx, s) => { await ctx.go('/groups'); await ctx.call('groups.delete', s['name']); },
    },
  ];
}
