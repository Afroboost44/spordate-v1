/**
 * 276 — Étape 2 : les champs PRIVÉS quittent les documents lisibles par d'autres.
 *
 * `users/{uid}` est lisible par tout connecté (profil fini) et `partners/{id}` par TOUT LE MONDE
 * (pages publiques). Les champs ci-dessous n'ont rien à y faire : ils vivent désormais dans
 *   - users/{uid}/prive/compte          (propriétaire, admin, serveur)
 *   - partners/{id}/prive/coordonnees   (partenaire, admin, serveur)
 *
 * TRANSITION : tant que le script de migration (scripts/migrer-prive-276.ts) n'a pas tourné,
 * l'ancien champ peut encore exister. Toute LECTURE passe par `lireAvecRepli` (nouvel endroit
 * d'abord, ancien champ ensuite) ; toute ÉCRITURE va au nouvel endroit et efface l'ancien.
 *
 * Module PUR : aucune dépendance Firebase (utilisable navigateur, serveur et tests).
 */
export const SOUS_COLLECTION_PRIVE = 'prive';
export const DOC_PRIVE_USER = 'compte';
export const DOC_PRIVE_PARTNER = 'coordonnees';

/** Lot 1 des champs privés de `users` (273 §12.4). */
export const CHAMPS_PRIVES_USERS = [
  'selfieVerificationUrl',
  'selfieVerificationSubmittedAt',
  'fcmToken',
  'hiddenFromUids',
  'bioModeration',
  'leakFlagged',
] as const;

/**
 * Champs privés de `partners`. `email` et `address` RESTENT dans le document public, voir
 * 276-PRET.txt : l'adresse d'un lieu est affichée aux membres (Où pratiquer, rendez-vous) et
 * l'e-mail sert de clé de recherche à 17 requêtes et à la règle de création.
 */
export const CHAMPS_PRIVES_PARTNERS = ['phone', 'iban', 'ibanHolder', 'ibanUpdatedAt'] as const;

type Donnees = Record<string, unknown> | null | undefined;

/** Valeur au nouvel endroit si elle existe, sinon l'ancien champ (transition), sinon undefined. */
export function lireAvecRepli<T = unknown>(prive: Donnees, ancien: Donnees, champ: string): T | undefined {
  const p = prive?.[champ];
  if (p !== undefined && p !== null) return p as T;
  const a = ancien?.[champ];
  return a === undefined || a === null ? undefined : (a as T);
}
