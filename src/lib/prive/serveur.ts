/**
 * 276 — Accès SERVEUR (Admin SDK) aux documents privés. Voir ./chemins.ts.
 * Les règles Firestore ne s'appliquent pas ici : ces fonctions sont réservées aux routes /api.
 */
import type { Firestore, DocumentData } from 'firebase-admin/firestore';
import { DOC_PRIVE_PARTNER, DOC_PRIVE_USER, DOC_REVENUS_PARTNER, SOUS_COLLECTION_PRIVE, fusionnerRevenus, lireAvecRepli } from './chemins';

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

/** 287 — Revenus privés d'un partenaire (partners/{id}/prive/revenus). */
export function refRevenusPartner(db: Firestore, partnerId: string) {
  return db.collection('partners').doc(partnerId).collection(SOUS_COLLECTION_PRIVE).doc(DOC_REVENUS_PARTNER);
}

/** Revenus d'un partenaire : cumuls additionnés (nouvel endroit + ancien champ public), valeurs nouvel endroit d'abord. */
export async function lireRevenusPartner(db: Firestore, partnerId: string, donneesPartner: DocumentData | null | undefined): Promise<Record<string, unknown>> {
  let prive: DocumentData | null = null;
  try {
    const s = await refRevenusPartner(db, partnerId).get();
    prive = s.exists ? s.data() || null : null;
  } catch (err) {
    console.warn('[prive287] lecture partners/prive/revenus impossible, repli sur l\'ancien champ', err);
  }
  return fusionnerRevenus(prive, donneesPartner);
}

/**
 * 287 — Adresse e-mail d'un membre, pour LUI écrire (jamais pour l'identifier : l'identité passe par l'uid ou par
 * l'adresse VÉRIFIÉE de Firebase Auth, voir lib/partner/acces.ts).
 *  - compte anonymisé ou supprimé (anonymizedAt / softDeletedAt) : '' AVANT tout repli ;
 *  - Firebase Auth d'abord (source de vérité, non modifiable par le membre) ;
 *  - repli seulement si Auth ne répond pas ou n'a pas d'adresse : prive/compte, puis l'ancien champ public.
 * Ne lève jamais : '' si rien.
 */
export async function lireEmailMembre(db: Firestore, uid: string, donneesUser?: DocumentData | null): Promise<string> {
  if (!uid) return '';
  let u: DocumentData | null | undefined = donneesUser;
  if (u === undefined) {
    try { const s = await db.collection('users').doc(uid).get(); u = s.exists ? s.data() || null : null; } catch { u = null; }
  }
  if (u && (u.anonymizedAt || u.softDeletedAt)) return '';
  try {
    const { getAdminAuth } = await import('@/lib/firebase/admin');
    const compte = await (await getAdminAuth()).getUser(uid);
    if (compte?.disabled) return '';
    if (compte?.email) return String(compte.email);
  } catch {
    /* Auth indisponible ou compte inconnu : repli Firestore */
  }
  const prive = await lirePriveUser(db, uid);
  const e = lireAvecRepli<string>(prive, u, 'email');
  return typeof e === 'string' ? e.trim() : '';
}
