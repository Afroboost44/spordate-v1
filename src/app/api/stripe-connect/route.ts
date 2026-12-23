/**
 * Stripe Connect — Create connected account & onboarding link
 * POST: Create a new connected account for a partner
 * GET: Get account status / dashboard link
 */

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { verifyAuth } from '@/lib/auth/verifyAuth';
import { getAdminDb } from '@/lib/firebase/admin';

/** 287 — la fiche partenaire du compte APPELANT (jamais un partnerId venu du navigateur). */
async function ficheDeLAppelant(req: NextRequest): Promise<{ uid: string; partnerId: string; data: Record<string, unknown> } | null> {
  const uid = await verifyAuth(req);
  if (!uid) return null;
  const db = await getAdminDb();
  const { trouverFichePartenaire, emailDuCompte } = await import('@/lib/partner/acces');
  const fiche = await trouverFichePartenaire(db, uid, emailDuCompte);
  return fiche?.docId ? { uid, partnerId: String(fiche.docId), data: fiche as Record<string, unknown> } : null;
}

export const dynamic = 'force-dynamic';

function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY not configured');
  return new Stripe(key);
}

// POST — Create connected account + onboarding link
export async function POST(req: NextRequest) {
  try {
    // 287 — authentifié, et la fiche est celle du compte appelant : metadata.partnerId (vérifié à la
    // confirmation) ne peut donc désigner que SA fiche.
    const appelant = await ficheDeLAppelant(req);
    if (!appelant) return NextResponse.json({ error: 'unauthenticated-or-no-partner' }, { status: 401 });
    const { email, name } = await req.json().catch(() => ({}));
    const partnerId = appelant.partnerId;
    if (!email) {
      return NextResponse.json({ error: 'email required' }, { status: 400 });
    }

    const stripe = getStripe();
    const origin = req.headers.get('origin') || 'https://spordateur.com';

    // Create a Stripe Connect Express account
    const account = await stripe.accounts.create({
      type: 'express',
      country: 'CH',
      email,
      business_type: 'individual',
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      metadata: {
        partnerId,
        partnerName: name || '',
      },
    });

    // Create onboarding link
    const accountLink = await stripe.accountLinks.create({
      account: account.id,
      refresh_url: `${origin}/partner/wallet?refresh=true`,
      return_url: `${origin}/partner/wallet/return?account=${account.id}`,
      type: 'account_onboarding',
    });

    return NextResponse.json({
      accountId: account.id,
      onboardingUrl: accountLink.url,
    });
  } catch (err: any) {
    console.error('[Stripe Connect] POST error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to create connected account' },
      { status: 500 }
    );
  }
}

// GET — Check account status or get dashboard link
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const accountId = searchParams.get('accountId');
    const action = searchParams.get('action'); // 'status' or 'dashboard'

    if (!accountId) {
      return NextResponse.json({ error: 'accountId required' }, { status: 400 });
    }
    // 287 — un lien de connexion au tableau de bord Stripe ou l'état d'un compte : seulement pour le compte
    // enregistré par le serveur sur la fiche de l'appelant.
    const appelant = await ficheDeLAppelant(req);
    if (!appelant) return NextResponse.json({ error: 'unauthenticated-or-no-partner' }, { status: 401 });
    const { lireRevenusPartner } = await import('@/lib/prive/serveur');
    const revenus = await lireRevenusPartner(await getAdminDb(), appelant.partnerId, appelant.data);
    if (revenus.stripeAccountId !== accountId) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

    const stripe = getStripe();
    const account = await stripe.accounts.retrieve(accountId);

    if (action === 'dashboard') {
      // Generate a login link for the Express dashboard
      const loginLink = await stripe.accounts.createLoginLink(accountId);
      return NextResponse.json({
        dashboardUrl: loginLink.url,
        chargesEnabled: account.charges_enabled,
        payoutsEnabled: account.payouts_enabled,
      });
    }

    // Default: return account status
    return NextResponse.json({
      accountId: account.id,
      chargesEnabled: account.charges_enabled,
      payoutsEnabled: account.payouts_enabled,
      detailsSubmitted: account.details_submitted,
      email: account.email,
    });
  } catch (err: any) {
    console.error('[Stripe Connect] GET error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to get account info' },
      { status: 500 }
    );
  }
}
