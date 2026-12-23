/**
 * 287 — POST /api/stripe-connect/confirmer  { accountId }
 * Auth : Bearer ID token Firebase. Le serveur retrouve LUI-MÊME la fiche du compte appelant (aucun partnerId
 * accepté du navigateur), vérifie auprès de Stripe que le compte a été créé pour cette fiche, puis enregistre
 * le compte dans partners/{id}/prive/revenus (Admin SDK). Voir lib/stripe/confirmerCompte.ts.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth/verifyAuth';
import { getAdminDb } from '@/lib/firebase/admin';
import { confirmerCompteStripe, type LireCompteStripe } from '@/lib/stripe/confirmerCompte';

export const dynamic = 'force-dynamic';

let _lireCompte: LireCompteStripe | null = null;
/** @internal tests : compte Stripe simulé (aucun appel réel). */
export function __setLireCompteStripePourTests(f: LireCompteStripe | null) { _lireCompte = f; }

async function lireCompteStripe(accountId: string) {
  if (_lireCompte) return _lireCompte(accountId);
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY not configured');
  const Stripe = (await import('stripe')).default;
  return (await new Stripe(key).accounts.retrieve(accountId)) as unknown as Awaited<ReturnType<LireCompteStripe>>;
}

export async function POST(req: NextRequest) {
  const uid = await verifyAuth(req);
  if (!uid) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const db = await getAdminDb();
    const r = await confirmerCompteStripe(db, uid, String(body?.accountId || ''), lireCompteStripe);
    if (!r.ok) return NextResponse.json({ error: r.erreur }, { status: r.status });
    return NextResponse.json(r);
  } catch (err) {
    console.error('[stripe-connect/confirmer]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'internal' }, { status: 500 });
  }
}
