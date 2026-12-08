import { VoiceCommand } from '../voice-parser';
import { TRASH_TYPES, TrashType } from '../../shared/trash/trash';

interface TrashWords {
  route: string;
  query?: Record<string, string>;
  /** Plural and singular names, as alternatives. */
  en: string; enOne: string;
  fr: string; frOne: string;
}

/** Where each list lives, and how people name its records. */
const WORDS: Record<TrashType, TrashWords> = {
  partners: { route: '/partners', query: { tab: 'Customer' }, en: 'customers|clients|leads|prospects|suppliers|contacts|partners', enOne: 'customer|client|lead|prospect|supplier|contact|partner', fr: 'clients|prospects|fournisseurs|contacts|partenaires', frOne: 'client|cliente|prospect|fournisseur|contact|partenaire' },
  deals: { route: '/sales', query: { tab: 'deals' }, en: 'deals|opportunities', enOne: 'deal|opportunity', fr: 'affaires|opportunités', frOne: 'affaire|opportunité' },
  proposals: { route: '/sales', query: { tab: 'proposals' }, en: 'quotes|proposals|quotations', enOne: 'quote|proposal|quotation', fr: 'devis|propositions', frOne: 'devis|proposition' },
  purchaseOrders: { route: '/sales', query: { tab: 'pos' }, en: 'purchase orders|orders', enOne: 'purchase order', fr: 'bons de commande|commandes fournisseur', frOne: 'bon de commande|commande fournisseur' },
  invoices: { route: '/finance', query: { tab: 'Customer' }, en: 'invoices|bills', enOne: 'invoice|bill', fr: 'factures', frOne: 'facture' },
  payments: { route: '/finance', query: { tab: 'Payments' }, en: 'payments', enOne: 'payment', fr: 'paiements|règlements', frOne: 'paiement|règlement' },
  products: { route: '/inventory', en: 'products|items|articles', enOne: 'product|item|article', fr: 'produits|articles', frOne: 'produit|article' },
  tasks: { route: '/tasks', en: 'tasks|to dos', enOne: 'task|to do', fr: 'tâches', frOne: 'tâche' },
  tickets: { route: '/tickets', en: 'tickets|support tickets', enOne: 'ticket|support ticket', fr: 'tickets|demandes de support', frOne: 'ticket|demande de support' },
  campaigns: { route: '/marketing', en: 'campaigns', enOne: 'campaign', fr: 'campagnes', frOne: 'campagne' },
  brands: { route: '/settings/brands', en: 'brands', enOne: 'brand', fr: 'marques', frOne: 'marque' },
  businessTypes: { route: '/settings/categories', en: 'business types|activity types|industries', enOne: 'business type|activity type|industry', fr: "types d activité|secteurs d activité|secteurs", frOne: "type d activité|secteur d activité|secteur" },
  automationRules: { route: '/automation', en: 'automation rules|automations|rules', enOne: 'automation rule|automation|rule', fr: "règles d automatisation|automatisations|règles", frOne: "règle d automatisation|automatisation|règle" },
};

const EN_SHOW = 'show|open|display|list|see|view';
const FR_SHOW = 'affiche|afficher|affichez|ouvre|ouvrir|ouvrez|montre|montrer|montrez|liste|lister|voir';
const EN_DELETED = 'deleted|trashed|removed';
const FR_DELETED = 'supprimés|supprimées|supprimé|supprimée|effacés|effacées|à la corbeille|dans la corbeille';

/**
 * Trash and restore (PLAN.md row X-01): open the deleted records of a list, and restore one by name.
 * The pages' "Deleted" button provides `trash.<type>.open` and `trash.<type>.restore`.
 */
export function trashCommands(): VoiceCommand[] {
  return (Object.keys(WORDS) as TrashType[]).flatMap((type): VoiceCommand[] => {
    const w = WORDS[type];
    const authority = TRASH_TYPES[type].authorities;
    return [
      {
        id: `trash.${type}.open`, module: 'trash', authority,
        phrases: {
          en: [`[${EN_SHOW}] (me) (the|all the|my) [${EN_DELETED}] [${w.en}]`, `[${EN_SHOW}] (me) the [trash|bin|recycle bin] (of|for) (the) [${w.en}]`],
          fr: [`[${FR_SHOW}] (moi) (les|mes) [${w.fr}] [${FR_DELETED}]`, `[${FR_SHOW}] (moi) la corbeille [des|de] [${w.fr}]`],
        },
        run: async ctx => { await ctx.go(w.route, w.query); await ctx.call(`trash.${type}.open`); },
      },
      {
        id: `trash.${type}.restore`, module: 'trash', authority, writes: true,
        phrases: {
          en: [`[restore|recover|undelete|bring back] (the|my) (deleted) [${w.enOne}] {name}`],
          fr: [`[restaure|restaurer|restaurez|récupère|récupérer|récupérez] (le|la|l) [${w.frOne}] (supprimé|supprimée) {name}`],
        },
        run: async (ctx, s) => { await ctx.go(w.route, w.query); await ctx.call(`trash.${type}.restore`, s['name']); },
      },
    ];
  });
}
