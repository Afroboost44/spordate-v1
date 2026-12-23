/**
 * 273 lot 4 — Préférences de Découverte réellement appliquées (audit 273 §8).
 *
 * Avant : `matchingPreferences` était enregistré (/preferences) mais lu NULLE PART en Découverte,
 * et les pastilles de la maquette R8 (Tout / Partenaire de danse / … / Amour) n'avaient aucun champ.
 * Ce module, pur et testé, dit QUI reste dans la pile :
 *   - pastille : un profil n'apparaît sous « Partenaire de danse » que s'il l'a déclaré dans
 *     `intentions` (champ du propriétaire, écrit depuis /preferences) ; « Tout » ne filtre rien ;
 *   - genre    : `interestedIn` 'male' | 'female' garde seulement ce genre ; 'both' ou absent : tous ;
 *   - âge      : `ageRange` (18-99 = aucun filtre). Âge inconnu (date de naissance laissée « Plus
 *                tard », 274) : le profil est GARDÉ — on ne le punit pas d'une information manquante.
 * Non branchés ici (et donc jamais promis à l'écran) : distance (aucune coordonnée sur les
 * profils), pays, quartier, religion, origines, options Premium.
 *
 * Le compte des exclus sert à « Élargir ma recherche » (R8) : la ligne n'apparaît que si un de
 * ces filtres a réellement retiré quelqu'un.
 */

export const INTENTIONS_273 = ['danse', 'sport', 'amis', 'couple', 'amour'] as const;
export type Intention273 = (typeof INTENTIONS_273)[number];
export type Pastille273 = 'tout' | Intention273;

export const AGE_MIN_273 = 18;
export const AGE_MAX_273 = 99;

export function estPastille273(x: unknown): x is Pastille273 {
  return x === 'tout' || (INTENTIONS_273 as readonly unknown[]).includes(x);
}

/** Liste propre, sans doublon, dans l'ordre canonique ; tout le reste est ignoré. */
export function normaliserIntentions273(x: unknown): Intention273[] {
  if (!Array.isArray(x)) return [];
  return INTENTIONS_273.filter((i) => x.includes(i));
}

export interface PreferencesDecouverte273 {
  interestedIn?: 'male' | 'female' | 'both' | string;
  ageRange?: { min?: number; max?: number } | null;
}

export interface ProfilFiltrable273 {
  gender?: string;
  intentions?: unknown;
}

export interface ResultatFiltre273<T> {
  gardes: T[];
  /** Retirés par la pastille choisie. */
  exclusPastille: number;
  /** Retirés par le genre ou l'âge (préférences). */
  exclusPreferences: number;
}

/** Plage d'âge effective, ou null si elle ne filtre rien (18-99, absente ou incohérente). */
export function plageAge273(p: PreferencesDecouverte273 | null | undefined): { min: number; max: number } | null {
  const r = p?.ageRange;
  if (!r) return null;
  const min = Number.isFinite(r.min) ? Math.max(AGE_MIN_273, Number(r.min)) : AGE_MIN_273;
  const max = Number.isFinite(r.max) ? Math.min(AGE_MAX_273, Number(r.max)) : AGE_MAX_273;
  if (min > max) return null;
  if (min <= AGE_MIN_273 && max >= AGE_MAX_273) return null;
  return { min, max };
}

export function filtrerPreferences273<T extends ProfilFiltrable273>(
  profils: T[],
  prefs: PreferencesDecouverte273 | null | undefined,
  pastille: Pastille273,
  ageDe: (p: T) => number | null,
): ResultatFiltre273<T> {
  const genre = prefs?.interestedIn === 'male' || prefs?.interestedIn === 'female' ? prefs.interestedIn : null;
  const plage = plageAge273(prefs);
  let exclusPastille = 0;
  let exclusPreferences = 0;
  const gardes: T[] = [];
  for (const p of profils) {
    if (pastille !== 'tout' && !normaliserIntentions273(p.intentions).includes(pastille)) {
      exclusPastille++;
      continue;
    }
    if (genre && p.gender !== genre) {
      exclusPreferences++;
      continue;
    }
    if (plage) {
      const age = ageDe(p);
      if (age !== null && (age < plage.min || age > plage.max)) {
        exclusPreferences++;
        continue;
      }
    }
    gardes.push(p);
  }
  return { gardes, exclusPastille, exclusPreferences };
}

/** « Élargir ma recherche » : d'abord revenir à « Tout », puis ouvrir les préférences. */
export function actionElargir273(r: { exclusPastille: number; exclusPreferences: number }, pastille: Pastille273): 'tout' | 'preferences' | null {
  if (pastille !== 'tout' && r.exclusPastille > 0) return 'tout';
  if (r.exclusPreferences > 0) return 'preferences';
  return null;
}

/** Pagination de la lecture Découverte : pages de 50, au plus 4 (200 profils lus). */
export const TAILLE_PAGE_273 = 50;
export const PAGES_MAX_273 = 4;
export function continuerPagination273(taillePage: number, pagesLues: number): boolean {
  return taillePage >= TAILLE_PAGE_273 && pagesLues < PAGES_MAX_273;
}
