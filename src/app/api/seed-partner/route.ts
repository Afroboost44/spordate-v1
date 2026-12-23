/**
 * Seed Partner API — Creates a test partner account
 * Uses Firebase Admin for Firestore + Auth
 *
 * 163 — SÉCURITÉ : route FERMÉE hors développement (404). En local seulement :
 *   NODE_ENV=development + SEED_ROUTES_ENABLED=1 + SEED_SECRET (16 caractères min.)
 *   puis POST /api/seed-partner?secret=<SEED_SECRET>. Voir src/lib/security/peuplement.ts.
 */

import { NextRequest, NextResponse } from 'next/server';
import { parseServiceAccountKeyDefensive } from '@/lib/auth/verifyAuth';
import { routesPeuplementActives, secretPeuplementValide } from '@/lib/security/peuplement';

export const dynamic = 'force-dynamic';

let _admin: { db: FirebaseFirestore.Firestore; auth: any } | null = null;

async function initAdmin() {
  if (_admin) return _admin;

  const { initializeApp, getApps, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getAuth } = await import('firebase-admin/auth');

  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      initializeApp({ credential: cert(parseServiceAccountKeyDefensive(process.env.FIREBASE_SERVICE_ACCOUNT_KEY) as Parameters<typeof cert>[0]) });
    } else {
      initializeApp({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'spordateur-claude' });
    }
  }

  _admin = { db: getFirestore(), auth: getAuth() };
  return _admin;
}

export async function POST(req: NextRequest) {
  // 163 — fermée hors développement : 404 avant toute lecture.
  if (!routesPeuplementActives()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  if (!secretPeuplementValide(searchParams.get('secret'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { email, password, name, city, phone, type } = body;

    if (!email || !password || !name) {
      return NextResponse.json({ error: 'email, password, name requis' }, { status: 400 });
    }

    const { db, auth } = await initAdmin();

    // 1. Create Firebase Auth user
    let userRecord;
    try {
      userRecord = await auth.createUser({
        email,
        password,
        displayName: name,
      });
    } catch (authErr: any) {
      if (authErr.code === 'auth/email-already-exists') {
        // User already exists, get their record
        userRecord = await auth.getUserByEmail(email);
      } else {
        throw authErr;
      }
    }

    // 2. Create partner document in Firestore
    const partnerId = `partner-${userRecord.uid}`;
    const now = new Date();

    // 276 — téléphone PRIVÉ : partners/{id}/prive/coordonnees.
    if (phone) {
      const { refPrivePartner } = await import('@/lib/prive/serveur');
      await refPrivePartner(db as unknown as import('firebase-admin/firestore').Firestore, partnerId).set({ phone }, { merge: true });
    }
    await db.collection('partners').doc(partnerId).set({
      partnerId,
      name,
      email,
      address: city || '',
      city: city || 'Genève',
      canton: '',
      geoPoint: { latitude: 46.2044, longitude: 6.1432 },
      type: type || 'studio',
      description: '',
      logo: '',
      images: [],
      subscriptionStatus: 'active', // Free access for test
      subscriptionEnd: new Date(now.getFullYear() + 1, now.getMonth(), now.getDate()),
      monthlyFee: 0,
      promoCode: 'TEST',
      referralId: '',
      isApproved: true,
      isActive: true,
      totalBookings: 0,
      totalRevenue: 0,
      rating: 0,
      reviewCount: 0,
      createdAt: now,
      updatedAt: now,
    }, { merge: true });

    // 3. Also create/update user document
    await db.collection('users').doc(userRecord.uid).set({
      uid: userRecord.uid,
      displayName: name,
      email,
      role: 'partner',
      city: city || 'Genève',
      isPremium: false,
      credits: 0,
      createdAt: now,
    }, { merge: true });

    return NextResponse.json({
      success: true,
      message: `Partenaire "${name}" créé avec succès`,
      uid: userRecord.uid,
      partnerId,
      email,
      loginUrl: '/partner/login',
    });
  } catch (err: any) {
    console.error('[Seed Partner]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
