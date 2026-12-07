/**
 * PILOTE AFROBOOST — entrée « compte ordinaire prouvé ». Voir `src/lib/bridge/pilote.ts`.
 *
 * Éteint sans `AFRO_SPORDATE_PILOT_SECRET` (404). Ce fichier n'appelle JAMAIS le pont historique : un refus reste un
 * refus. TOUTES les vérifications passent AVANT la moindre émission de session, et AVANT de consommer le jeton pour
 * un refus (un refus n'écrit rien).
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { cleIndexEmail, COLLECTION_INDEX } from '@/lib/bridge/identityLink';
import {
  AUDIENCE_PILOTE, COLLECTION_SESSIONS_PILOTE, deciderEntreePilote, lireJetonPilote, possessionProuvee, secretPilote,
} from '@/lib/bridge/pilote';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COLLECTION_JETONS = 'bridge_used_tokens';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = secretPilote();
  if (!secret) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  let corps: { t?: string } = {};
  try { corps = await req.json(); } catch { corps = {}; }
  const charge = lireJetonPilote(String(corps.t || '').trim(), secret, AUDIENCE_PILOTE, Date.now());
  if (!charge) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const email = String(charge.email || '').trim().toLowerCase();
  const uid = String(charge.uid || '').trim();
  const sid = String(charge.sid || '').trim();
  const jti = String(charge.jti || '').trim();
  if (!email || !uid || !/^[A-Za-z0-9_-]{8,64}$/.test(sid)) return NextResponse.json({ error: 'incomplete_token' }, { status: 400 });

  const db = await getAdminDb();
  const auth = await getAdminAuth();

  // ── Tout vérifier AVANT d'émettre. Une lecture qui échoue vaut un refus (« invérifiable »).
  let compte: { uid: string; email: string } | null = null;
  try {
    const u = await auth.getUser(uid);
    compte = { uid: u.uid, email: String(u.email || '') };
  } catch {
    compte = null;
  }
  let uidIndex = '';
  let preuve = false;
  let roleLu = false;
  let role: string | null = null;
  try {
    const emailKey = cleIndexEmail(email);
    const idx = await db.collection(COLLECTION_INDEX).doc(emailKey).get();
    uidIndex = idx.exists ? String((idx.data() || {}).spordateUid || '').trim() : '';
    preuve = await possessionProuvee(db, uid, emailKey);
    const profil = await db.collection('users').doc(uid).get();
    roleLu = true;                                             // lu (un document absent = un compte sans rôle)
    role = profil.exists ? String((profil.data() || {}).role || '') : null;
  } catch {
    roleLu = false;
  }
  const refus = deciderEntreePilote({ uidJeton: uid, emailJeton: email, compte, uidIndex, preuve, roleLu, role });
  if (refus) return NextResponse.json({ error: refus }, { status: 403 });

  // ── Le jeton ne sert qu'UNE fois (création atomique).
  try {
    await db.collection(COLLECTION_JETONS).doc(jti).create({ email, usedAt: new Date(), kind: 'pilote', expiresAt: new Date((charge.exp || 0) * 1000) });
  } catch {
    return NextResponse.json({ error: 'already_used' }, { status: 409 });
  }
  // La session du pilote, fermable de serveur à serveur.
  await db.collection(COLLECTION_SESSIONS_PILOTE).doc(sid).set({ uid, status: 'open', openedAt: new Date() });
  const customToken = await auth.createCustomToken(uid, { via: 'afroboost-pilote', pilotSid: sid });
  return NextResponse.json({ token: customToken, sid }, { status: 200 });
}
