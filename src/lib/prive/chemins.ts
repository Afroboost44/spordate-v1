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
  // 287 — lot 2 : l'adresse e-mail et la date de naissance complète. L'âge reste public par l'année seule
  // (`birthYear`, voir CHAMP_ANNEE_PUBLIQUE) ; le serveur lit l'e-mail ici, puis sur Firebase Auth.
  'email',
  'birthDate',
] as const;

/** 287 — Seul reste public de la date de naissance : l'année (l'âge affiché en découle). */
export const CHAMP_ANNEE_PUBLIQUE = 'birthYear';

/** Année d'une date de naissance (Timestamp, {seconds}, Date, chaîne ISO), ou null. */
export function anneeDeNaissance(v: unknown): number | null {
  let d: Date | null = null;
  if (v instanceof Date) d = v;
  else if (v && typeof v === 'object' && typeof (v as { toDate?: () => Date }).toDate === 'function') d = (v as { toDate: () => Date }).toDate();
  else if (v && typeof v === 'object' && typeof (v as { seconds?: number }).seconds === 'number') d = new Date((v as { seconds: number }).seconds * 1000);
  else if (v && typeof v === 'object' && typeof (v as { _seconds?: number })._seconds === 'number') d = new Date((v as { _seconds: number })._seconds * 1000);
  else if (typeof v === 'string' && v) d = new Date(v);
  if (!d || isNaN(d.getTime())) return null;
  const a = d.getUTCFullYear();
  return a > 1900 && a <= new Date().getUTCFullYear() ? a : null;
}

/**
 * Champs privés de `partners`. `email` et `address` RESTENT dans le document public, voir
 * 276-PRET.txt : l'adresse d'un lieu est affichée aux membres (Où pratiquer, rendez-vous) et
 * l'e-mail sert de clé de recherche à 17 requêtes et à la règle de création.
 */
export const CHAMPS_PRIVES_PARTNERS = ['phone', 'iban', 'ibanHolder', 'ibanUpdatedAt'] as const;

/**
 * 287 — Revenus d'un partenaire : partners/{id}/prive/revenus (partenaire, admin, serveur ; écriture serveur seule).
 * CUMULS : additionnés entre le nouvel endroit et l'ancien champ public. Le serveur incrémente au nouvel endroit dès
 * la mise en ligne ; tant que la migration n'a pas tourné, l'ancien solde public existe encore et il COMPTE (le
 * « nouvel endroit d'abord » perdrait l'ancien solde). La migration ajoute l'ancien au nouveau puis l'efface.
 * VALEURS : le nouvel endroit gagne, sinon l'ancien champ (comme lireAvecRepli).
 */
export const DOC_REVENUS_PARTNER = 'revenus';
export const CHAMPS_REVENUS_CUMULS = ['balance', 'totalRevenue', 'commissionPaid', 'payoutCount'] as const;
export const CHAMPS_REVENUS_VALEURS = [
  'stripeAccountId', 'stripeChargesEnabled', 'stripePayoutsEnabled', 'stripeDetailsSubmitted', 'bankConnectedAt',
  'lastSaleAt', 'lastPayoutRequestAt',
] as const;
export const CHAMPS_REVENUS_PARTNERS = [...CHAMPS_REVENUS_CUMULS, ...CHAMPS_REVENUS_VALEURS] as const;

/** Les revenus lus : cumuls additionnés (nouvel endroit + ancien), valeurs au nouvel endroit d'abord. */
export function fusionnerRevenus(prive: Record<string, unknown> | null | undefined, ancien: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const c of CHAMPS_REVENUS_CUMULS) {
    const a = Number(prive?.[c] ?? 0); const b = Number(ancien?.[c] ?? 0);
    const s = (Number.isFinite(a) ? a : 0) + (Number.isFinite(b) ? b : 0);
    if (s !== 0 || (prive && c in prive) || (ancien && c in ancien)) out[c] = s;
  }
  for (const c of CHAMPS_REVENUS_VALEURS) {
    const v = lireAvecRepliInterne(prive, ancien, c);
    if (v !== undefined) out[c] = v;
  }
  return out;
}
function lireAvecRepliInterne(p: Record<string, unknown> | null | undefined, a: Record<string, unknown> | null | undefined, c: string) {
  const x = p?.[c]; if (x !== undefined && x !== null && x !== '') return x;
  const y = a?.[c]; return y === undefined || y === null || y === '' ? undefined : y;
}

type Donnees = Record<string, unknown> | null | undefined;

/** Valeur au nouvel endroit si elle existe, sinon l'ancien champ (transition), sinon undefined. */
export function lireAvecRepli<T = unknown>(prive: Donnees, ancien: Donnees, champ: string): T | undefined {
  const p = prive?.[champ];
  if (p !== undefined && p !== null) return p as T;
  const a = ancien?.[champ];
  return a === undefined || a === null ? undefined : (a as T);
}
