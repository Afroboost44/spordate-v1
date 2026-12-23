/**
 * 276 — Accès SERVEUR (Admin SDK) aux documents privés. Voir ./chemins.ts.
 * Les règles Firestore ne s'appliquent pas ici : ces fonctions sont réservées aux routes /api.
 */
import type { Firestore, DocumentData } from 'firebase-admin/firestore';
import { DOC_PRIVE_PARTNER, DOC_PRIVE_USER, SOUS_COLLECTION_PRIVE, lireAvecRepli } from './chemins';

export function refPriveUser(db: Firestore, uid: string) {
  return db.collection('users').doc(uid).collection(SOUS_COLLECTION_PRIVE).doc(DOC_PRIVE_USER);
}
export function refPrivePartner(db: Firestore, partnerId: string) {
  return db.collection('partners').doc(partnerId).collection(SOUS_COLLECTION_PRIVE).doc(DOC_PRIVE_PARTNER);
}

/** Document privé d'un membre, ou null (absent ou illisible : on retombe alors sur l'ancien champ). */
export async function lirePriveUser(db: Firestore, uid: string): Promise<DocumentData | null> {
  try {
    const s = await refPriveUser(db, uid).get();
    return s.exists ? s.data() || null : null;
  } catch (err) {
    console.warn('[prive276] lecture users/prive impossible, repli sur l\'ancien champ', err);
    return null;
  }
}

export async function lirePrivePartner(db: Firestore, partnerId: string): Promise<DocumentData | null> {
  try {
    const s = await refPrivePartner(db, partnerId).get();
    return s.exists ? s.data() || null : null;
  } catch (err) {
    console.warn('[prive276] lecture partners/prive impossible, repli sur l\'ancien champ', err);
    return null;
  }
}

/** Jeton de notification d'un membre : nouvel endroit, sinon ancien champ de users. */
export async function lireFcmToken(db: Firestore, uid: string, donneesUser: DocumentData | null | undefined): Promise<string | undefined> {
  const prive = await lirePriveUser(db, uid);
  const t = lireAvecRepli<string>(prive, donneesUser, 'fcmToken');
  return typeof t === 'string' && t ? t : undefined;
}
