/**
 * SÉCURITÉ (consigne 041) — appliquer un CODE PROMO à SA fiche partenaire, côté SERVEUR.
 *
 * Avant : la page d'inscription validait le code dans le navigateur, puis écrivait elle-même « actif » et des frais à 0.
 * Maintenant : le navigateur crée une fiche « en attente de paiement » ; cette route relit le code en base, et c'est elle
 * qui pose le statut, les frais et le code. La fiche reste NON approuvée : la validation par l'administrateur est
 * inchangée (c'était déjà le cas).
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth/verifyAuth';
import { getAdminDb } from '@/lib/firebase/admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const uid = await verifyAuth(req);
  if (!uid) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  let corps: { code?: string } = {};
  try { corps = await req.json(); } catch { corps = {}; }
  const code = String(corps.code || '').trim().toUpperCase();
  if (!code || code.length > 64) return NextResponse.json({ error: 'invalid-code' }, { status: 400 });

  const db = await getAdminDb();
  // SA fiche, par la clé que le navigateur ne choisit pas : `partner-<son identifiant>` (imposée par les règles).
  const docId = `partner-${uid}`;
  if (!(await db.collection('partners').doc(docId).get()).exists) return NextResponse.json({ error: 'partner-not-found' }, { status: 404 });
  const promo = await db.collection('promos').where('code', '==', code).where('isActive', '==', true).limit(1).get();
  if (promo.empty) return NextResponse.json({ error: 'invalid-code' }, { status: 400 });

  const ref = db.collection('partners').doc(docId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const refus = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ref);
    const p = snap.data() || {};
    // Seule une fiche encore « en attente de paiement » reçoit le code : jamais une fiche déjà traitée.
    if (p.isApproved === true || p.subscriptionStatus === 'active' || p.subscriptionStatus === 'cancelled') return 'already-processed';
    if (!snap.exists) return 'partner-not-found';
    // La fiche lue DANS la transaction, complétée : le code, les frais à 0 et le statut sont posés ici, par le serveur.
    tx.set(ref, { ...p, subscriptionStatus: 'active', monthlyFee: 0, promoCode: code, status: 'pending_validation', isApproved: false, isActive: false, updatedAt: new Date() });
    return '';
  });
  if (refus) return NextResponse.json({ error: refus }, { status: 409 });
  return NextResponse.json({ ok: true, status: 'pending_validation' }, { status: 200 });
}
