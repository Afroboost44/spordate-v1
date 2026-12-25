/**
 * 335 (maquette 336 validée par le coach, 25/12) — le MÉDIA de la carte d'un cours dans « Activités » de l'espace :
 * celui de L'OFFRE liée, géré par le coach dans Offres (mêmes champs et même règle que la carte d'offre
 * d'afroboost.com) : `thumbnail` (image), `images[]` (5 au plus), `videoUrl`.
 *   image principale = thumbnail > images[0..4] > videoUrl s'il est une image ;
 *   vidéo            = videoUrl s'il est un FICHIER vidéo (YouTube / Vimeo restent en image sur la carte).
 * Sans média : la photo par défaut (Lucas Vuitel), servie par SporDate, avec son crédit. Jamais de gris.
 *
 * Aujourd'hui POST /api/duo259/cours ne renvoie PAS ces champs (partie serveur en pause, décision du coach
 * attendue) : la carte prend donc la photo par défaut. Dès qu'ils arriveront, ils seront lus ici, sans autre changement.
 * Seules les adresses https:// (ou un chemin local sûr) sont acceptées ; tout le reste est ignoré.
 */
export const CREDIT_DEFAUT_335 = 'Photo : Lucas Vuitel - MaVu';
export const PHOTO_DEFAUT_335 = '/activites335/defaut-offre.jpg';
/** 339 — tant que le coach n'a pas mis ses médias : les 3 photos Lucas Vuitel ALTERNENT d'une carte à l'autre (rang 0, 1, 2, 0…). */
export const PHOTOS_DEFAUT_335: readonly string[] = [PHOTO_DEFAUT_335, '/activites335/offre-deux.jpg', '/activites335/offre-cours.jpg'];
export const IMAGES_MAX_335 = 5;

export interface ChampsMedia335 { thumbnail?: unknown; images?: unknown; videoUrl?: unknown }
export type Media335 =
  | { type: 'video'; src: string; poster: string | null }
  | { type: 'image'; src: string }
  | { type: 'defaut'; src: string; credit: string };

/** PURE — une adresse acceptable pour une image ou une vidéo : https:// sans espace ni guillemet, ou un chemin local sûr. */
export function adresseSure(u: unknown): string | null {
  if (typeof u !== 'string') return null;
  const s = u.trim();
  if (!s || s.length > 2048 || /[\s"'<>\\]/.test(s)) return null;
  if (/^\/[A-Za-z0-9._\-/]+$/.test(s) && !s.startsWith('//') && !s.includes('..')) return s;
  try {
    const url = new URL(s);
    return url.protocol === 'https:' && url.hostname ? url.href : null;
  } catch {
    return null;
  }
}

/** PURE — YouTube / Vimeo : une page, pas un fichier (reste en image sur la carte, comme sur le site). */
export function estPageVideo(u: string): boolean {
  return /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)\//i.test(u.replace(/^https:\/\//i, ''));
}
/** PURE — un fichier vidéo lisible par <video> (extension, ou Cloudinary /video/upload/). */
export function estFichierVideo(u: string): boolean {
  if (estPageVideo(u)) return false;
  const chemin = u.split(/[?#]/)[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(chemin) || /\/video\/upload\//.test(chemin);
}
/** PURE — une image (extension, ou Cloudinary /image/upload/). */
export function estImage(u: string): boolean {
  const chemin = u.split(/[?#]/)[0].toLowerCase();
  return /\.(jpe?g|png|webp|avif|gif)$/.test(chemin) || /\/image\/upload\//.test(chemin);
}

/** PURE — le média de la carte, préfixé par le basePath pour les chemins locaux. */
export function mediaCours335(c: ChampsMedia335 | null | undefined, base = '', rang = 0): Media335 {
  const b = (base || '').replace(/\/+$/, '');
  const local = (s: string) => (s.startsWith('/') ? `${b}${s}` : s);
  const images = (Array.isArray(c?.images) ? c!.images : []).slice(0, IMAGES_MAX_335)
    .map(adresseSure).filter((s): s is string => !!s);
  const video = adresseSure(c?.videoUrl);
  const vignette = adresseSure(c?.thumbnail);
  const image = vignette || images[0] || (video && estImage(video) ? video : null);
  if (video && estFichierVideo(video)) return { type: 'video', src: local(video), poster: image ? local(image) : null };
  if (image) return { type: 'image', src: local(image) };
  const n = PHOTOS_DEFAUT_335.length;
  const r = Number.isInteger(rang) && rang > 0 ? rang % n : 0;
  return { type: 'defaut', src: `${b}${PHOTOS_DEFAUT_335[r]}`, credit: CREDIT_DEFAUT_335 };
}
