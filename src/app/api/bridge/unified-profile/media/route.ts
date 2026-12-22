/**
 * 252 — POST /api/bridge/unified-profile/media : ajouter une photo ou la vidéo d'accroche au profil
 * Rencontre, depuis « Mon profil » de l'espace membre d'Afroboost.
 *
 * Même contrat que /api/bridge/unified-profile (F2/F3) :
 *   - jeton HS256 à audience « spordate-profile », 60 s, émis par Afroboost pour un e-mail PROUVÉ ;
 *   - e-mail -> bridge_identity_index -> uid : une liaison EXISTANTE seulement (jamais de création) ;
 *   - écriture par le SDK Admin dans le dossier du membre (Storage) puis users/{uid} (merge).
 * Aucun nouveau secret ; règles Firestore et Storage inchangées.
 *
 * 252 (revue) — ordre imposé pour qu'un inconnu ne puisse pas saturer la mémoire :
 *   1. jeton dans l'en-tête Authorization, vérifié AVANT de lire le moindre octet du corps ;
 *   2. type dans l'adresse (?type=photo|video), donc la limite est connue avant le corps ;
 *   3. Content-Length obligatoire (411 sinon) et sous la limite (413 sinon) ;
 *   4. flux lu en comptant les octets, arrêté dès la limite dépassée (413) ;
 *   5. seulement ensuite : lecture du formulaire, puis contrôle du fichier.
 */
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { getAdminDb } from '@/lib/firebase/admin';
import { cleIndexEmail, COLLECTION_INDEX } from '@/lib/bridge/identityLink';
import { emailDepuisJetonProfil } from '@/lib/bridge/jetonProfil';
import { versProfilSocial, type ReponseProfilUnifie } from '@/lib/bridge/profilSocial';
import { rangerMedia } from '@/lib/bridge/rangeurMedia';
import {
  formatReel, tailleMax, cheminMedia, corpsMax, verifierAnnonce, lireFluxBorne, PHOTOS_MAX_MEDIA, type TypeMedia,
} from '@/lib/bridge/profilMedia';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COLLECTION_USERS = 'users';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.AFRO_SPORDATE_SHARED_SECRET || '';
  if (!secret) return NextResponse.json({ error: 'bridge_not_configured' }, { status: 503 });

  const auth = req.headers.get('authorization') || '';
  const jeton = /^Bearer\s+(\S+)$/i.exec(auth.trim())?.[1] || '';
  if (!jeton) return NextResponse.json({ error: 'missing_token' }, { status: 401 });
  const email = emailDepuisJetonProfil(jeton, secret, Date.now());
  if (!email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const type = String(req.nextUrl.searchParams.get('type') || '') as TypeMedia;
  if (type !== 'photo' && type !== 'video') return NextResponse.json({ error: 'bad_type' }, { status: 400 });

  const limite = corpsMax(type);
  const annonce = verifierAnnonce(req.headers.get('content-length'), limite);
  if (annonce === 'absente') return NextResponse.json({ error: 'length_required' }, { status: 411 });
  if (annonce === 'trop_lourde') return NextResponse.json({ error: 'too_large' }, { status: 413 });

  let corps: Buffer | null;
  try { corps = await lireFluxBorne(req.body, limite); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  if (!corps) return NextResponse.json({ error: 'too_large' }, { status: 413 });

  let form: FormData;
  try {
    form = await new Response(new Uint8Array(corps), { headers: { 'content-type': req.headers.get('content-type') || '' } }).formData();
  } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const fichier = form.get('fichier');
  if (!fichier || typeof fichier === 'string') return NextResponse.json({ error: 'missing_file' }, { status: 400 });
  const blob = fichier as Blob;
  if (blob.size <= 0 || blob.size > tailleMax(type)) return NextResponse.json({ error: 'too_large' }, { status: 413 });
  const octets = Buffer.from(await blob.arrayBuffer());
  const format = formatReel(type, new Uint8Array(octets.subarray(0, 16)));
  if (!format) return NextResponse.json({ error: 'unsupported' }, { status: 415 });

  const db = await getAdminDb();
  let uid = '';
  try {
    const snapIndex = await db.collection(COLLECTION_INDEX).doc(cleIndexEmail(email)).get();
    if (snapIndex.exists) uid = String((snapIndex.data() || {}).spordateUid || '').trim();
  } catch { return NextResponse.json({ error: 'unavailable' }, { status: 503 }); }
  if (!uid) return NextResponse.json({ lie: false, motif: 'non_lie' } as ReponseProfilUnifie, { status: 200 });

  const ref = db.collection(COLLECTION_USERS).doc(uid);
  let doc: Record<string, unknown> | null = null;
  try { const s = await ref.get(); doc = s.exists ? ((s.data() || {}) as Record<string, unknown>) : null; }
  catch { return NextResponse.json({ error: 'unavailable' }, { status: 503 }); }
  if (!doc) return NextResponse.json({ lie: false, motif: 'introuvable' } as ReponseProfilUnifie, { status: 200 });

  const actuelles = versProfilSocial(doc).photos;
  if (type === 'photo' && actuelles.length >= PHOTOS_MAX_MEDIA) return NextResponse.json({ error: 'photos_max' }, { status: 409 });

  let url = '';
  try {
    url = await rangerMedia(cheminMedia(uid, type, format.ext, Date.now()), octets, format.contentType, randomUUID());
  } catch {
    return NextResponse.json({ error: 'storage_unavailable' }, { status: 503 });
  }

  const maj: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (type === 'photo') {
    const photos = [...actuelles, url];
    maj.photos = photos;
    maj.photoURL = photos[0];
  } else {
    maj.videoPromptUrl = url;
  }
  try {
    await ref.set(maj, { merge: true });
    const s = await ref.get();
    doc = s.exists ? ((s.data() || {}) as Record<string, unknown>) : doc;
  } catch { return NextResponse.json({ error: 'unavailable' }, { status: 503 }); }

  return NextResponse.json({ lie: true, profil: versProfilSocial(doc) } as ReponseProfilUnifie, { status: 200 });
}
