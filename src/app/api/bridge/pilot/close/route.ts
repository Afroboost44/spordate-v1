/**
 * PILOTE AFROBOOST — fermeture d'UNE session du pilote, de serveur à serveur. Voir `src/lib/bridge/pilote.ts`.
 *
 * Authentifiée (jeton signé à audience dédiée), idempotente, liée à l'identifiant du compte ET à la session.
 * Ne révoque PAS les jetons du compte : les autres appareils restent connectés. La réponse dit ce qui est fait.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase/admin';
import { AUDIENCE_PILOTE_FERMER, fermerSessionPilote, lireJetonPilote, secretPilote } from '@/lib/bridge/pilote';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = secretPilote();
  if (!secret) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let corps: { t?: string } = {};
  try { corps = await req.json(); } catch { corps = {}; }
  const charge = lireJetonPilote(String(corps.t || '').trim(), secret, AUDIENCE_PILOTE_FERMER, Date.now());
  if (!charge) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const uid = String(charge.uid || '').trim();
  const sid = String(charge.sid || '').trim();
  if (!uid || !/^[A-Za-z0-9_-]{8,64}$/.test(sid)) return NextResponse.json({ error: 'incomplete_token' }, { status: 400 });
  try {
    const r = await fermerSessionPilote(await getAdminDb(), sid, uid);
    // `revocation: 'cooperative'` : l'appareil du pilote se déconnecte en consultant l'état ; rien n'est révoqué chez Firebase.
    return NextResponse.json({ ok: true, connue: r.connue, fermee: r.fermee, revocation: 'cooperative', autres_appareils: 'non_touches' }, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
