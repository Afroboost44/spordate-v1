/**
 * 344 — Champs de la fiche Firestore settings/site qui ne doivent PLUS partir vers le navigateur.
 *
 * Les avis de l'accueil ont été retirés au 341 (ils étaient inventés). La fiche garde pourtant
 * testimonialsTitle et testimonial1..4 (Name, City, Text, Sport) : ces champs ne servent plus à
 * rien sur la page, mais l'accueil les sérialisait dans son HTML (prop initialSite). On les écarte
 * ici, côté serveur (HTML) comme côté client (temps réel), avant tout usage.
 *
 * Limite connue : la fiche reste lisible publiquement par Firestore (règle `allow read: if true`) ;
 * la seule correction complète est de vider ces champs dans la fiche (admin, partie B du 344).
 */

/** Vrai pour testimonialsTitle et testimonial1Name, testimonial2City… (toute clé « testimonial… »). */
export function estChampTemoignage344(cle: string): boolean {
  return /^testimonial/i.test(cle);
}

/** Garde les champs texte de la fiche, sauf les anciens témoignages. */
export function champsTextePublics344(data: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (typeof v === 'string' && !estChampTemoignage344(k)) out[k] = v;
  }
  return out;
}
