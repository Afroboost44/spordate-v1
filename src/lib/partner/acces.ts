/**
 * SÉCURITÉ (consigne 041) — L'ACCÈS PARTENAIRE EST DÉCIDÉ PAR LE SERVEUR.
 *
 * Avant : la page de connexion créait elle-même un partenaire « actif » et « approuvé », et le seul contrôle vivait
 * dans le navigateur (`src/app/partner/layout.tsx`), sans lire la date de fin.
 * Maintenant : un partenaire ne devient actif et approuvé QUE par un chemin serveur — paiement Stripe vérifié (webhook),
 * validation par l'administrateur, accès offert par l'administrateur. Le navigateur ne peut plus écrire ces champs
 * (`firestore.rules`), et cette fonction est la seule règle « ce partenaire a-t-il accès ? ».
 *
 * AUCUNE DONNÉE EXISTANTE N'EST MODIFIÉE : un partenaire déjà actif et approuvé garde son accès, quelle que soit la
 * façon dont il l'a obtenu. Le tri des comptes existants se décide à part.
 */
import { findPartnerDoc } from '@/lib/partner/findPartnerDoc';

/* eslint-disable @typescript-eslint/no-explicit-any */

export type RaisonAcces = 'ok' | 'admin' | 'aucun_partenaire' | 'paiement_requis' | 'resilie' | 'en_attente_de_validation' | 'echu' | 'illisible';

function enMs(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  if (v instanceof Date) return v.getTime();
  const t = Date.parse(String(v));
  return Number.isNaN(t) ? NaN : t;
}

/**
 * LA DÉCISION, PURE. Même ordre que l'écran de connexion (paiement, résiliation, validation), plus la date de fin :
 * une date de fin passée ferme l'accès ; une date absente n'en fixe pas ; une date illisible ferme (jamais « par défaut »).
 */
export function deciderAccesPartenaire(partenaire: Record<string, any> | null | undefined, maintenantMs: number): { ok: boolean; raison: RaisonAcces } {
  if (!partenaire) return { ok: false, raison: 'aucun_partenaire' };
  const statut = String(partenaire.subscriptionStatus || '');
  if (statut === 'cancelled') return { ok: false, raison: 'resilie' };
  if (statut !== 'active') return { ok: false, raison: 'paiement_requis' };
  if (partenaire.isApproved !== true) return { ok: false, raison: 'en_attente_de_validation' };
  const fin = enMs(partenaire.subscriptionEnd);
  if (fin !== null && (Number.isNaN(fin) || fin <= maintenantMs)) return { ok: false, raison: 'echu' };
  return { ok: true, raison: 'ok' };
}

/** L'accès de CE compte (identifiant déjà authentifié par l'appelant). Ne lève jamais : une panne = refus « illisible ». */
export async function accesPartenaire(db: any, uid: string, maintenantMs: number = Date.now()): Promise<{ ok: boolean; raison: RaisonAcces; partenaire: Record<string, any> | null }> {
  try {
    const profil = await db.collection('users').doc(uid).get();
    if (profil.exists && profil.data()?.role === 'admin') return { ok: true, raison: 'admin', partenaire: null };
    const docId = await findPartnerDoc(db, uid);
    if (!docId) return { ok: false, raison: 'aucun_partenaire', partenaire: null };
    const snap = await db.collection('partners').doc(docId).get();
    const partenaire = snap.exists ? { ...(snap.data() || {}), docId } : null;
    return { ...deciderAccesPartenaire(partenaire, maintenantMs), partenaire };
  } catch {
    return { ok: false, raison: 'illisible', partenaire: null };
  }
}
