/**
 * SÉCURITÉ (consigne 041) — « ce compte a-t-il l'accès partenaire ? », décidé par le SERVEUR.
 * Appelée par le gabarit des pages partenaire, à la place de la décision prise dans le navigateur.
 * Jeton d'identité Firebase exigé. Ne rend que le strict nécessaire à l'affichage.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth/verifyAuth';
import { getAdminDb } from '@/lib/firebase/admin';
import { accesPartenaire } from '@/lib/partner/acces';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const uid = await verifyAuth(req);
  if (!uid) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  const r = await accesPartenaire(await getAdminDb(), uid);
  if (r.raison === 'illisible') return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  const p = r.partenaire;
  return NextResponse.json({
    ok: r.ok, raison: r.raison,
    partenaire: p ? { partnerId: p.partnerId || p.docId, name: p.name || '', subscriptionStatus: p.subscriptionStatus || '', isApproved: p.isApproved === true } : null,
  }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
