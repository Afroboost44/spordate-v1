/**
 * Phase 9 sub-chantier 2 commit 3/6 — Stripe Connect helpers (server-side).
 *
 * Helpers pour modes Split/Gift Phase 9 SC2 :
 *  - getPartnerStripeAccount(partnerId) : Admin SDK lookup partners/{id}.stripeAccountId
 *  - assertConnectChargesEnabled(accountId) : Stripe API account.retrieve + check charges_enabled
 *
 * Pattern DI seam cohérent SC5 c4/5 refundForSanction.ts :
 *  - __setStripeForTesting(mock) : inject mock Stripe pour tests
 *  - __setConnectDbForTesting(mockDb) : inject Admin SDK Firestore emulator
 *
 * Errors :
 *  - ConnectError code 'partner-not-found' (404) : partner doc absent
 *  - ConnectError code 'partner-not-onboarded' (412) : stripeAccountId absent OU charges_enabled=false
 *  - ConnectError code 'stripe-error' (500/503) : Stripe API call fail
 */

import { getSharedStripe, __setSharedStripeForTesting } from './sharedStripe';
import { parseServiceAccountKeyDefensive } from '@/lib/auth/verifyAuth';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _dbOverride: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _dbReal: any = null;

/** @internal — DI seam tests/invites/checkout-split.test.ts.
 *  Wrapper de sharedStripe seam pour API ergonomique cohérent SC5. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function __setStripeForTesting(mock: any): void {
  __setSharedStripeForTesting(mock);
}

/** @internal — DI seam tests pour Admin SDK Firestore. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function __setConnectDbForTesting(mockDb: any): void {
  _dbOverride = mockDb;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getDb(): Promise<any> {
  if (_dbOverride) return _dbOverride;
  if (_dbReal) return _dbReal;
  const { initializeApp, getApps, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      initializeApp({ credential: cert(parseServiceAccountKeyDefensive(process.env.FIREBASE_SERVICE_ACCOUNT_KEY) as Parameters<typeof cert>[0]) });
    } else {
      initializeApp({
        projectId:
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
          process.env.GCLOUD_PROJECT ||
          'spordateur-claude',
      });
    }
  }
  _dbReal = getFirestore();
  return _dbReal;
}

export type ConnectErrorCode =
  | 'partner-not-found'
  | 'partner-not-onboarded'
  | 'stripe-error';

export class ConnectError extends Error {
  public readonly code: ConnectErrorCode;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public readonly details?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(code: ConnectErrorCode, message: string, details?: any) {
    super(message);
    this.name = 'ConnectError';
    this.code = code;
    this.details = details;
  }
}

/**
 * Phase 9.5 c43 — résolution Partner doc via 3 fallback paths.
 *
 * Activity.partnerId == user.uid depuis c33 (cf. migrate-activity-partner-id.ts),
 * mais Partner.docId == `partner-${user.uid}` (cf. /partner/login auto-create).
 * Avant c43 cette fonction faisait `partners/{partnerId}.get()` direct → 404
 * pour toute Activity post-c33 → toast "partner-not-found" au checkout.
 *
 * Pattern aligné sur /api/partner/discovery-opt-in et webhook stripe handler.
 *
 * @internal exporté pour réutilisation potentielle, non destiné à l'usage public.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findPartnerDoc(partnerId: string, db: any): Promise<any | null> {
  // 1. Direct lookup (legacy data ou Activity.partnerId déjà = Partner.docId)
  const directSnap = await db.collection('partners').doc(partnerId).get();
  if (directSnap.exists) return directSnap;

  // 2. Prefix `partner-` (Activity.partnerId == user.uid post-c33)
  const prefixedSnap = await db.collection('partners').doc(`partner-${partnerId}`).get();
  if (prefixedSnap.exists) return prefixedSnap;

  // 3. 276 — Repli par l'adresse : celle du compte d'après Firebase Auth ET VÉRIFIÉE, jamais users/{uid}.email
  // (écrit librement par le propriétaire : un inconnu y recopiait l'adresse d'un partenaire et le paiement partait
  // vers le compte Stripe de ce partenaire). Fiche refusée si elle est rattachée à un autre compte.
  try {
    const { trouverFichePartenaire, emailDuCompte } = await import('@/lib/partner/acces');
    const fiche = await trouverFichePartenaire(db, partnerId, emailDuCompte);
    if (fiche?.docId) return await db.collection('partners').doc(String(fiche.docId)).get();
  } catch {
    /* compte inconnu de Firebase Auth : pas de liaison par l'adresse */
  }

  return null;
}

/**
 * Récupère le `stripeAccountId` d'un partner via Admin SDK.
 *
 * Résolution Phase 9.5 c43 — voir findPartnerDoc() ci-dessus.
 *
 * @throws ConnectError 'partner-not-found' si aucun des 3 paths ne trouve le partner
 * @throws ConnectError 'partner-not-onboarded' si stripeAccountId absent
 */
export async function getPartnerStripeAccount(partnerId: string): Promise<string> {
  if (!partnerId) {
    throw new ConnectError('partner-not-found', 'partnerId required');
  }
  const db = await getDb();
  const snap = await findPartnerDoc(partnerId, db);
  if (!snap) {
    throw new ConnectError(
      'partner-not-found',
      `Partner ${partnerId} introuvable (essayé partners/{id}, partners/partner-{id}, email fallback)`,
    );
  }
  const data = snap.data();
  // 287 — le compte Stripe vit dans partners/{id}/prive/revenus (repli : ancien champ public).
  const { lireRevenusPartner } = await import('@/lib/prive/serveur');
  const revenus = await lireRevenusPartner(db, String(snap.id || partnerId), data);
  const accountId = revenus.stripeAccountId as string | undefined;
  if (!accountId) {
    throw new ConnectError(
      'partner-not-onboarded',
      `Partner ${partnerId} n'a pas terminé l'onboarding Stripe Connect`,
    );
  }
  return accountId;
}

/**
 * Vérifie que `account.charges_enabled === true` via Stripe API.
 *
 * @throws ConnectError 'partner-not-onboarded' si charges_enabled !== true
 * @throws ConnectError 'stripe-error' si Stripe API call fail
 */
export async function assertConnectChargesEnabled(accountId: string): Promise<void> {
  if (!accountId) {
    throw new ConnectError('partner-not-onboarded', 'accountId required');
  }
  const stripe = await getSharedStripe();
  let account;
  try {
    account = await stripe.accounts.retrieve(accountId);
  } catch (err) {
    throw new ConnectError(
      'stripe-error',
      `Stripe accounts.retrieve fail: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!account?.charges_enabled) {
    throw new ConnectError(
      'partner-not-onboarded',
      `Stripe account ${accountId} charges_enabled=false (onboarding incomplete)`,
    );
  }
}
