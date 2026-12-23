/**
 * 289 — Calculs de la page /admin/revenue, sans NaN ni crédits vendus négatifs.
 *
 * La collection transactions mélange deux sortes de lignes, toutes en status 'succeeded' :
 *  - les VENTES (webhook Stripe, crédits accordés, invitations payées) : `amount` en centimes, crédits >= 0 ;
 *  - les DÉPENSES de crédits (chat direct, boost payé en crédits, débit) : PAS de `amount`, `amountChf` en francs,
 *    `creditsGranted` NÉGATIF. Cet argent a déjà été compté à l'achat des crédits : le recompter ferait un double
 *    comptage. Une dépense n'est donc jamais un revenu.
 * Avant : somme de tx.amount sur tout -> une seule dépense (amount absent) donnait NaN ; crédits vendus = achats
 * MOINS dépenses -> négatif dès qu'on dépensait plus qu'on n'achetait sur la période.
 */
export interface TransactionRevenu {
  amount?: unknown;
  amountChf?: unknown;
  creditsGranted?: unknown;
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Une dépense de crédits (débit) : jamais un revenu. */
export function estDepenseDeCredits(tx: TransactionRevenu): boolean {
  return fini(tx.creditsGranted) && tx.creditsGranted < 0;
}

/**
 * Montant ENCAISSÉ par cette ligne, en centimes, ou null s'il n'y en a pas (dépense de crédits, montant absent ou
 * illisible). `amount` (centimes) d'abord ; à défaut seulement, `amountChf` (francs) — jamais les deux.
 */
export function montantEncaisseCentimes(tx: TransactionRevenu): number | null {
  if (estDepenseDeCredits(tx)) return null;
  if (fini(tx.amount)) return tx.amount;
  if (fini(tx.amountChf)) return Math.round(tx.amountChf * 100);
  return null;
}

export interface StatsRevenus {
  revenusCentimes: number;      // somme des montants encaissés
  ventes: number;               // lignes avec un montant encaissé
  panierMoyenCentimes: number;  // revenus / ventes (0 sans vente)
  creditsVendus: number;        // somme des crédits POSITIFS seulement
  creditsDepenses: number;      // somme des crédits négatifs, en valeur absolue (information)
}

export function statsRevenus(txs: TransactionRevenu[]): StatsRevenus {
  let revenusCentimes = 0, ventes = 0, creditsVendus = 0, creditsDepenses = 0;
  for (const tx of txs) {
    const m = montantEncaisseCentimes(tx);
    if (m !== null) { revenusCentimes += m; ventes += 1; }
    if (fini(tx.creditsGranted)) {
      if (tx.creditsGranted > 0) creditsVendus += tx.creditsGranted;
      else creditsDepenses += -tx.creditsGranted;
    }
  }
  return { revenusCentimes, ventes, panierMoyenCentimes: ventes > 0 ? revenusCentimes / ventes : 0, creditsVendus, creditsDepenses };
}

/** « 25.00 CHF », ou « — » quand la ligne n'a pas de montant encaissé. */
export function formatMontant(tx: TransactionRevenu): string {
  const m = montantEncaisseCentimes(tx);
  return m === null ? '—' : (m / 100).toFixed(2) + ' CHF';
}

/** Colonne CSV : « 25.00 », ou vide. */
export function montantCsv(tx: TransactionRevenu): string {
  const m = montantEncaisseCentimes(tx);
  return m === null ? '' : (m / 100).toFixed(2);
}
