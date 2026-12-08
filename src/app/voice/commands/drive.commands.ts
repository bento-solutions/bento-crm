import { VoiceCommand } from '../voice-parser';

const ROUTE = '/drive';
const READ = 'FILES_READ';
const WRITE = 'FILES_WRITE';

const EN_SHOW = '[show|list|display|filter] (me) (the|all|all the)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister|filtre|filtrer] (moi) (les|tous les)';
const EN_NEW = '[create|add|new|make] (a|a new|new)';
const FR_NEW = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau] (un|un nouveau|nouveau)';
const EN_THIS = '(this|the|the current)';
const FR_DEL = '[supprime|supprimer|supprimez|efface|effacer]';
const FR_MOVE = '[déplace|déplacer|déplacez]';
const FR_RENAME = '[renomme|renommer|renommez]';

/**
 * Drive (/drive): folders, files with tags and a contact, search, upload, preview and share links.
 * "Open the drive" is a navigation command already. A file is found by name in the list on screen, else in the whole drive.
 */
export function driveCommands(): VoiceCommand[] {
  return [
    // Folders.
    {
      id: 'drive.root', module: 'drive', authority: READ,
      phrases: {
        en: ['[open|go to|show|back to|go back to] (the) [root folder|drive root|root of the drive|top folder]'],
        fr: ['[ouvre|ouvrir|affiche|afficher|va à|aller à|retour à|reviens à|revenir à] (la|le) [racine du drive|dossier racine|racine des documents]'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('drive.root'); },
    },
    {
      id: 'drive.folder.open', module: 'drive', authority: READ,
      phrases: {
        en: ['[open|show|go to|go into|enter] (me) (the) (drive) folder {name}'],
        fr: ['[ouvre|ouvrir|ouvrez|affiche|afficher|va dans|aller dans|entre dans|entrer dans] (moi) (le) dossier {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.folder.open', s['name']); },
    },
    {
      id: 'drive.folder.up', module: 'drive', authority: READ,
      phrases: {
        en: ['[open|go to|back to|go back to] (the) parent folder', 'go up (one|a) [folder|level]'],
        fr: ['[ouvre|ouvrir|va au|aller au|retour au|reviens au|revenir au] dossier parent', "[remonte|remonter|remontez] [d'un dossier|d'un niveau|au dossier parent]"],
      },
      run: ctx => ctx.call('drive.folder.up'),
    },
    {
      id: 'drive.folder.create', module: 'drive', writes: true, authority: WRITE,
      phrases: { en: [`${EN_NEW} (drive) folder {name}`], fr: [`${FR_NEW} dossier {name}`] },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.folder.create', s['name']); },
    },
    {
      id: 'drive.folder.form', module: 'drive', authority: WRITE,
      phrases: { en: [`${EN_NEW} (drive) folder`, 'open (the) new folder form'], fr: [`${FR_NEW} dossier`] },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('drive.folder.form'); },
    },
    {
      id: 'drive.folder.rename', module: 'drive', writes: true, authority: WRITE,
      phrases: { en: [`rename ${EN_THIS} folder (to|as) {name}`], fr: [`${FR_RENAME} (ce|le) dossier (en) {name}`] },
      run: (ctx, s) => ctx.call('drive.folder.rename', s['name']),
    },
    {
      id: 'drive.folder.rename.form', module: 'drive', authority: WRITE,
      phrases: { en: [`rename ${EN_THIS} folder`], fr: [`${FR_RENAME} (ce|le) dossier`] },
      run: ctx => ctx.call('drive.folder.rename'),
    },
    {
      id: 'drive.folder.move', module: 'drive', writes: true, authority: WRITE,
      phrases: {
        en: [`move ${EN_THIS} folder [to|into|under|inside] (the) (folder) {name}`],
        fr: [`${FR_MOVE} (ce|le) dossier [vers|dans|sous] (le) (dossier) {name}`],
      },
      run: (ctx, s) => ctx.call('drive.folder.move', s['name']),
    },
    {
      id: 'drive.folder.move.form', module: 'drive', authority: WRITE,
      phrases: { en: [`move ${EN_THIS} folder`], fr: [`${FR_MOVE} (ce|le) dossier`] },
      run: ctx => ctx.call('drive.folder.move'),
    },
    {
      id: 'drive.folder.delete', module: 'drive', writes: true, authority: WRITE,
      phrases: { en: [`[delete|remove] ${EN_THIS} folder`], fr: [`${FR_DEL} (ce|le) dossier`] },
      run: ctx => ctx.call('drive.folder.delete'),
    },

    // Search and filters.
    {
      id: 'drive.search', module: 'drive', authority: READ,
      phrases: {
        en: ['[search|find|look for] (for) {query} [in|among] (the) [drive|files|drive files]', '[search|filter] (the) [drive|files] for {query}'],
        fr: ['[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans|parmi] [le drive|les fichiers|les fichiers du drive]'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.search', s['query']); },
    },
    {
      id: 'drive.tag', module: 'drive', authority: READ,
      phrases: {
        en: [`${EN_SHOW} files [tagged|with the tag|with tag|by tag|labelled|labeled] {tag}`, 'filter (the) [files|drive] by (the) tag {tag}'],
        fr: [`${FR_SHOW} fichiers [avec l'étiquette|avec le tag|étiquetés|tagués|par étiquette|par tag] {tag}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.tag', s['tag']); },
    },
    {
      id: 'drive.contact', module: 'drive', authority: READ,
      phrases: {
        en: [`${EN_SHOW} files [of|for|from] (the) [contact|customer|client|supplier|vendor|partner] {name}`],
        fr: [`${FR_SHOW} fichiers [du|de la|de|pour le|pour la] [contact|client|cliente|fournisseur|partenaire] {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.contact', s['name']); },
    },
    {
      id: 'drive.clear', module: 'drive', authority: READ,
      phrases: {
        en: ['[clear|reset|remove] (the|all|all the) [file|files|drive] [filter|filters|search]'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (le|les|la) [filtre|filtres|recherche] [des fichiers|du drive]'],
      },
      run: ctx => ctx.call('drive.clear'),
    },

    // Files.
    {
      id: 'drive.upload', module: 'drive', authority: WRITE,
      phrases: {
        en: ['[upload|add|import] (a|some|new) [file|files] (to the drive|to this folder|into this folder|here)'],
        fr: ['[téléverse|téléverser|téléversez|dépose|déposer|ajoute|ajouter|importe|importer] [un fichier|des fichiers] (dans le drive|dans ce dossier|ici)'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('drive.upload'); },
    },
    {
      id: 'drive.file.preview', module: 'drive', authority: READ,
      phrases: {
        en: ['[open|preview|show|view] (me) (the) (drive) file {name}'],
        fr: ['[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer|prévisualise|prévisualiser] (moi) (le) fichier {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.preview', s['name']); },
    },
    {
      id: 'drive.file.download', module: 'drive', authority: READ,
      phrases: { en: ['download (the) (drive) file {name}'], fr: ['[télécharge|télécharger|téléchargez] (le) fichier {name}'] },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.download', s['name']); },
    },
    {
      id: 'drive.file.share', module: 'drive', authority: READ,
      phrases: {
        en: ['share (the) (drive) file {name}', '[open|show] (the) [share links|sharing links] of (the) file {name}'],
        fr: ['[partage|partager|partagez] (le) fichier {name}', '[ouvre|ouvrir|affiche|afficher] les liens de partage du fichier {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.share', s['name']); },
    },
    {
      id: 'drive.share.create.days', module: 'drive', writes: true, authority: WRITE,
      phrases: {
        en: ['[create|generate|make] (a|a new) [share link|sharing link|public link] (valid|that expires|expiring) [for|in] {n:number} days'],
        fr: ['[crée|créer|créez|génère|générer] (un|un nouveau) [lien de partage|lien public] (valable|valide|qui expire) [pour|pendant|de|dans] {n:number} jours'],
      },
      run: (ctx, s) => ctx.call('drive.share.create', s['n']),
    },
    {
      id: 'drive.share.create', module: 'drive', writes: true, authority: WRITE,
      phrases: {
        en: ['[create|generate|make] (a|a new) [share link|sharing link|public link]'],
        fr: ['[crée|créer|créez|génère|générer] (un|un nouveau) [lien de partage|lien public]'],
      },
      run: ctx => ctx.call('drive.share.create'),
    },
    {
      id: 'drive.file.edit', module: 'drive', authority: WRITE,
      phrases: { en: ['[edit|modify] (the) (drive) file {name}'], fr: ['[modifie|modifier|modifiez|édite|éditer] (le) fichier {name}'] },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.edit', s['name']); },
    },
    {
      id: 'drive.file.rename', module: 'drive', writes: true, authority: WRITE,
      phrases: { en: ['rename (the) file {name} [to|as] {to}'], fr: [`${FR_RENAME} (le) fichier {name} en {to}`] },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.rename', s['name'], s['to']); },
    },
    {
      id: 'drive.file.move', module: 'drive', writes: true, authority: WRITE,
      phrases: {
        en: ['move (the) file {name} [to|into|in] (the) folder {folder}'],
        fr: [`${FR_MOVE} (le) fichier {name} [vers|dans] le dossier {folder}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.move', s['name'], s['folder']); },
    },
    {
      id: 'drive.file.move.root', module: 'drive', writes: true, authority: WRITE,
      phrases: {
        en: ['move (the) file {name} [to|into] (the) [root|root folder|drive root|top folder]'],
        fr: [`${FR_MOVE} (le) fichier {name} [vers|à|dans] [la racine|le dossier racine|la racine du drive]`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.move', s['name']); },
    },
    {
      id: 'drive.file.tag', module: 'drive', writes: true, authority: WRITE,
      phrases: {
        en: ['[tag|label] (the) file {name} [with|as] {tag}', 'add (the) tag {tag} to (the) file {name}'],
        fr: ["[étiquette|étiqueter|tague|taguer] (le) fichier {name} [avec|comme] {tag}", "[ajoute|ajouter|ajoutez] [l'étiquette|le tag] {tag} au fichier {name}"],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.tag', s['name'], s['tag']); },
    },
    {
      id: 'drive.file.delete', module: 'drive', writes: true, authority: WRITE,
      phrases: { en: ['[delete|remove] (the) (drive) file {name}'], fr: [`${FR_DEL} (le) fichier {name}`] },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('drive.file.delete', s['name']); },
    },
    {
      id: 'drive.close', module: 'drive', authority: READ,
      phrases: {
        en: ['close (the) [file|file preview|preview|share links|sharing links|folder form|file form]'],
        fr: ["[ferme|fermer|fermez] (le|la|les|l') [fichier|aperçu|aperçu du fichier|prévisualisation|liens de partage]"],
      },
      run: ctx => ctx.call('drive.close'),
    },
  ];
}
