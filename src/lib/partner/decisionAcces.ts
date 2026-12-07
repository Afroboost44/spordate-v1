/**
 * SÉCURITÉ (consigne 041) — LA DÉCISION D'ACCÈS PARTENAIRE, PURE.
 *
 * Ce fichier ne dépend de RIEN (ni base, ni réseau, ni module serveur) : il peut être importé par une page du
 * navigateur (le gabarit partenaire s'en sert en repli) comme par le serveur. La recherche de la fiche et les accès à
 * la base vivent dans `acces.ts`, qui est réservé au serveur.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export type RaisonAcces = 'ok' | 'admin' | 'aucun_partenaire' | 'paiement_requis' | 'resilie' | 'en_attente_de_validation' | 'echu' | 'illisible';

function enMs(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  if (v instanceof Date) return v.getTime();
  const t = Date.parse(String(v));
  return Number.isNaN(t) ? NaN : t;
}

/**
 * LA DÉCISION, PURE. Même ordre que l'écran de connexion (paiement, résiliation, validation), plus la date de fin :
 * une date de fin passée ferme l'accès ; une date absente n'en fixe pas ; une date illisible ferme (jamais « par défaut »).
 */
export function deciderAccesPartenaire(partenaire: Record<string, any> | null | undefined, maintenantMs: number): { ok: boolean; raison: RaisonAcces } {
  if (!partenaire) return { ok: false, raison: 'aucun_partenaire' };
  const statut = String(partenaire.subscriptionStatus || '');
  if (statut === 'cancelled') return { ok: false, raison: 'resilie' };
  if (statut !== 'active') return { ok: false, raison: 'paiement_requis' };
  if (partenaire.isApproved !== true) return { ok: false, raison: 'en_attente_de_validation' };
  const fin = enMs(partenaire.subscriptionEnd);
  if (fin !== null && (Number.isNaN(fin) || fin <= maintenantMs)) return { ok: false, raison: 'echu' };
  return { ok: true, raison: 'ok' };
}
