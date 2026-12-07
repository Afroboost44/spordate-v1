/**
 * PILOTE AFROBOOST — ouverture du compte DU PROPRIÉTAIRE (consigne 037). Voir `src/lib/bridge/pilote.ts`.
 *
 * Éteint sans `AFRO_SPORDATE_PILOT_SECRET` ou sans `SPORDATE_PILOT_OWNER_UID` (404). N'ouvre QUE ce compte-là, avec les
 * droits qu'il a déjà (rôle relu, jamais modifié). Tout est vérifié AVANT d'émettre une session ; un refus n'écrit rien
 * et ne retombe jamais sur le pont historique. La session est fermable comme celle du mode ordinaire (coopérative).
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { cleIndexEmail, COLLECTION_INDEX } from '@/lib/bridge/identityLink';
import {
  AUDIENCE_PILOTE_PROPRIETAIRE, COLLECTION_SESSIONS_PILOTE, deciderEntreeProprietaire, estComptePrivilegie,
  lireJetonPilote, possessionProuvee, proprietaireConfigure, secretPilote,
} from '@/lib/bridge/pilote';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COLLECTION_JETONS = 'bridge_used_tokens';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = secretPilote();
  const uidProprietaire = proprietaireConfigure();
  if (!secret || !uidProprietaire) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  let corps: { t?: string } = {};
  try { corps = await req.json(); } catch { corps = {}; }
  const charge = lireJetonPilote(String(corps.t || '').trim(), secret, AUDIENCE_PILOTE_PROPRIETAIRE, Date.now());
  if (!charge) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const email = String(charge.email || '').trim().toLowerCase();
  const uid = String(charge.uid || '').trim();
  const sid = String(charge.sid || '').trim();
  const jti = String(charge.jti || '').trim();
  if (!email || !uid || !/^[A-Za-z0-9_-]{8,64}$/.test(sid)) return NextResponse.json({ error: 'incomplete_token' }, { status: 400 });

  const db = await getAdminDb();
  const auth = await getAdminAuth();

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
    roleLu = true;
    role = profil.exists ? String((profil.data() || {}).role || '') : null;
  } catch {
    roleLu = false;
  }
  const refus = deciderEntreeProprietaire({ uidJeton: uid, emailJeton: email, uidProprietaire, compte, uidIndex, preuve, roleLu });
  if (refus) return NextResponse.json({ error: refus }, { status: 403 });

  try {
    await db.collection(COLLECTION_JETONS).doc(jti).create({ email, usedAt: new Date(), kind: 'pilote-proprietaire', expiresAt: new Date((charge.exp || 0) * 1000) });
  } catch {
    return NextResponse.json({ error: 'already_used' }, { status: 409 });
  }
  await db.collection(COLLECTION_SESSIONS_PILOTE).doc(sid).set({ uid, status: 'open', openedAt: new Date(), proprietaire: true });
  // Ses droits HABITUELS : rien n'est ajouté au jeton (aucun rôle déclaré ici) ; les pages relisent le rôle en base.
  const customToken = await auth.createCustomToken(uid, { via: 'afroboost-pilote', pilotSid: sid });
  return NextResponse.json({ token: customToken, sid, privilegie: estComptePrivilegie({ emailAuthentifie: compte?.email, role }) }, { status: 200 });
}
