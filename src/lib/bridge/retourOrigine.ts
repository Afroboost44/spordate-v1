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
    const trouve = origineDepuisReferent(document.referrer, window.location.origin, basePath);
    if (trouve) window.sessionStorage.setItem(CLE_RETOUR_ORIGINE, trouve);
  } catch { /* stockage indisponible : repli « / » */ }
}

/** Adresse du bouton retour (toujours un chemin local). */
export function lireAdresseRetour(): string {
  try { return adresseRetourSure(window.sessionStorage.getItem(CLE_RETOUR_ORIGINE)); } catch { return '/'; }
}
