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

/** 366 — l'origine des médias des offres : ils sont servis par AFROBOOST (/api/files/…), jamais par SporDate. */
export const ORIGINE_MEDIAS_366 = 'https://afroboost.com';

/** 366 (revue) — les SEULS hôtes acceptés pour un média d'offre : afroboost.com et Cloudinary (médias du site). */
export const HOTES_MEDIAS_366: readonly string[] = ['afroboost.com', 'www.afroboost.com', 'res.cloudinary.com'];

/** PURE — une adresse https d'un hôte de la liste blanche (comparaison EXACTE), sans identifiant ni mot de passe. */
export function hoteMediaAutorise366(u: URL): boolean {
  return u.protocol === 'https:' && !u.username && !u.password && !u.port && HOTES_MEDIAS_366.includes(u.hostname.toLowerCase());
}

/** PURE — l'origine des médias : celle réglée si elle est sûre (https, hôte de la liste, rien d'autre), sinon afroboost.com. */
export function origineMediasSure366(origine: unknown): string {
  if (typeof origine !== 'string' || !origine.trim()) return ORIGINE_MEDIAS_366;
  try {
    const u = new URL(origine.trim());
    if (!hoteMediaAutorise366(u) || (u.pathname !== '/' && u.pathname !== '') || u.search || u.hash) return ORIGINE_MEDIAS_366;
    return u.origin;
  } catch { return ORIGINE_MEDIAS_366; }
}

/** PURE — 366 : un chemin RELATIF d'une offre (« /api/files/… ») est un fichier d'afroboost.com ; préfixé par le basePath
 *  de SporDate (/rencontre/api/files/…), il répondait 404 (image cassée chez le coach, 27/12). Adresse absolue.
 *  Une adresse ABSOLUE n'est gardée que si son hôte est dans la liste blanche (sinon null : la carte prend son repli). */
export function urlMediaOffre366(u: string, origine: string = ORIGINE_MEDIAS_366): string | null {
  if (u.startsWith('/')) return `${origineMediasSure366(origine)}${u}`;
  try { const x = new URL(u); return hoteMediaAutorise366(x) ? x.href : null; } catch { return null; }
}

/** PURE — la photo par défaut d'un rang (339 : les 3 photos Lucas Vuitel alternent), préfixée par le basePath. */
export function photoDefaut335(base = '', rang = 0): string {
  const b = (base || '').replace(/\/+$/, '');
  const n = PHOTOS_DEFAUT_335.length;
  const r = Number.isInteger(rang) && rang > 0 ? rang % n : 0;
  return `${b}${PHOTOS_DEFAUT_335[r]}`;
}

/**
 * PURE — le média de la carte.
 *  - Les médias de l'offre (chemins relatifs) deviennent des adresses ABSOLUES d'afroboost.com (366).
 *  - 366 : un FICHIER VIDÉO rangé dans `thumbnail` ou `images[]` (cas réel « PULSE x10 ») n'est jamais posé dans un
 *    <img> : il devient la vidéo de la carte.
 *  - Une vidéo sans image d'aperçu prend la photo par défaut en aperçu : jamais de cadre noir ni gris pendant le chargement.
 *  - `repli` : la photo par défaut du rang, prise par la carte si le média échoue au chargement (jamais d'image cassée).
 */
export function mediaCours335(c: ChampsMedia335 | null | undefined, base = '', rang = 0,
  origine: string = ORIGINE_MEDIAS_366): Media335 & { repli: string } {
  // 366 (revue) : chaque adresse passe par adresseSure PUIS par la liste blanche des hôtes ; tout le reste est ignoré.
  const sure = (x: unknown): string | null => { const a = adresseSure(x); return a ? urlMediaOffre366(a, origine) : null; };
  const candidats = [c?.thumbnail, ...(Array.isArray(c?.images) ? c!.images : []).slice(0, IMAGES_MAX_335)]
    .map(sure).filter((s): s is string => !!s);
  const videoUrl = sure(c?.videoUrl);
  const image = candidats.find((s) => !estFichierVideo(s)) || (videoUrl && estImage(videoUrl) ? videoUrl : null);
  const video = videoUrl && estFichierVideo(videoUrl) ? videoUrl : candidats.find(estFichierVideo) || null;
  const repli = photoDefaut335(base, rang);
  if (video) return { type: 'video', src: video, poster: image || repli, repli };
  if (image) return { type: 'image', src: image, repli };
  return { type: 'defaut', src: repli, credit: CREDIT_DEFAUT_335, repli };
}
