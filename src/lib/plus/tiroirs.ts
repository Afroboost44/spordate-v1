/**
 * 184 — « PLUS » EN TIROIRS, côté Rencontre : quel écran EXISTANT va dans quel tiroir.
 *
 * Ce module ne donne aucun droit et ne crée aucun écran : chaque page garde sa propre garde. Titres et ordre sont ceux
 * d'afroboost.com (`frontend/src/utils/tiroirsPlus.js`) : membre = Mes séances, Ma formule, Mes accès, Inviter, Réglages,
 * Compte ; sans formule (pas de Premium) = Mes accès, Inviter, Réglages, Compte, avec les mêmes outils ;
 * partenaire ou administrateur = Mes accès, Offres, Paiements, Réglages, (Administration), Compte.
 */
export type Textes = readonly [fr: string, en: string, de: string];
export type ModeTiroirs = 'eteint' | 'admin' | 'tous';
export type Icone = 'calendar' | 'card' | 'grid' | 'gift' | 'send' | 'settings' | 'shield' | 'user';
export type Outil = {
  id: string; label: Textes; aide: Textes;
  /** Une page de Rencontre (`href`), une page d'Afroboost (`dehors`), ou la déconnexion (`action`). */
  href?: string; dehors?: boolean; action?: 'deconnexion';
};
export type Tiroir = { id: string; label: Textes; icone: Icone; outils: Outil[] };
/** `formule` : la personne a Premium. Change le rangement seulement, aucun droit. */
export type Compte = { partenaire: boolean; admin: boolean; formule: boolean; decouverte: boolean; integre: boolean };

/** Réglage `settings/features.tiroirsPlus`. Absent ou inconnu = éteint. */
export function modeTiroirs(brut: unknown): ModeTiroirs {
  return brut === 'admin' || brut === 'tous' ? brut : 'eteint';
}

/** Éteint pour tous, puis l'administrateur seul, puis toute personne connectée. Jamais un visiteur. */
export function tiroirsVisibles(mode: ModeTiroirs, compte: { connecte: boolean; role?: string | null }): boolean {
  return compte.connecte && (mode === 'tous' || (mode === 'admin' && compte.role === 'admin'));
}

export function dansLaLangue(textes: Textes, langue: string): string {
  return textes[langue === 'en' ? 1 : langue === 'de' ? 2 : 0];
}

const o = (id: string, href: string, label: Textes, aide: Textes): Outil => ({ id, href, label, aide });

const ACTIVITES = o('activites', '/activities', ['Activités', 'Activities', 'Aktivitäten'], ['Trouver une activité et réserver.', 'Find an activity and book.', 'Eine Aktivität finden und buchen.']);
const FORMULE = [
  o('premium', '/premium', ['Premium', 'Premium', 'Premium'], ['Ce que Premium ajoute, et son prix.', 'What Premium adds, and its price.', 'Was Premium bietet und kostet.']),
  o('credits', '/payment', ['Crédits', 'Credits', 'Guthaben'], ['Acheter des crédits.', 'Buy credits.', 'Guthaben kaufen.']),
];
const INVITER = [
  o('partager', '/share', ['Partager', 'Share', 'Teilen'], ['Envoyer le lien à tes amis.', 'Send the link to your friends.', 'Den Link an Freunde senden.']),
  o('contacts', '/profile/contacts', ['Inviter mes contacts', 'Invite my contacts', 'Kontakte einladen'], ['Une personne à la fois, ou plusieurs.', 'One person at a time, or several.', 'Eine Person oder mehrere.']),
  o('createur', '/creator/dashboard', ['Créateur', 'Creator', 'Creator'], ['Ton lien de parrainage et tes gains.', 'Your referral link and earnings.', 'Dein Empfehlungslink und deine Einnahmen.']),
];
const DEVENIR_PARTENAIRE = o('partenaire', '/partner/register', ['Devenir partenaire', 'Become a partner', 'Partner werden'], ['Proposer tes activités.', 'Offer your activities.', 'Deine Aktivitäten anbieten.']);

