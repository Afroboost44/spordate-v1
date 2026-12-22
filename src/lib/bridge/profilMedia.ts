/**
 * 252 — AJOUT D'UNE PHOTO OU DE LA VIDÉO D'ACCROCHE DEPUIS « Mon profil » DE L'ESPACE MEMBRE.
 *
 * Fonctions PURES (aucun réseau) : ce qui est accepté, où c'est rangé, et l'adresse de lecture.
 * Les règles sont celles de l'application Rencontre :
 *   - photo : image JPEG/PNG/WebP/GIF, ≤ 5 Mo (PROFILE_PHOTO_MAX_BYTES), 5 photos au plus,
 *             rangée dans users/{uid}/profile/{horodatage}-espace.{ext} (même dossier que l'app) ;
 *   - vidéo : MP4/WebM/MOV, ≤ VIDEO_MAX_RELAIS (le relais d'Afroboost porte le fichier ; l'app accepte
 *             jusqu'à 100 Mo en direct), rangée dans users/{uid}/profile/video-prompt-{horodatage}.{ext}
 *             comme VideoPromptRecorder.
 * Le type est vérifié sur les PREMIERS OCTETS du fichier, pas sur ce que le navigateur annonce.
 */
import { PROFILE_PHOTO_MAX_BYTES } from '@/lib/storage/uploadProfilePhoto';

export const VIDEO_MAX_RELAIS = 60 * 1024 * 1024;
export const PHOTOS_MAX_MEDIA = 5;

export type TypeMedia = 'photo' | 'video';
export type Format = { contentType: string; ext: string };

const commence = (b: Uint8Array, sig: number[], depart = 0) => sig.every((x, i) => b[depart + i] === x);

/** Le format réel d'un fichier, d'après ses premiers octets, ou null si non accepté. */
export function formatReel(type: TypeMedia, b: Uint8Array): Format | null {
  if (!b || b.length < 12) return null;
  if (type === 'photo') {
    if (commence(b, [0xff, 0xd8, 0xff])) return { contentType: 'image/jpeg', ext: 'jpg' };
    if (commence(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { contentType: 'image/png', ext: 'png' };
    if (commence(b, [0x52, 0x49, 0x46, 0x46]) && commence(b, [0x57, 0x45, 0x42, 0x50], 8)) return { contentType: 'image/webp', ext: 'webp' };
    if (commence(b, [0x47, 0x49, 0x46, 0x38])) return { contentType: 'image/gif', ext: 'gif' };
    return null;
  }
  if (commence(b, [0x1a, 0x45, 0xdf, 0xa3])) return { contentType: 'video/webm', ext: 'webm' };
  if (commence(b, [0x66, 0x74, 0x79, 0x70], 4)) {
    const marque = String.fromCharCode(b[8], b[9], b[10], b[11]);
    return marque === 'qt  ' ? { contentType: 'video/quicktime', ext: 'mov' } : { contentType: 'video/mp4', ext: 'mp4' };
  }
  return null;
}

export function tailleMax(type: TypeMedia): number {
  return type === 'photo' ? PROFILE_PHOTO_MAX_BYTES : VIDEO_MAX_RELAIS;
}

/** Le chemin de rangement, dans le dossier du membre seulement. */
export function cheminMedia(uid: string, type: TypeMedia, ext: string, maintenant: number): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error('uid_invalide');
  return type === 'photo'
    ? `users/${uid}/profile/${maintenant}-espace.${ext}`
    : `users/${uid}/profile/video-prompt-${maintenant}.${ext}`;
}

/** L'adresse de lecture, au même format que getDownloadURL du SDK client (jeton de téléchargement). */
export function adresseLecture(bucket: string, chemin: string, jeton: string, emulateur?: string | null): string {
  const base = emulateur ? `http://${emulateur}` : 'https://firebasestorage.googleapis.com';
  return `${base}/v0/b/${bucket}/o/${encodeURIComponent(chemin)}?alt=media&token=${jeton}`;
}

/** 252 (revue) — enveloppe multipart tolérée au-delà du fichier lui-même (bornes, en-têtes de partie). */
export const MARGE_MULTIPART = 64 * 1024;

/** Ce que le corps de la requête peut peser au plus pour ce type (fichier + enveloppe). */
export function corpsMax(type: TypeMedia): number {
  return tailleMax(type) + MARGE_MULTIPART;
}

/**
 * 252 (revue) — l'annonce Content-Length, lue AVANT le corps.
 * 'absente' si l'en-tête manque ou n'est pas un entier positif ; 'trop_lourde' au-delà de la limite.
 */
export function verifierAnnonce(entete: string | null, limite: number): 'ok' | 'absente' | 'trop_lourde' {
  const brut = (entete || '').trim();
  if (!/^\d{1,12}$/.test(brut)) return 'absente';
  const n = Number(brut);
  if (!Number.isSafeInteger(n) || n <= 0) return 'absente';
  return n > limite ? 'trop_lourde' : 'ok';
}

/**
 * 252 (revue) — lit le flux en COMPTANT les octets et s'arrête dès que la limite est dépassée
 * (une annonce Content-Length mensongère ne suffit donc pas à saturer la mémoire).
 * Renvoie null au-delà de la limite ; le flux est alors annulé.
 */
export async function lireFluxBorne(flux: ReadableStream<Uint8Array> | null, limite: number): Promise<Buffer | null> {
  if (!flux) return Buffer.alloc(0);
  const lecteur = flux.getReader();
  const morceaux: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limite) {
      try { await lecteur.cancel(); } catch { /* flux déjà fermé */ }
      return null;
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux, total);
}
