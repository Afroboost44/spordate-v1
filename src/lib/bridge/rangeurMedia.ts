/**
 * 252 — Le rangement d'un média du profil dans Firebase Storage (SDK Admin, côté serveur Rencontre).
 * Remplaçable en test (`__setRangeurPourTest`) : aucun test ne touche un vrai stockage.
 */
import { getAdminDb } from '@/lib/firebase/admin';
import { adresseLecture } from '@/lib/bridge/profilMedia';

export type Rangeur = (chemin: string, octets: Buffer, contentType: string, jeton: string) => Promise<string>;

const rangeurFirebase: Rangeur = async (chemin, octets, contentType, jeton) => {
  await getAdminDb(); // initialise l'application Admin (mêmes identifiants que Firestore)
  const { getStorage } = await import('firebase-admin/storage');
  const nomBucket = (process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '').trim();
  if (!nomBucket) throw new Error('bucket_absent');
  await getStorage().bucket(nomBucket).file(chemin).save(octets, {
    resumable: false,
    contentType,
    metadata: { contentType, metadata: { firebaseStorageDownloadTokens: jeton } },
  });
  return adresseLecture(nomBucket, chemin, jeton, process.env.FIREBASE_STORAGE_EMULATOR_HOST || null);
};

let courant: Rangeur = rangeurFirebase;
export function __setRangeurPourTest(r: Rangeur | null): void { courant = r || rangeurFirebase; }
export function rangerMedia(chemin: string, octets: Buffer, contentType: string, jeton: string): Promise<string> {
  return courant(chemin, octets, contentType, jeton);
}
