/**
 * 338 — GET /api/marque (public, lecture seule) : { logo: <adresse du logo importé> | null }.
 * Aucune donnée personnelle : le réglage « Logos du site » est déjà public (settings/site, `allow read: if true`) et
 * déjà servi dans le <head> de chaque page. Lecture serveur en cache 60 s (getServerBrand). Jamais d'erreur 500 :
 * une panne rend { logo: null } et l'espace garde le logo L1 dessiné.
 */
import { NextResponse } from 'next/server';
import { getServerBrand } from '@/lib/brand/server';
import { adresseLogoPublique } from '@/lib/brand/logoPublic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  let logo: string | null = null;
  try { logo = adresseLogoPublique(await getServerBrand()); } catch { logo = null; }
  return NextResponse.json({ logo }, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=60' } });
}
