/**
 * 287 — Garde du checkout « partner_monthly » : compte authentifié obligatoire, et la fiche est celle de CE
 * compte (trouverFichePartenaire). Le partnerId éventuellement envoyé par le navigateur n'est jamais lu.
 * Avant la 287, ce partnerId allait tel quel dans les metadata Stripe et l'annulation désactivait la fiche
 * qu'il désignait.
 */
import type { NextRequest } from 'next/server';
import { verifyAuth } from '@/lib/auth/verifyAuth';

export type GardeAbonnement = { ok: true; uid: string; partnerId: string } | { ok: false; status: 401 | 404; error: string };

export async function gardeAbonnementPartenaire(request: NextRequest): Promise<GardeAbonnement> {
  const uid = await verifyAuth(request);
  if (!uid) return { ok: false, status: 401, error: 'unauthenticated' };
  const { getAdminDb } = await import('@/lib/firebase/admin');
  const { trouverFichePartenaire, emailDuCompteOuAucun } = await import('@/lib/partner/acces');
  const fiche = await trouverFichePartenaire(await getAdminDb(), uid, emailDuCompteOuAucun);
  if (!fiche?.docId) return { ok: false, status: 404, error: 'fiche partenaire introuvable pour ce compte' };
  return { ok: true, uid, partnerId: String(fiche.docId) };
}
