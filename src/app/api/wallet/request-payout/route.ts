/**
 * Fix #144 — POST /api/wallet/request-payout
 *
 * Le partner demande un virement de son solde disponible (partner.balance)
 * vers son IBAN enregistré. La requête crée :
 *   - payoutRequests/{id} : doc avec status='pending', amountCents, iban, partnerId
 *   - walletTransactions/{id} : audit log type='payout_request', amountCents=-balance
 *   - partner.balance = 0 (FieldValue.set, runTransaction atomique)
 *   - partner.payoutCount = +1
 *
 * L'admin voit le payoutRequest dans /admin/payouts → exécute le virement SEPA
 * depuis sa banque → marque le doc 'completed' (workflow temporaire le temps
 * que Stripe Connect KYC soit validé).
 *
 * Body : { partnerId: string }
 * Auth : Bearer ID token. uid doit matcher partner.uid.
 *
 * Errors :
 *   - 401 unauthenticated
 *   - 403 forbidden (caller != partner)
 *   - 404 partner-not-found
 *   - 412 iban-missing (partner doit enregistrer son IBAN avant)
 *   - 412 zero-balance (rien à virer)
 *   - 500 internal
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, parseServiceAccountKeyDefensive } from '@/lib/auth/verifyAuth';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

let _db: FirebaseFirestore.Firestore | null = null;
async function getDb() {
  if (_db) return _db;
  const { initializeApp, getApps, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      initializeApp({ credential: cert(parseServiceAccountKeyDefensive(process.env.FIREBASE_SERVICE_ACCOUNT_KEY) as Parameters<typeof cert>[0]) });
    } else {
      initializeApp({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'spordateur-claude' });
    }
  }
  _db = getFirestore();
  return _db;
}

export async function POST(request: NextRequest) {
  const callerUid = await verifyAuth(request);
  if (!callerUid) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const partnerId = body.partnerId as string | undefined;
  if (!partnerId) {
    return NextResponse.json({ error: 'invalid-input', detail: 'partnerId required' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const partnerRef = db.collection('partners').doc(partnerId);
    const partnerSnap = await partnerRef.get();
    if (!partnerSnap.exists) {
      return NextResponse.json({ error: 'partner-not-found' }, { status: 404 });
    }
    const partnerData = partnerSnap.data();

    // Authz : caller doit être le partner
    const partnerUid = partnerData?.userId || partnerData?.uid || partnerId.replace(/^partner-/, '');
    if (callerUid !== partnerUid && callerUid !== partnerId) {
      // Permettre quand même aux admins
      const callerUserSnap = await db.collection('users').doc(callerUid).get();
      const isAdmin = callerUserSnap.exists && (callerUserSnap.data()?.role === 'admin' || callerUserSnap.data()?.isAdmin === true);
      if (!isAdmin) {
        return NextResponse.json({ error: 'forbidden' }, { status: 403 });
      }
    }

    // 276 — IBAN lu dans partners/{id}/prive/coordonnees (repli : ancien champ public).
    const { lirePrivePartner } = await import('@/lib/prive/serveur');
    const { lireAvecRepli } = await import('@/lib/prive/chemins');
    const privePartner = await lirePrivePartner(db, partnerId);
    const iban = lireAvecRepli<string>(privePartner, partnerData, 'iban');
    const ibanHolder = lireAvecRepli<string>(privePartner, partnerData, 'ibanHolder');
    if (!iban || !ibanHolder) {
      return NextResponse.json(
        { error: 'iban-missing', detail: 'Enregistre ton IBAN avant de demander un virement' },
        { status: 412 },
      );
    }

    // 287 — solde = prive/revenus + ancien champ public (transition), voir lib/prive/chemins.ts.
    const { lireRevenusPartner, refRevenusPartner } = await import('@/lib/prive/serveur');
    const { fusionnerRevenus } = await import('@/lib/prive/chemins');
    const balanceCents = Number((await lireRevenusPartner(db, partnerId, partnerData)).balance ?? 0);
    const revenusRef = refRevenusPartner(db, partnerId);
    if (balanceCents <= 0) {
      return NextResponse.json(
        { error: 'zero-balance', detail: 'Aucun solde disponible' },
        { status: 412 },
      );
    }

    // Transaction atomique : create payoutRequest + walletTransaction + reset balance + increment payoutCount
    const { FieldValue } = await import('firebase-admin/firestore');
    const payoutRef = db.collection('payoutRequests').doc();
    const wtRef = db.collection('walletTransactions').doc();

    await db.runTransaction(async (tx) => {
      // Re-read partner inside tx for race safety
      const freshSnap = await tx.get(partnerRef);
      if (!freshSnap.exists) throw new Error('partner-vanished');
      const fresh = freshSnap.data();
      const revenusSnap = await tx.get(revenusRef);
      const revenusFrais = fusionnerRevenus(revenusSnap.exists ? revenusSnap.data() : null, fresh);
      const freshBalance = Number(revenusFrais.balance ?? 0);
      if (freshBalance <= 0) throw new Error('zero-balance-race');

      tx.set(payoutRef, {
        payoutRequestId: payoutRef.id,
        partnerId,
        partnerName: partnerData?.name || partnerData?.businessName || '',
        partnerEmail: partnerData?.email || '',
        amountCents: freshBalance,
        currency: 'CHF',
        iban,
        ibanHolder,
        status: 'pending',
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(wtRef, {
        walletTransactionId: wtRef.id,
        partnerId,
        type: 'payout_request',
        amountCents: -freshBalance,
        currency: 'CHF',
        relatedId: payoutRef.id,
        createdAt: FieldValue.serverTimestamp(),
      });

      // 287 — solde remis à zéro aux DEUX endroits (l'ancien champ public disparaît), compteur au nouvel endroit.
      tx.set(revenusRef, {
        balance: 0,
        // valeur absolue (ancien + nouveau + 1) : l'ancien champ public est effacé juste après.
        payoutCount: Number(revenusFrais.payoutCount ?? 0) + 1,
        lastPayoutRequestAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      if (fresh && ('balance' in fresh || 'payoutCount' in fresh || 'lastPayoutRequestAt' in fresh)) {
        tx.update(partnerRef, {
          balance: FieldValue.delete(),
          payoutCount: FieldValue.delete(),
          lastPayoutRequestAt: FieldValue.delete(),
        });
      }
    });

    // Note : pas d'email auto à l'admin (pas de template generic). L'admin
    // consultera /admin/payouts ; on pourra ajouter un template dédié plus tard.
    console.log(
      `[request-payout] partner=${partnerId} amount=${balanceCents}cts → payoutRequest=${payoutRef.id}`,
    );

    return NextResponse.json({
      ok: true,
      payoutRequestId: payoutRef.id,
      amountCents: balanceCents,
    });
  } catch (err) {
    const m = err instanceof Error ? err.message : String(err);
    console.error('[request-payout] ERROR:', m);
    if (m === 'zero-balance-race') {
      return NextResponse.json({ error: 'zero-balance', detail: 'Solde déjà à 0' }, { status: 412 });
    }
    return NextResponse.json({ error: 'internal-error', detail: m }, { status: 500 });
  }
}
