/**
 * SÉCURITÉ (consigne 041) — L'ACCÈS PARTENAIRE EST DÉCIDÉ PAR LE SERVEUR.
 *
 * Avant : la page de connexion créait elle-même un partenaire « actif » et « approuvé », et le seul contrôle vivait
 * dans le navigateur (`src/app/partner/layout.tsx`), sans lire la date de fin.
 * Maintenant : un partenaire ne devient actif et approuvé QUE par un chemin serveur — paiement Stripe vérifié (webhook),
 * validation par l'administrateur, accès offert par l'administrateur. Le navigateur ne peut plus écrire ces champs
 * (`firestore.rules`), et cette fonction est la seule règle « ce partenaire a-t-il accès ? ».
 *
 * RÉSERVÉ AU SERVEUR : ce fichier charge le module d'administration. Une page du navigateur importe la décision
 * pure depuis `decisionAcces.ts`, jamais depuis ici.
 *
 * AUCUNE DONNÉE EXISTANTE N'EST MODIFIÉE : un partenaire déjà actif et approuvé garde son accès, quelle que soit la
 * façon dont il l'a obtenu. Le tri des comptes existants se décide à part.
 */

import { getAdminAuth } from '@/lib/firebase/admin';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { deciderAccesPartenaire, type RaisonAcces } from '@/lib/partner/decisionAcces';

export { deciderAccesPartenaire, type RaisonAcces };

/**
 * Retrouver LA fiche de ce compte, par des clés qu'il ne peut pas falsifier.
 *   1. `partners/partner-<identifiant>` : la seule fiche qu'un navigateur peut créer, et seulement pour lui-même (règles).
 *   2. `partners/<identifiant>` : ancienne convention.
 *   3. par l'adresse du compte TELLE QUE FIREBASE AUTHENTICATION LA CONNAÎT, et seulement si elle est VÉRIFIÉE —
 *      jamais `users/<id>.email`, que l'utilisateur écrit lui-même, et jamais une adresse non vérifiée (n'importe qui
 *      peut ouvrir un compte avec l'adresse d'un autre tant qu'elle n'est pas confirmée). Une fiche trouvée ainsi est
 *      refusée si son identifiant la rattache à un AUTRE compte (`partner-<autre>`), ou si l'adresse en désigne
 *      plusieurs. Les adresses sont comparées sans tenir compte de la casse.
 *
 * CONSÉQUENCE À CONNAÎTRE : un partenaire dont la fiche a un ancien identifiant libre ET dont l'adresse n'est pas
 * vérifiée n'est plus retrouvé. L'inventaire les compte ; le remède est de recopier leur fiche sous `partner-<id>`
 * (geste d'administration), pas de les relier par l'adresse à l'exécution.
 */
export type AdresseDuCompte = { email: string | null; verifiee: boolean };

export async function trouverFichePartenaire(db: any, uid: string, lireEmail: (uid: string) => Promise<AdresseDuCompte>): Promise<Record<string, any> | null> {
  for (const id of [`partner-${uid}`, uid]) {
    const snap = await db.collection('partners').doc(id).get();
    if (snap.exists) return { ...(snap.data() || {}), docId: id };
  }
  const adresse = await lireEmail(uid);                          // lue seulement si les deux clés directes n'ont rien donné
  const email = String(adresse?.email || '').trim();
  if (!email || adresse.verifiee !== true) return null;          // adresse absente ou NON VÉRIFIÉE : aucune liaison
  // Les fiches enregistrent l'adresse telle que saisie : on cherche la forme exacte, puis la forme en minuscules.
  const formes = email === email.toLowerCase() ? [email] : [email, email.toLowerCase()];
  const trouvees = new Map<string, any>();
  for (const forme of formes) {
    const q = await db.collection('partners').where('email', '==', forme).limit(2).get();
    for (const x of q.docs || []) trouvees.set(String(x.id), x);
  }
  if (trouvees.size !== 1) return null;                          // aucune, ou ambiguë : pas de décision par défaut
  const d = [...trouvees.values()][0];
  if (String(d.id).startsWith('partner-') && d.id !== `partner-${uid}`) return null;   // la fiche d'un autre compte
  const lien = d.data() || {};                                                          // 276 : rattachée à un AUTRE compte
  if ((lien.userId && lien.userId !== uid) || (lien.uid && lien.uid !== uid)) return null;
  return { ...(d.data() || {}), docId: d.id };
}

/** L'adresse du compte d'après Firebase Authentication (jamais d'après un document), et si elle est vérifiée. */
export async function emailDuCompte(uid: string): Promise<AdresseDuCompte> {
  const compte = await (await getAdminAuth()).getUser(uid);
  return { email: compte?.email ? String(compte.email) : null, verifiee: compte?.emailVerified === true };
}

/** 287 — Comme emailDuCompte, mais un compte INEXISTANT vaut « pas d'adresse » ; toute autre erreur (panne) remonte. */
export async function emailDuCompteOuAucun(uid: string): Promise<AdresseDuCompte> {
  try {
    return await emailDuCompte(uid);
  } catch (err) {
    if ((err as { code?: string })?.code === 'auth/user-not-found') return { email: null, verifiee: false };
    throw err;
  }
}

/**
 * L'accès de CE compte (identifiant déjà authentifié par l'appelant). Ne lève jamais : une panne = refus « illisible ».
 * `lireEmail` : comment lire l'adresse du compte (par défaut : Firebase Authentication) — injectable pour les tests.
 */
export async function accesPartenaire(db: any, uid: string, maintenantMs: number = Date.now(),
  lireEmail: (uid: string) => Promise<AdresseDuCompte> = emailDuCompte): Promise<{ ok: boolean; raison: RaisonAcces; partenaire: Record<string, any> | null }> {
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
