/**
 * 287 — Rattacher un compte Stripe Connect à une fiche partenaire, CÔTÉ SERVEUR uniquement.
 *
 * Avant : la page de retour Stripe écrivait elle-même stripeAccountId depuis le navigateur, avec un
 * accountId et un partnerId lus dans l'URL — n'importe qui pouvait y mettre le compte de son choix et
 * détourner les versements. Désormais :
 *   1. l'appelant est authentifié (jeton Firebase, vérifié par la route) ;
 *   2. il possède la fiche (trouverFichePartenaire : partner-<uid>, <uid>, ou adresse VÉRIFIÉE) ;
 *   3. le compte Stripe a été créé POUR cette fiche : metadata.partnerId de Stripe == docId de la fiche
 *      (posé par le serveur à la création), ou il est déjà le compte enregistré par le serveur ;
 *   4. seulement alors, écriture de partners/{id}/prive/revenus par l'Admin SDK.
 */
import type { Firestore } from 'firebase-admin/firestore';

export interface CompteStripe {
  id: string;
  metadata?: Record<string, string> | null;
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  details_submitted?: boolean;
}
export type LireCompteStripe = (accountId: string) => Promise<CompteStripe>;

export type ResultatConfirmation =
  | { ok: true; partnerId: string; chargesEnabled: boolean; payoutsEnabled: boolean; detailsSubmitted: boolean }
  | { ok: false; status: 400 | 403 | 404 | 502; erreur: string };

export async function confirmerCompteStripe(
  db: Firestore,
  uid: string,
  accountId: string,
  lireCompte: LireCompteStripe,
  lireEmail?: Parameters<typeof import('@/lib/partner/acces').trouverFichePartenaire>[2],
): Promise<ResultatConfirmation> {
  if (!/^acct_[A-Za-z0-9]+$/.test(String(accountId || ''))) return { ok: false, status: 400, erreur: 'compte-invalide' };
  const { trouverFichePartenaire, emailDuCompte } = await import('@/lib/partner/acces');
  const fiche = await trouverFichePartenaire(db, uid, lireEmail || emailDuCompte);
  if (!fiche?.docId) return { ok: false, status: 404, erreur: 'fiche-introuvable' };
  const partnerId = String(fiche.docId);

  const { lireRevenusPartner, refRevenusPartner } = await import('@/lib/prive/serveur');
  const actuel = await lireRevenusPartner(db, partnerId, fiche as Record<string, unknown>);

  let compte: CompteStripe;
  try { compte = await lireCompte(accountId); } catch { return { ok: false, status: 502, erreur: 'stripe-indisponible' }; }
  const creePourCetteFiche = String(compte?.metadata?.partnerId || '') === partnerId;
  const dejaEnregistre = !!actuel.stripeAccountId && actuel.stripeAccountId === accountId;
  if (!compte || compte.id !== accountId || (!creePourCetteFiche && !dejaEnregistre)) {
    return { ok: false, status: 403, erreur: 'compte-non-rattache-a-cette-fiche' };
  }

  const { FieldValue } = await import('firebase-admin/firestore');
  const etat = {
    chargesEnabled: compte.charges_enabled === true,
    payoutsEnabled: compte.payouts_enabled === true,
    detailsSubmitted: compte.details_submitted === true,
  };
  await refRevenusPartner(db, partnerId).set({
    stripeAccountId: accountId,
    stripeChargesEnabled: etat.chargesEnabled,
    stripePayoutsEnabled: etat.payoutsEnabled,
    stripeDetailsSubmitted: etat.detailsSubmitted,
    bankConnectedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { ok: true, partnerId, ...etat };
}
