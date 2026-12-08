import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { adminCommands } from './admin.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The organization, users, teams and profile commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const own = new Set(adminCommands().map(c => c.id));
const commands = listed.some(c => own.has(c.id)) ? listed : [...listed, ...adminCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('organization, users, teams and profile voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with its module', () =>
    expect(adminCommands().filter(c => !c.id.startsWith(c.module + '.') || !/^(org|users|teams|profile)$/.test(c.module)).map(c => c.id)).toEqual([]));

  it('marks what changes data, and only uses the authorities the pages check', () => {
    const authorities = new Set(['ADMIN_ACCESS', 'USERS_READ', 'USERS_WRITE', 'TEAMS_CREATE', 'TEAMS_WRITE', 'TEAMS_DELETE']);
    expect(adminCommands().filter(c => c.authority && ![c.authority].flat().every(a => authorities.has(a))).map(c => c.id)).toEqual([]);
    for (const id of ['org.rename', 'users.form.save', 'users.role.manager', 'users.deactivate.confirm', 'users.invitation.revoke',
      'teams.create', 'teams.member.add', 'teams.member.remove', 'teams.lead', 'teams.delete.confirm', 'profile.name', 'profile.theme.dark']) {
      expect(adminCommands().find(c => c.id === id)?.writes, id).toBe(true);
    }
  });

  // Saying "change my password" may open the form; a password itself is never dictated, so no such phrase has a slot.
  it('never takes a password', () =>
    expect(adminCommands().filter(c => VOICE_LANGS.some(l => c.phrases[l].some(p => /password|mot de passe/i.test(p) && /\{/.test(p)))).map(c => c.id)).toEqual([]));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('show the organization metrics')).toEqual(['org.tab.metrics']);
    expect(ids('edit the organization profile')).toEqual(['org.edit']);
    expect(ids('rename the organization to Atlas Group')).toEqual(['org.rename']);
    expect(ids('set the industry to finance')).toEqual(['org.industry.Finance']);
    expect(ids('set the timezone to Africa Casablanca')).toEqual(['org.timezone']);
    expect(ids('start the fiscal year in march')).toEqual(['org.fiscal']);
    expect(ids('remove the company logo')).toEqual(['org.logo.remove']);
    expect(ids('open the invitation form')).toEqual(['users.invite.form']);
    expect(ids('invite a user by email')).toEqual(['users.invite.form']);
    expect(ids('invite a user called Amina Alaoui')).toEqual(['users.invite.named']);
    expect(ids('set the role to manager')).toEqual(['users.form.role.manager']);
    expect(ids('send the invitation')).toEqual(['users.form.save']);
    expect(ids('open the profile of Amina')).toEqual(['users.open']);
    expect(ids('edit the user Amina')).toEqual(['users.edit']);
    expect(ids('change the role of Amina to manager')).toEqual(['users.role.manager']);
    expect(ids('make Amina an admin')).toEqual(['users.role.admin']);
    expect(ids('deactivate the user Amina')).toEqual(['users.deactivate']);
    expect(ids('confirm the deactivation')).toEqual(['users.deactivate.confirm']);
    expect(ids('find the user Amina')).toEqual(['users.search']);
    expect(ids('show the managers')).toEqual(['users.filter.role.manager']);
    expect(ids('show the users of the team Casablanca Sales')).toEqual(['users.filter.team']);
    expect(ids('show the inactive users')).toEqual(['users.inactive.show']);
    expect(ids('clear the user filters')).toEqual(['users.filter.clear']);
    expect(ids('resend the invitation to Amina')).toEqual(['users.invitation.resend']);
    expect(ids('revoke the invitation of Amina')).toEqual(['users.invitation.revoke']);
    expect(ids('copy the invitation link for Amina')).toEqual(['users.invitation.copy']);
    expect(ids('create a team')).toEqual(['teams.form']);
    expect(ids('create a team called Casablanca Sales')).toEqual(['teams.form.named']);
    expect(ids('create a team called Casablanca Sales led by Amina')).toEqual(['teams.create']);
    expect(ids('show the members of the team Casablanca Sales')).toEqual(['teams.members.show']);
    expect(ids('add Youssef to the team Casablanca Sales')).toEqual(['teams.member.add']);
    expect(ids('remove Youssef from the team Casablanca Sales')).toEqual(['teams.member.remove']);
    expect(ids('make Youssef the lead of the team Casablanca Sales')).toEqual(['teams.lead']);
    expect(ids('delete the team Casablanca Sales')).toEqual(['teams.delete']);
    expect(ids('confirm the team deletion')).toEqual(['teams.delete.confirm']);
    expect(ids('show my preferences')).toEqual(['profile.tab.preferences']);
    expect(ids("show this user's activity")).toEqual(['profile.tab.activity.current']);
    expect(ids('change my name to Amina Alaoui')).toEqual(['profile.name']);
    expect(ids('change my job title to Sales Director')).toEqual(['profile.jobTitle']);
    expect(ids("change this user's phone number to 0661234567")).toEqual(['profile.phone.current']);
    expect(ids('turn off my mention notifications')).toEqual(['profile.notify.mention.off']);
    expect(ids('switch the theme to dark')).toEqual(['profile.theme.dark']);
    expect(ids('change the role of this user to viewer')).toEqual(['profile.role.viewer']);
    expect(ids('deactivate this account')).toEqual(['profile.deactivate']);
    expect(ids('open my security tab')).toEqual(['profile.tab.security']);
    expect(ids('change my password')).toEqual(['profile.password']);
    expect(ids('sign me out everywhere')).toEqual(['profile.signOutAll']);
    expect(ids('leave this organization')).toEqual(['profile.leaveOrg']);
    expect(ids('create a new organization')).toEqual(['shell.org.new']);
    expect(ids('switch to the organization Atlas Group')).toEqual(['shell.org.switch']);
    expect(ids("ouvre l'onglet sécurité", 'fr')).toEqual(['profile.tab.security']);
    expect(ids('change mon mot de passe', 'fr')).toEqual(['profile.password']);
    expect(ids('déconnecte moi partout', 'fr')).toEqual(['profile.signOutAll']);
    expect(ids("quitte l'organisation", 'fr')).toEqual(['profile.leaveOrg']);
    expect(ids('crée une nouvelle organisation', 'fr')).toEqual(['shell.org.new']);
    expect(ids("passe à l'organisation Atlas Group", 'fr')).toEqual(['shell.org.switch']);
    expect(ids("affiche les indicateurs de l'organisation", 'fr')).toEqual(['org.tab.metrics']);
    expect(ids("renomme l'organisation en Atlas Group", 'fr')).toEqual(['org.rename']);
    expect(ids('invite un utilisateur par email', 'fr')).toEqual(['users.invite.form']);
    expect(ids("envoie l'invitation", 'fr')).toEqual(['users.form.save']);
    expect(ids('change le rôle de Amina en administrateur', 'fr')).toEqual(['users.role.admin']);
    expect(ids("désactive l'utilisateur Amina", 'fr')).toEqual(['users.deactivate']);
    expect(ids('affiche les utilisateurs inactifs', 'fr')).toEqual(['users.inactive.show']);
    expect(ids("renvoie l'invitation de Amina", 'fr')).toEqual(['users.invitation.resend']);
    expect(ids('crée une équipe', 'fr')).toEqual(['teams.form']);
    expect(ids("ajoute Youssef à l'équipe Ventes Casablanca", 'fr')).toEqual(['teams.member.add']);
    expect(ids("nomme Youssef responsable de l'équipe Ventes Casablanca", 'fr')).toEqual(['teams.lead']);
    expect(ids("supprime l'équipe Ventes Casablanca", 'fr')).toEqual(['teams.delete']);
    expect(ids('affiche mes préférences', 'fr')).toEqual(['profile.tab.preferences']);
    expect(ids('change mon nom en Amina Alaoui', 'fr')).toEqual(['profile.name']);
    expect(ids('passe le thème en sombre', 'fr')).toEqual(['profile.theme.dark']);
  });

  it('leaves the pages, the language and the generic search to their own commands', () => {
    expect(ids('search for Atlas').some(id => own.has(id))).toBe(false);
    expect(ids('invite a user')).toEqual(['shell.invite']);
    expect(ids('open users').some(id => own.has(id))).toBe(false);
    expect(ids('open teams').some(id => own.has(id))).toBe(false);
    expect(ids('open my profile').some(id => own.has(id))).toBe(false);
    expect(ids('open the organization settings').some(id => own.has(id))).toBe(false);
    expect(ids('switch to french').some(id => own.has(id))).toBe(false);
  });
});
