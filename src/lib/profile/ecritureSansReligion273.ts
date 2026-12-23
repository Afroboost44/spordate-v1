/**
 * 273 lot 4 — revue de sécurité : la religion (donnée sensible, ABANDONNÉE par le coach le 23/12) ne doit
 * plus JAMAIS être écrite par le code, et la valeur déjà en base ne doit pas être effacée sans son accord.
 *
 * Avant, /profile et /preferences réécrivaient les maps ENTIÈRES (`profileExtras: {...}`,
 * `matchingPreferences: {...}` via updateDoc) : retirer simplement la clé aurait donc SUPPRIMÉ la valeur
 * à la prochaine sauvegarde. Ce module écrit la map CHAMP PAR CHAMP (« profileExtras.height »…) :
 *   - les clés interdites (religion, religions) ne sont jamais écrites NI effacées : la valeur
 *     existante reste telle quelle, en attendant la décision du coach (scripts/religion-273.ts) ;
 *   - une clé vidée par le membre est effacée (comportement d'avant conservé), via le marqueur de
 *     suppression fourni par l'appelant (deleteField() de Firestore ; injecté pour rester testable).
 */

export const CLES_INTERDITES_273: ReadonlySet<string> = new Set(['religion', 'religions']);

const vide = (v: unknown) => v === undefined || v === null || v === '';

export function ecritureMapSansReligion273(
  prefixe: 'profileExtras' | 'matchingPreferences',
  nouvelle: Record<string, unknown> | null | undefined,
  avant: Record<string, unknown> | null | undefined,
  marqueurSuppression: () => unknown,
): Record<string, unknown> {
  const sortie: Record<string, unknown> = {};
  const n = nouvelle || {};
  for (const [k, v] of Object.entries(n)) {
    if (CLES_INTERDITES_273.has(k) || vide(v)) continue;
    sortie[`${prefixe}.${k}`] = v;
  }
  for (const k of Object.keys(avant || {})) {
    if (CLES_INTERDITES_273.has(k)) continue;
    if (vide(n[k])) sortie[`${prefixe}.${k}`] = marqueurSuppression();
  }
  return sortie;
}
