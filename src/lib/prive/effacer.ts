/**
 * 276 — Effacement des données PRIVÉES d'un membre ou d'une fiche partenaire (Admin SDK, serveur).
 *
 * Supprimer ou anonymiser un membre doit aussi effacer :
 *   - users/{uid}/prive/*        (selfie, jeton push, contacts cachés, modération, signalement)
 *   - selfies/{uid}/* du Storage (les photos d'identité elles-mêmes)
 *   - les anciens champs publics de ces données (comptes pas encore migrés)
 * Ne lève jamais : renvoie ce qui a été fait, les échecs sont journalisés.
 */
import { CHAMPS_PRIVES_USERS, SOUS_COLLECTION_PRIVE } from './chemins';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbAdmin = any;

function nomDuBucket(): string {
  const explicite = (process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '').trim();
  if (explicite) return explicite;
  const projet = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || '').trim();
  return projet ? `${projet}.appspot.com` : '';
}

export async function effacerSousCollectionPrivee(ref: DbAdmin): Promise<number> {
  const snap = await ref.collection(SOUS_COLLECTION_PRIVE).get();
  for (const d of snap.docs) await d.ref.delete();
  return snap.size;
}

// Tests seulement : simuler une panne de l'effacement (Storage indisponible, etc.).
let _echecSimule: string | null = null;
export function __simulerEchecEffacementPourTests(message: string | null): void { _echecSimule = message; }

export async function effacerPriveMembre(
  db: DbAdmin,
  uid: string,
  options: { champsPublics?: boolean } = {},
): Promise<{ docsPrives: number; selfies: number; erreurs: string[] }> {
  const res = { docsPrives: 0, selfies: 0, erreurs: [] as string[] };
  if (_echecSimule) { res.erreurs.push(_echecSimule); return res; }
  const ref = db.collection('users').doc(uid);
  try { res.docsPrives = await effacerSousCollectionPrivee(ref); } catch (e) { res.erreurs.push('prive: ' + (e as Error).message); }
  try {
    const nom = nomDuBucket();
    if (!nom) throw new Error('bucket inconnu');
    const { getStorage } = await import('firebase-admin/storage');
    const bucket = getStorage().bucket(nom);
    const [fichiers] = await bucket.getFiles({ prefix: `selfies/${uid}/` });
    for (const f of fichiers) await f.delete();
    res.selfies = fichiers.length;
  } catch (e) { res.erreurs.push('selfies: ' + (e as Error).message); }
  if (options.champsPublics) {
    try {
      const { FieldValue } = await import('firebase-admin/firestore');
      const snap = await ref.get();
      if (snap.exists) {
        const effacer: Record<string, unknown> = {};
        for (const c of CHAMPS_PRIVES_USERS) if (c in (snap.data() || {})) effacer[c] = FieldValue.delete();
        if (Object.keys(effacer).length) await ref.update(effacer);
      }
    } catch (e) { res.erreurs.push('champs publics: ' + (e as Error).message); }
  }
  if (res.erreurs.length) console.warn('[prive/effacer] effacement incomplet', { uid, erreurs: res.erreurs });
  return res;
}
