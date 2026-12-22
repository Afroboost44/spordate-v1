/**
 * 218 — NOUVEAU DESIGN DE RENCONTRE : les règles de navigation, en fonctions PURES.
 *
 * Rien n'est créé ici qui n'existait pas : la barre du bas commune (décision du coach, 21/12 10:01 :
 * Accueil, Publications, Chat, Live, Rencontre) pointe vers des pages qui existent déjà sur
 * afroboost.com ; les menus « ⋯ » ne font que regrouper des pages de Rencontre qui existent déjà.
 * Aucune page, aucune route, aucune fonction n'est retirée.
 */

export type NomIcone =
  | 'maison' | 'video' | 'chat' | 'casque' | 'coeur' | 'menu' | 'pts' | 'reglages' | 'partager' | 'aide'
  | 'bouclier' | 'personne' | 'cle' | 'camera' | 'lieu' | 'recherche' | 'fleche' | 'retour' | 'cloche' | 'cal'
  | 'croix' | 'qr';

export type Onglet = { id: 'accueil' | 'chat' | 'live' | 'rencontre'; label: string; cle: string; icone: NomIcone; href: string; dehors: boolean };

/** L'adresse d'afroboost.com. En mode intégré, c'est le même site : chemins relatifs. */
export function origineAfroboost(integre: boolean, origine?: string | null): string {
  if (integre) return '';
  return String(origine || 'https://afroboost.com').replace(/\/+$/, '');
}

/**
 * 257 — QUATRE onglets (maquettes validées par le coach le 22/12 à 19:09) : Accueil, Chat, Live,
 * Rencontre — la même barre que l'espace membre du site. « Publications » n'est plus un onglet :
 * le mur des publications est sur l'Accueil de l'espace (rien n'est retiré, la page existe).
 *
 * Avant 257 : les cinq onglets de la barre du bas. Les quatre premiers QUITTENT Rencontre (lien ordinaire, pas
 * le routeur Next) : ce sont des pages d'afroboost.com, déjà existantes :
 *   - Accueil       : `/`
 *   - Publications  : `/#mur-publications` (l'ancre du mur de publications de l'accueil)
 *   - Chat          : `/?chat=1` (ouvre le chat de l'accueil, consigne 224) — 252 : connecté, `/chat`
 *                     de Rencontre (conversations Rencontre), dans l'application
 *   - Live          : `/live`
 * « Rencontre » reste dans l'application : les activités pour un membre connecté, l'accueil sinon.
 */
export function ongletsBarre(ctx: { integre: boolean; origine?: string | null; connecte: boolean }): Onglet[] {
  const o = origineAfroboost(ctx.integre, ctx.origine);
  return [
    { id: 'accueil', cle: 'd218_barre_accueil', label: 'Accueil', icone: 'maison', href: `${o}/`, dehors: true },
    // 252 — UNE SEULE icône Chat : dans Rencontre (membre connecté), l'onglet ouvre les conversations
    // de Rencontre (/chat, routeur de l'application) ; l'icône de chat de l'en-tête est retirée.
    // Hors connexion, il ouvre le chat d'Afroboost comme avant (Rencontre /chat exige une session).
    ctx.connecte
      ? { id: 'chat', cle: 'd218_barre_chat', label: 'Chat', icone: 'chat', href: '/chat', dehors: false }
      : { id: 'chat', cle: 'd218_barre_chat', label: 'Chat', icone: 'chat', href: `${o}/?chat=1`, dehors: true },
    { id: 'live', cle: 'd218_barre_live', label: 'Live', icone: 'casque', href: `${o}/live`, dehors: true },
    { id: 'rencontre', cle: 'd218_barre_rencontre', label: 'Rencontre', icone: 'coeur', href: ctx.connecte ? '/activities' : '/', dehors: false },
  ];
}

export type ActionPoints = { id: string; label: string; cle?: string; icone: NomIcone; href: string };

/**
 * Le contenu des menus « ⋯ » (maquettes re-2 et re-3). Des PAGES EXISTANTES, rangées derrière une
 * icône pour garder l'écran épuré. Le test vérifie que chaque adresse correspond à une page du dépôt.
 */
export const ACTIONS_POINTS: Record<'accueil' | 'activites' | 'profil', ActionPoints[]> = {
  accueil: [
    { id: 'methode', cle: 'd218_pt_methode', label: 'Comment ça marche', icone: 'aide', href: '#method' },
    { id: 'activites', cle: 'd218_pt_activites', label: 'Les activités', icone: 'cal', href: '#activities' },
    { id: 'temoignages', cle: 'd218_pt_temoignages', label: 'Témoignages', icone: 'chat', href: '#stories' },
    { id: 'partenaires', cle: 'd218_pt_partenaires', label: 'Devenir partenaire', icone: 'lieu', href: '/partners' },
  ],
  activites: [
    { id: 'preferences', cle: 'd218_pt_preferences', label: 'Préférences', icone: 'reglages', href: '/preferences' },
    { id: 'inviter', cle: 'd218_pt_inviter', label: "Inviter quelqu'un", icone: 'partager', href: '/share' },
    { id: 'aide', cle: 'd218_pt_aide', label: 'Aide', icone: 'aide', href: '/help' },
  ],
  profil: [
    { id: 'selfie', cle: 'd218_pt_selfie', label: 'Vérifier mon selfie', icone: 'bouclier', href: '/profile/verify-selfie' },
    { id: 'bloques', cle: 'd218_pt_bloques', label: 'Personnes bloquées', icone: 'personne', href: '/profile/blocks' },
    { id: 'contacts', cle: 'd218_pt_contacts', label: 'Contacts de confiance', icone: 'personne', href: '/profile/contacts' },
    { id: 'preferences', cle: 'd218_pt_preferences_rencontre', label: 'Préférences de rencontre', icone: 'reglages', href: '/preferences' },
    { id: 'reglages', cle: 'd218_pt_reglages', label: 'Réglages', icone: 'reglages', href: '/settings' },
    { id: 'supprimer', cle: 'd218_pt_supprimer', label: 'Supprimer mon compte', icone: 'cle', href: '/profile/delete' },
  ],
};

/**
 * « Continuer avec mon compte Afroboost » (maquette re-5). Ce n'est PAS une nouvelle connexion :
 * c'est la route serveur EXISTANTE d'afroboost.com (`/api/spordate/enter`) qui signe le pont et
 * revient ici déjà connecté. La sécurité reste entièrement côté serveur (`/api/bridge/verify`).
 * Seulement en mode intégré (même site) ; sur le domaine autonome, rien n'est proposé.
 */
export function urlCompteAfroboost(integre: boolean, suite = '/activities'): string | null {
  if (!integre) return null;
  const next = suite && suite.startsWith('/') && !suite.startsWith('//') ? suite : '/activities';
  return `/api/spordate/enter?next=${encodeURIComponent(next)}`;
}