const REGLAGES = [
  o('notifications', '/notifications', ['Notifications', 'Notifications', 'Mitteilungen'], ['Ce que tu as reçu.', 'What you received.', 'Was du erhalten hast.']),
  o('preferences', '/preferences', ['Préférences de rencontre', 'Dating preferences', 'Dating-Einstellungen'], ['Qui tu veux rencontrer.', 'Who you want to meet.', 'Wen du treffen möchtest.']),
  o('parametres', '/settings', ['Langue, alertes et pause', 'Language, alerts and pause', 'Sprache, Hinweise und Pause'], ['Changer de langue, choisir tes alertes, mettre ton profil en pause.', 'Change language, choose alerts, pause your profile.', 'Sprache ändern, Hinweise wählen, Profil pausieren.']),
];
const COMPTE = [
  o('profil', '/profile', ['Mon profil', 'My profile', 'Mein Profil'], ['Photos, présentation, sports et danses.', 'Photos, bio, sports and dances.', 'Fotos, Vorstellung, Sport und Tanz.']),
  o('verifier', '/profile/verify-selfie', ['Vérifier mon profil', 'Verify my profile', 'Profil bestätigen'], ['Une photo prise sur le moment.', 'A photo taken right now.', 'Ein Foto direkt aufnehmen.']),
  o('bloques', '/profile/blocks', ['Personnes bloquées', 'Blocked people', 'Blockierte Personen'], ['Voir et débloquer.', 'See and unblock.', 'Ansehen und freigeben.']),
  o('aide', '/help', ['Aide', 'Help', 'Hilfe'], ['Les réponses aux questions.', 'Answers to questions.', 'Antworten auf Fragen.']),
  o('conditions', '/terms', ['Conditions d’utilisation', 'Terms of use', 'Nutzungsbedingungen'], ['Les règles du site.', 'The site rules.', 'Die Regeln der Seite.']),
  o('confidentialite', '/privacy', ['Confidentialité', 'Privacy', 'Datenschutz'], ['Ce que nous faisons de tes données.', 'What we do with your data.', 'Was wir mit deinen Daten machen.']),
  o('mentions', '/legal', ['Mentions légales', 'Legal notice', 'Impressum'], ['Qui édite le site.', 'Who publishes the site.', 'Wer die Seite betreibt.']),
  o('supprimer', '/profile/delete', ['Supprimer mon compte', 'Delete my account', 'Konto löschen'], ['Une confirmation est demandée.', 'You will be asked to confirm.', 'Mit Bestätigung.']),
];
const DECONNEXION: Outil = { id: 'deconnexion', action: 'deconnexion', label: ['Se déconnecter', 'Log out', 'Abmelden'], aide: ['Quitter sur cet appareil.', 'Leave on this device.', 'Auf diesem Gerät abmelden.'] };

const ADMINISTRATION = [
  o('admin-coachs', '/admin/manage?onglet=partners', ['Coachs et partenaires', 'Coaches and partners', 'Coaches und Partner'], ['Demandes, accès et commissions.', 'Requests, access and commissions.', 'Anfragen, Zugänge und Provisionen.']),
  o('admin-comptes', '/admin/manage?onglet=users', ['Comptes', 'Accounts', 'Konten'], ['Une personne à la fois.', 'One person at a time.', 'Eine Person auf einmal.']),
  o('admin-tarifs', '/admin/manage?onglet=tarifs', ['Tarifs et crédits', 'Prices and credits', 'Preise und Guthaben'], ['Packs, prix et promotions.', 'Packs, prices and promotions.', 'Pakete, Preise und Aktionen.']),
  o('admin-statistiques', '/admin/revenue', ['Statistiques', 'Statistics', 'Statistiken'], ['Les ventes de Rencontre.', 'Sales on the dating site.', 'Verkäufe der Dating-Seite.']),
  o('admin-virements', '/admin/payouts', ['Demandes de virement', 'Payout requests', 'Auszahlungsanträge'], ['Ce que les partenaires attendent.', 'What partners are waiting for.', 'Worauf Partner warten.']),
  o('admin-moderation', '/admin/dashboard?onglet=ts-reports', ['Modération', 'Moderation', 'Moderation'], ['Signalements, avis, sanctions et historique.', 'Reports, reviews, sanctions and history.', 'Meldungen, Bewertungen, Sanktionen und Verlauf.']),
  o('admin-sites', '/admin/manage?onglet=site', ['Sites', 'Sites', 'Websites'], ['Accueil, découverte et logo.', 'Home, discovery and logo.', 'Startseite, Entdecken und Logo.']),
  o('admin-sports', '/admin/sports', ['Sports', 'Sports', 'Sportarten'], ['La liste des sports proposés.', 'The list of sports.', 'Die Liste der Sportarten.']),
  o('admin-maintenance', '/admin/manage?onglet=errors', ['Maintenance', 'Maintenance', 'Wartung'], ['Le journal des erreurs.', 'The error log.', 'Das Fehlerprotokoll.']),
];

