/**
 * 276 — Côté navigateur (admin) : supprimer une fiche partenaire AVEC ses coordonnées privées
 * (partners/{pid}/prive/coordonnees : téléphone, IBAN, titulaire), en un seul lot atomique.
 * Les règles autorisent l'admin à écrire les deux. Utilisée par admin/manage et lib/db.ts.
 */
import { doc, writeBatch, type Firestore } from 'firebase/firestore';
import { DOC_PRIVE_PARTNER, DOC_REVENUS_PARTNER, SOUS_COLLECTION_PRIVE } from './chemins';

export async function supprimerFichePartenaire(db: Firestore, partnerId: string): Promise<void> {
  const lot = writeBatch(db);
  lot.delete(doc(db, 'partners', partnerId, SOUS_COLLECTION_PRIVE, DOC_PRIVE_PARTNER));
  lot.delete(doc(db, 'partners', partnerId, SOUS_COLLECTION_PRIVE, DOC_REVENUS_PARTNER));   // 287 — revenus privés
  lot.delete(doc(db, 'partners', partnerId));
  await lot.commit();
}
