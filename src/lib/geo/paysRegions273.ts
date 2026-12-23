/**
 * 273 lot 4 (consigne 299) — pays et régions du monde, EMBARQUÉS dans le code.
 *
 * Source : base libre Debian « iso-codes » (LGPL-2.1), via pycountry 24.6.1 :
 *   - pays    = ISO 3166-1 (249 entrées), noms français ;
 *   - régions = ISO 3166-2, niveau supérieur seulement (cantons suisses, régions françaises,
 *               régions du Cameroun, provinces et territoires du Canada…), noms français quand la
 *               base en a, sinon le nom officiel. Liste FERMÉE qui dépend du pays.
 * Aucun appel externe, aucun service payant : le fichier iso3166-fr.json est dans le dépôt.
 * Ce module n'est importé que par les pages qui affichent les listes (/preferences, /profile) ;
 * le filtre de Découverte ne compare que des codes (preferences273.ts) et ne charge pas ces données.
 */

import donnees from './iso3166-fr.json';

type Entree = [code: string, nom: string];
const D = donnees as unknown as { pays: Entree[]; regions: Record<string, Entree[]> };

export const PAYS_273: ReadonlyArray<Entree> = D.pays;

const NOMS_PAYS = new Map(D.pays);
const NOMS_REGIONS = new Map(Object.values(D.regions).flat());

export function estPays273(code: unknown): code is string {
  return typeof code === 'string' && NOMS_PAYS.has(code);
}

export function nomPays273(code: string | null | undefined): string {
  return (code && NOMS_PAYS.get(code)) || '';
}

/** Régions du pays (liste vide si le pays n'a pas de subdivision : la région est alors facultative). */
export function regionsDe273(pays: string | null | undefined): ReadonlyArray<Entree> {
  return (pays && D.regions[pays]) || [];
}

export function estRegionDe273(pays: string | null | undefined, region: unknown): region is string {
  return typeof region === 'string' && regionsDe273(pays).some(([c]) => c === region);
}

export function nomRegion273(code: string | null | undefined): string {
  return (code && NOMS_REGIONS.get(code)) || '';
}