/** PURE. Les tiroirs de ce compte, dans l'ordre. Un tiroir vide n'est pas rendu. */
export function tiroirsPour(c: Compte): Tiroir[] {
  const g = (id: string, label: Textes, icone: Icone, outils: Outil[]): Tiroir => ({ id, label, icone, outils });
  const pro = c.partenaire || c.admin;
  const acces: Outil[] = [
    ...(c.integre ? [{ id: 'afroboost', href: '/', dehors: true, label: ['Afroboost', 'Afroboost', 'Afroboost'] as Textes, aide: ['Revenir à ton espace Afroboost.', 'Back to your Afroboost space.', 'Zurück zu Afroboost.'] as Textes }] : []),
    ...(c.decouverte ? [o('rencontres', '/discovery', ['Rencontres', 'Dating', 'Dating'], ['Voir les profils.', 'See profiles.', 'Profile ansehen.'])] : []),
    o('messages', '/chat', ['Messages', 'Messages', 'Nachrichten'], ['Tes conversations.', 'Your conversations.', 'Deine Unterhaltungen.']),
    ...(pro || !c.formule ? [ACTIVITES] : []),
  ];
  const tous: Tiroir[] = pro ? [
    g('acces', ['Mes accès', 'My access', 'Meine Zugänge'], 'grid', acces),
    g('offres', ['Offres', 'Offers', 'Angebote'], 'gift', c.partenaire ? [
      o('offres', '/partner/offers', ['Activités Rencontre', 'My activities', 'Meine Aktivitäten'], ['Ce que tu proposes sur Rencontre.', 'What you offer here.', 'Was du hier anbietest.']),
      o('boost', '/partner/boost', ['Mise en avant', 'Promotion', 'Hervorhebung'], ['Faire voir une activité.', 'Make an activity visible.', 'Eine Aktivität sichtbar machen.']),
    ] : []),
    g('paiements', ['Paiements', 'Payments', 'Zahlungen'], 'card', [
      ...(c.partenaire ? [
        o('ventes', '/partner/dashboard', ['Ventes Rencontre', 'Sales', 'Verkäufe'], ['Réservations, présences et ventes.', 'Bookings, attendance and sales.', 'Buchungen, Anwesenheit und Verkäufe.']),
        o('virements', '/partner/wallet', ['Virements', 'Payouts', 'Auszahlungen'], ['Ton solde et tes demandes.', 'Your balance and requests.', 'Dein Guthaben und deine Anträge.']),
      ] : []),
      ...FORMULE, INVITER[2],
    ]),
    g('reglages', ['Réglages', 'Settings', 'Einstellungen'], 'settings', REGLAGES),
    g('administration', ['Administration', 'Administration', 'Verwaltung'], 'shield', c.admin ? ADMINISTRATION : []),
    g('compte', ['Compte', 'Account', 'Konto'], 'user', [COMPTE[0], INVITER[0], INVITER[1], ...COMPTE.slice(1), ...(c.partenaire ? [] : [DEVENIR_PARTENAIRE]), DECONNEXION]),
  ] : [
    g('seances', ['Mes séances', 'My sessions', 'Meine Kurse'], 'calendar', c.formule ? [ACTIVITES] : []),
    g('formule', ['Ma formule', 'My plan', 'Mein Abo'], 'card', c.formule ? FORMULE : []),
    g('acces', ['Mes accès', 'My access', 'Meine Zugänge'], 'grid', acces),
    g('inviter', ['Inviter', 'Invite', 'Einladen'], 'send', [...INVITER, DEVENIR_PARTENAIRE]),
    g('reglages', ['Réglages', 'Settings', 'Einstellungen'], 'settings', REGLAGES),
    g('compte', ['Compte', 'Account', 'Konto'], 'user', [COMPTE[0], ...(c.formule ? [] : FORMULE), ...COMPTE.slice(1), DECONNEXION]),
  ];
  return tous.filter((t) => t.outils.length > 0);
}

/** L'onglet demandé par `?onglet=`, s'il fait partie des onglets connus ; sinon celui par défaut. */
export function ongletDemande<T extends string>(recherche: string, connus: readonly T[], defaut: T): T {
  const voulu = new URLSearchParams(recherche).get('onglet');
  return connus.find((x) => x === voulu) ?? defaut;
}
