/**
 * 326 (GO du coach, 24/12) — « Activités » selon l'ENTRÉE.
 *
 *  - Entrée par l'espace membre d'Afroboost (onglet SporDate de l'espace) : l'adresse porte le repère
 *    « depuis=espace » (dans `next`, voir utils/spordateHandoff.js d'Afroboost). SporDate le garde pour
 *    l'ONGLET (sessionStorage) : « Activités » montre UNIQUEMENT les cours Afroboost du coach du membre.
 *  - Entrée directe (afroboost.com/rencontre tapé, lien partagé, vitrine) : activités partenaires, comme avant.
 *
 * Le repère n'est qu'un AIGUILLAGE d'affichage, jamais une preuve : le coach n'est JAMAIS lu dans l'adresse.
 * La liste vient de POST /api/duo259/cours, qui tire le coach de la session d'espace SIGNÉE (jeton + code +
 * membre vérifiés côté serveur). Un repère forgé sans session d'espace ne montre rien : la route répond 403.
 *
 * Fermer l'onglet efface le repère (sessionStorage). Une nouvelle entrée par le pont sans repère, ou un
 * chargement de l'accueil de SporDate sans repère, l'efface aussi : c'est une entrée directe.
 */
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { lireSessionEspace } from '@/lib/duo259/espace';
import { origineAfroboost } from '@/lib/design218/navigation';

export const CLE_ENTREE_326 = 'sd326-entree';
export const VALEUR_ESPACE_326 = 'espace';

type Decision = 'espace' | 'effacer' | 'garder';

function repereDans(requete: string): boolean {
  try { return new URLSearchParams(requete).get('depuis') === VALEUR_ESPACE_326; } catch { return false; }
}

/** PURE — que faire du repère, d'après l'adresse chargée. */
export function decisionEntree(search: string, chemin: string, basePath = ''): Decision {
  const p = new URLSearchParams(search || '');
  if (p.get('depuis') === VALEUR_ESPACE_326) return 'espace';
  const next = p.get('next') || '';
  const q = next.indexOf('?');
  if (q >= 0 && repereDans(next.slice(q + 1).split('#')[0])) return 'espace';
  // 327 — page préparée par l'espace membre (`/discovery?pont327=1`, voir BridgeAutoLogin) : seule l'espace la demande.
  if (p.has('pont327')) return 'espace'; // toute valeur (1, ou 2 pour le passage du 330)
  // Arrivée par le pont (jeton `t`) SANS repère : une entrée qui ne vient pas de l'espace.
  if (p.get('t')) return 'effacer';
  // Accueil de SporDate chargé sans repère (adresse tapée) : entrée directe.
  const base = (basePath || '').replace(/\/+$/, '');
  const c = (chemin || '/').replace(/\/+$/, '') || '/';
  if (c === (base || '/') || c === '/') return 'effacer';
  return 'garder';
}

/** PURE — le mode de la page « Activités ». */
export function modeActivites(ctx: { integre: boolean; repere: string | null; sessionEspace: boolean }): 'coach' | 'partenaires' {
  return ctx.integre && ctx.repere === VALEUR_ESPACE_326 && ctx.sessionEspace ? 'coach' : 'partenaires';
}

/** Note l'entrée de cette page (idempotent) et retire « depuis » de la barre d'adresse. */
export function noterEntree(): void {
  if (typeof window === 'undefined') return;
  try {
    // 327 — page préparée par le navigateur : ce qu'elle range pour l'onglet peut être oublié à l'affichage.
    // On note donc l'entrée une seconde fois, au moment où la page préparée s'affiche.
    const doc = document as Document & { prerendering?: boolean };
    if (doc.prerendering) doc.addEventListener('prerenderingchange', () => noterEntree(), { once: true });
  } catch { /* rien */ }
  try {
    const d = decisionEntree(window.location.search, window.location.pathname, process.env.NEXT_PUBLIC_BASE_PATH || '');
    if (d === 'espace') window.sessionStorage.setItem(CLE_ENTREE_326, VALEUR_ESPACE_326);
    else if (d === 'effacer') window.sessionStorage.removeItem(CLE_ENTREE_326);
    const u = new URL(window.location.href);
    if (u.searchParams.has('depuis')) {
      u.searchParams.delete('depuis');
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    }
  } catch { /* stockage indisponible : entrée directe (partenaires) */ }
}

/** Entrée par l'espace ET session d'espace vivante (lu après le montage, jamais au rendu serveur). */
export function entreeParEspace(): boolean {
  if (typeof window === 'undefined') return false;
  noterEntree();
  let repere: string | null = null;
  try { repere = window.sessionStorage.getItem(CLE_ENTREE_326); } catch { repere = null; }
  return modeActivites({ integre: EN_MODE_INTEGRE, repere, sessionEspace: lireSessionEspace() !== null }) === 'coach';
}

/** PURE — l'adresse de l'espace du membre (code de SA session ; l'accès reste contrôlé par le site). */
export function urlEspaceMembre(code: string | null | undefined, integre: boolean = EN_MODE_INTEGRE,
  origine: string | null | undefined = process.env.NEXT_PUBLIC_AFROBOOST_ORIGIN): string {
  const o = origineAfroboost(integre, origine);
  const c = String(code || '').trim();
  return /^[A-Za-z0-9-]{3,40}$/.test(c) ? `${o}/espace/${encodeURIComponent(c)}` : `${o}/`;
}
