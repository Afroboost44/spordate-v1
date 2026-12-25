/**
 * 241 — RETOUR « LÀ D'OÙ L'ON VIENT » (mode intégré, afroboost.com/rencontre).
 *
 * Avant : le bouton « ← Afroboost » menait toujours à « / » (l'accueil du site). Un membre venu
 * de son espace (/espace/…) se retrouvait sur la page d'accueil, pas dans son espace.
 *
 * Maintenant : à l'entrée dans Rencontre (chargement complet de la page), on retient la page
 * d'Afroboost qui a ouvert Rencontre (document.referrer, même origine, hors /rencontre et hors
 * /api). Le bouton retour y ramène. Sans page connue (lien direct, autre site, référent masqué) :
 * repli sur « / », comme avant.
 *
 * Note : après la redirection 302 de /api/spordate/enter, le référent reste la page qui a lancé
 * la navigation (l'espace membre) — c'est le comportement standard des navigateurs.
 * Fonctions pures + petite enveloppe sessionStorage (par onglet), aucun appel réseau.
 */

export const CLE_RETOUR_ORIGINE = 'rencontre-retour-origine';

/** Renvoie le chemin (+ requête + ancre) à retenir, ou null si le référent ne convient pas. */
export function origineDepuisReferent(referent: string, origine: string, basePath: string): string | null {
  if (!referent || !origine) return null;
  let u: URL;
  try { u = new URL(referent); } catch { return null; }
  if (u.origin !== origine) return null; // autre site : jamais de redirection ouverte
  const base = (basePath || '').replace(/\/+$/, '');
  const chemin = u.pathname || '/';
  if (base && (chemin === base || chemin.startsWith(base + '/'))) return null; // déjà dans Rencontre
  if (chemin === '/api' || chemin.startsWith('/api/')) return null;
  return chemin + u.search + u.hash;
}

/** Valide une adresse relue du stockage : chemin local seulement (pas de « //hote »). */
export function adresseRetourSure(valeur: string | null | undefined): string {
  if (!valeur || typeof valeur !== 'string') return '/';
  if (!valeur.startsWith('/') || valeur.startsWith('//') || valeur.startsWith('/\\')) return '/';
  return valeur;
}

/** À appeler une fois au montage, côté navigateur. */
export function memoriserOrigine(basePath: string): void {
  try {
    // 330 : dans le cadre de l'espace (aucun Referer envoyé), la page d'origine est celle qui contient le cadre
    // (lue dans le navigateur, rien ne part au serveur).
    let referent = document.referrer;
    try { if (window.self !== window.top && window.parent.location.origin === window.location.origin) referent = window.parent.location.href; } catch { /* autre site : référent normal */ }
    const trouve = origineDepuisReferent(referent, window.location.origin, basePath);
    if (trouve) window.sessionStorage.setItem(CLE_RETOUR_ORIGINE, trouve);
  } catch { /* stockage indisponible : repli « / » */ }
}

/** Adresse du bouton retour (toujours un chemin local). */
export function lireAdresseRetour(): string {
  try { return adresseRetourSure(window.sessionStorage.getItem(CLE_RETOUR_ORIGINE)); } catch { return '/'; }
}

/* ─────────────────────────────────────────────────────────────────────────────────────────────
 * 252 — RETOUR DANS LES SOUS-PAGES : la pile des pages de Rencontre visitées dans cet onglet.
 * Sur la première page de Rencontre, le retour ramène à Afroboost (l'origine) ; plus loin, il
 * revient à la page de Rencontre précédente (historique du navigateur), jamais à l'accueil.
 * ───────────────────────────────────────────────────────────────────────────────────────────── */
export const CLE_PILE = 'rencontre-pile';
const PILE_MAX = 30;

/** Nouvelle pile après l'arrivée sur `chemin` : retour arrière détecté (= avant-dernier) -> on dépile. */
export function pileApres(pile: string[], chemin: string): string[] {
  const p = Array.isArray(pile) ? pile.filter((x) => typeof x === 'string') : [];
  if (!chemin) return p;
  if (p[p.length - 1] === chemin) return p;
  if (p.length >= 2 && p[p.length - 2] === chemin) return p.slice(0, -1);
  return [...p, chemin].slice(-PILE_MAX);
}

/** Où mène le bouton retour : la page précédente de Rencontre, sinon l'origine (Afroboost). */
export function cibleRetour(pile: string[]): 'historique' | 'origine' {
  return Array.isArray(pile) && pile.length >= 2 ? 'historique' : 'origine';
}

export function lirePile(): string[] {
  try { const v = JSON.parse(window.sessionStorage.getItem(CLE_PILE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function noterPassage(chemin: string): string[] {
  const p = pileApres(lirePile(), chemin);
  try { window.sessionStorage.setItem(CLE_PILE, JSON.stringify(p)); } catch { /* sans stockage : origine */ }
  return p;
}

/** Nouvelle entrée dans Rencontre (page du pont) : la pile repart de zéro. */
export function viderPile(): void {
  try { window.sessionStorage.removeItem(CLE_PILE); } catch { /* rien */ }
}

/* ─────────────────────────────────────────────────────────────────────────────────────────────
 * 252 — « Mon profil » vit dans l'espace membre d'Afroboost. Décision du coach (22/12) : photos et
 * accroches dans l'espace, infos sensibles dans « Infos Rencontre » (/profile/infos). Renvoi ALLUMÉ par
 * défaut ; NEXT_PUBLIC_PROFIL_DANS_ESPACE=0 l'éteint.
 * L'adresse n'est connue que si l'on vient d'un espace membre (/espace/<code>) ; sinon null et la page
 * profil de Rencontre reste affichée — rien ne disparaît.
 * ───────────────────────────────────────────────────────────────────────────────────────────── */
export const ANCRE_MON_PROFIL = '#mon-profil';

export function profilDansEspaceActif(integre: boolean, drapeau: string | undefined): boolean {
  // 252 — allumé par défaut (décision du coach, 22/12) ; « 0 » l'éteint (retour arrière sans code).
  return integre && (drapeau || '').trim() !== '0';
}

/** Depuis une adresse de retour (déjà sûre) : l'espace membre + l'ancre « Mon profil », ou null. */
export function adresseMonProfil(retour: string): string | null {
  const m = /^\/espace\/([A-Za-z0-9_-]{2,64})(?=[/?#]|$)/.exec(retour || '');
  return m ? `/espace/${m[1]}${ANCRE_MON_PROFIL}` : null;
}
