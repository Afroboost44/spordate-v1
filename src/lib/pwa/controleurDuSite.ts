/**
 * 327 (P1) — Service worker et rechargement, SporDate servi seul (spordateur) OU dans afroboost.com/rencontre.
 *
 * Dans afroboost.com (mode intégré), la portée « / » appartient au service worker d'AFROBOOST (/sw.js, qui affiche
 * aussi les notifications de Rencontre). Avant : SporDate enregistrait « /sw.js?v=<build> », une AUTRE adresse pour
 * la même portée -> le navigateur y voyait une mise à jour -> SporDate rechargeait (« Nouvelle version disponible »),
 * puis Afroboost réenregistrait « /sw.js » en revenant dans l'espace -> l'espace rechargeait à son tour.
 * Désormais :
 *   - mode intégré : on enregistre EXACTEMENT l'adresse d'Afroboost (aucune nouvelle installation) et SporDate n'a pas
 *     de SW à lui -> jamais de rechargement sur un changement de contrôleur ;
 *   - SporDate seul : son SW est /sw.js -> un changement de contrôleur ne recharge QUE si l'ancien était déjà le sien.
 */
export const SW_AFROBOOST = '/sw.js';

/** L'adresse à enregistrer. PURE. */
export function adresseSw(integre: boolean, buildId: string): string {
  if (integre) return SW_AFROBOOST;
  return buildId ? `/sw.js?v=${buildId}` : '/sw.js';
}

/** Le chemin du SW propre au site (null en mode intégré : SporDate n'en a pas). PURE. */
export function swDuSite(integre: boolean): string | null {
  return integre ? null : '/sw.js';
}

/** Recharger après un changement de contrôleur ? Seulement si l'ancien contrôleur était le SW du site. PURE. */
export function rechargerApresChangement(ancienScriptURL: string | null | undefined, sw: string | null): boolean {
  if (!ancienScriptURL || !sw) return false;
  try { return new URL(ancienScriptURL, 'http://local').pathname === sw; } catch { return false; }
}
