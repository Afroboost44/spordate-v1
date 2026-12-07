/**
 * PILOTE AFROBOOST — l'appareil ouvert par le pilote demande si SA session est encore ouverte.
 * Il présente son jeton d'identité Firebase : on ne répond que pour la session qu'il porte lui-même (`pilotSid`).
 * `open: false` -> l'appareil se déconnecte.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { COLLECTION_SESSIONS_PILOTE, secretPilote } from '@/lib/bridge/pilote';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!secretPilote()) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let corps: { idToken?: string } = {};
  try { corps = await req.json(); } catch { corps = {}; }
  const idToken = String(corps.idToken || '').trim();
  if (!idToken) return NextResponse.json({ error: 'missing_id_token' }, { status: 400 });
  let uid = '';
  let sid = '';
  try {
    const decode: any = await (await getAdminAuth()).verifyIdToken(idToken);   // eslint-disable-line @typescript-eslint/no-explicit-any
    uid = String(decode.uid || '');
    sid = String(decode.pilotSid || '');
  } catch {
    return NextResponse.json({ error: 'invalid_id_token' }, { status: 401 });
  }
  if (!sid) return NextResponse.json({ pilote: false, open: true }, { status: 200 });    // pas une session du pilote : rien à dire
  try {
    const snap = await (await getAdminDb()).collection(COLLECTION_SESSIONS_PILOTE).doc(sid).get();
    const d = snap.exists ? (snap.data() || {}) : null;
    const ouverte = !!d && String(d.uid || '') === uid && d.status === 'open';
    return NextResponse.json({ pilote: true, open: ouverte }, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
