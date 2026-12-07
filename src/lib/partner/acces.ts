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

import { getAdminAuth } from '@/lib/firebase/admin';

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

/**
 * Retrouver LA fiche de ce compte, par des clés qu'il ne peut pas falsifier.
 *   1. `partners/partner-<identifiant>` : la seule fiche qu'un navigateur peut créer, et seulement pour lui-même (règles).
 *   2. `partners/<identifiant>` : ancienne convention.
 *   3. par l'adresse du compte TELLE QUE FIREBASE AUTHENTICATION LA CONNAÎT — jamais `users/<id>.email`, que
 *      l'utilisateur écrit lui-même (il lui suffirait d'y mettre l'adresse d'un partenaire actif). Une fiche trouvée
 *      ainsi est refusée si son identifiant la rattache à un AUTRE compte (`partner-<autre>`), ou si l'adresse désigne
 *      plusieurs fiches.
 */
export async function trouverFichePartenaire(db: any, uid: string, lireEmail: (uid: string) => Promise<string | null>): Promise<Record<string, any> | null> {
  for (const id of [`partner-${uid}`, uid]) {
    const snap = await db.collection('partners').doc(id).get();
    if (snap.exists) return { ...(snap.data() || {}), docId: id };
  }
  const email = String((await lireEmail(uid)) || '').trim();     // lue seulement si les deux clés directes n'ont rien donné
  if (!email) return null;
  const q = await db.collection('partners').where('email', '==', email).limit(2).get();
  if (q.empty || q.docs.length !== 1) return null;                 // aucune, ou ambiguë : pas de décision par défaut
  const d = q.docs[0];
  if (String(d.id).startsWith('partner-') && d.id !== `partner-${uid}`) return null;   // la fiche d'un autre compte
  return { ...(d.data() || {}), docId: d.id };
}

/** L'adresse du compte d'après Firebase Authentication (jamais d'après un document). null si illisible. */
async function emailDuCompte(uid: string): Promise<string | null> {
  const compte = await (await getAdminAuth()).getUser(uid);
  return compte?.email ? String(compte.email) : null;
}

/**
 * L'accès de CE compte (identifiant déjà authentifié par l'appelant). Ne lève jamais : une panne = refus « illisible ».
 * `lireEmail` : comment lire l'adresse du compte (par défaut : Firebase Authentication) — injectable pour les tests.
 */
export async function accesPartenaire(db: any, uid: string, maintenantMs: number = Date.now(),
  lireEmail: (uid: string) => Promise<string | null> = emailDuCompte): Promise<{ ok: boolean; raison: RaisonAcces; partenaire: Record<string, any> | null }> {
  try {
    const profil = await db.collection('users').doc(uid).get();
    if (profil.exists && profil.data()?.role === 'admin') return { ok: true, raison: 'admin', partenaire: null };
    const fiche = await trouverFichePartenaire(db, uid, lireEmail);
    if (!fiche) return { ok: false, raison: 'aucun_partenaire', partenaire: null };
    return { ...deciderAccesPartenaire(fiche, maintenantMs), partenaire: fiche };
  } catch {
    return { ok: false, raison: 'illisible', partenaire: null };
  }
}
