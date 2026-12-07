/**
 * PILOTE AFROBOOST — « COMPTE ORDINAIRE PROUVÉ ».
 *
 * À CÔTÉ du pont historique (`/api/bridge/verify`), qui n'est pas modifié. Le pilote privé de la connexion unique
 * d'Afroboost entre par un échange DÉDIÉ, reconnu par une audience dédiée et un secret dédié
 * (`AFRO_SPORDATE_PILOT_SECRET`, absent = éteint). Un jeton pilote refusé ne retombe JAMAIS sur le pont historique.
 *
 * LA DIFFÉRENCE AVEC LE PONT HISTORIQUE. Celui-ci retrouve ou crée un compte PAR SON ADRESSE et ouvre la session.
 * Le pilote, lui, n'ouvre une session que si TOUT est vrai, AVANT d'émettre quoi que ce soit :
 *   1. le compte désigné par son IDENTIFIANT existe, et porte bien l'adresse du jeton ;
 *   2. le registre de liaisons relie cette adresse à CET identifiant (pas à un autre) ;
 *   3. la POSSESSION du compte a été prouvée — la personne s'y est connectée (`link-existing`), ou le compte a été
 *      créé par l'activation consentie. Un lien écrit automatiquement par le pont historique ne prouve rien ;
 *   4. le compte n'est PAS privilégié (administrateur ou partenaire, d'après les rôles lus côté serveur) ;
 *   5. si l'un de ces points ne peut pas être vérifié : refus.
 *
 * FERMETURE. Firebase ne sait pas fermer UNE session : il ne sait que révoquer TOUS les jetons d'un compte, ce qui
 * déconnecterait ses autres appareils. La fermeture du pilote est donc COOPÉRATIVE : la session du pilote est notée
 * « fermée » côté serveur, et l'appareil ouvert par le pilote, qui la consulte, se déconnecte. Ce n'est pas une
 * révocation forte : voir `fermerSessionPilote`.
 */
import crypto from 'node:crypto';
import { isAdminEmail } from '@/lib/sports';

/* eslint-disable @typescript-eslint/no-explicit-any */

export const EMETTEUR = 'afroboost';
export const AUDIENCE_PILOTE = 'spordate-pilote';
export const AUDIENCE_PILOTE_FERMER = 'spordate-pilote-fermer';
/** Consigne 037 : l'ouverture du compte DU PROPRIÉTAIRE (configuré), même s'il est privilégié. */
export const AUDIENCE_PILOTE_PROPRIETAIRE = 'spordate-pilote-proprietaire';

export function proprietaireConfigure(): string {
  return String(process.env.SPORDATE_PILOT_OWNER_UID || '').trim();
}
export const COLLECTION_PREUVES = 'bridge_identity_proofs';
export const COLLECTION_SESSIONS_PILOTE = 'bridge_pilot_sessions';
export const DUREE_JETON_MAX_S = 5 * 60;

export type PreuvePossession = 'link-existing' | 'activation';

export function secretPilote(): string {
  return process.env.AFRO_SPORDATE_PILOT_SECRET || '';
}

export type ChargePilote = {
  aud?: string; iss?: string; exp?: number; iat?: number; jti?: string;
  email?: string; uid?: string; sid?: string;
};

function depuisB64Url(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

/** Lit un jeton du pilote : HS256 exigé, signature en temps constant, émetteur, audience, durée courte, numéro. */
export function lireJetonPilote(jeton: string, secret: string, audience: string, maintenantMs: number): ChargePilote | null {
  if (!jeton || !secret) return null;
  const parties = jeton.split('.');
  if (parties.length !== 3) return null;
  const [entete, charge, signature] = parties;
  let alg = '';
  try { alg = JSON.parse(depuisB64Url(entete).toString('utf8'))?.alg; } catch { return null; }
  if (alg !== 'HS256') return null;
  const attendue = crypto.createHmac('sha256', secret).update(`${entete}.${charge}`).digest();
  const recue = depuisB64Url(signature);
  if (attendue.length !== recue.length || !crypto.timingSafeEqual(attendue, recue)) return null;
  let c: ChargePilote;
  try { c = JSON.parse(depuisB64Url(charge).toString('utf8')) as ChargePilote; } catch { return null; }
  if (c.aud !== audience || c.iss !== EMETTEUR) return null;
  const exp = typeof c.exp === 'number' ? c.exp : 0;
  const iat = typeof c.iat === 'number' ? c.iat : 0;
  if (!exp || !iat || exp * 1000 <= maintenantMs) return null;
  if (exp - iat > DUREE_JETON_MAX_S) return null;             // un jeton long n'est pas un jeton du pilote
  if (!String(c.jti || '').trim()) return null;               // sans numéro, il ne pourrait pas être consommé une fois
  return c;
}

/** PURE. Administrateur ou partenaire ? `emailAuthentifie` vient de Firebase Authentication, `role` de `users/{uid}`. */
export function estComptePrivilegie(entree: { emailAuthentifie?: string | null; role?: string | null }): boolean {
  const role = String(entree?.role || '').trim().toLowerCase();
  return role === 'admin' || role === 'partner' || isAdminEmail(entree?.emailAuthentifie);
}

export type RefusPilote = '' | 'compte_absent' | 'compte_different' | 'possession_non_prouvee' | 'compte_privilegie' | 'compte_inverifiable';

/**
 * LA DÉCISION, PURE. '' = la session peut être émise ; sinon la raison du refus.
 * `roleLu` : le document `users/{uid}` a-t-il pu être lu ? S'il ne l'a pas été, on ne sait pas si le compte est
 * privilégié : refus.
 */
export function deciderEntreePilote(e: {
  uidJeton: string; emailJeton: string;
  compte: { uid: string; email: string } | null;
  uidIndex: string; preuve: boolean; roleLu: boolean; role: string | null;
}): RefusPilote {
  const uid = String(e.uidJeton || '').trim();
  const email = String(e.emailJeton || '').trim().toLowerCase();
  if (!uid || !email || !e.compte) return 'compte_absent';
  if (e.compte.uid !== uid || String(e.compte.email || '').trim().toLowerCase() !== email) return 'compte_different';
  if (!e.uidIndex) return 'compte_absent';                      // aucune liaison pour cette adresse
  if (e.uidIndex !== uid) return 'compte_different';            // l'adresse est liée à un AUTRE compte
  if (!e.roleLu) return 'compte_inverifiable';
  if (estComptePrivilegie({ emailAuthentifie: e.compte.email, role: e.role })) return 'compte_privilegie';
  if (!e.preuve) return 'possession_non_prouvee';
  return '';
}

/** Note que la possession de ce compte a été PROUVÉE. Jamais écrit par le pont historique. */
export async function enregistrerPreuve(db: any, p: { uid: string; emailKey: string; kind: PreuvePossession; maintenant?: Date }): Promise<void> {
  const uid = String(p.uid || '').trim();
  if (!uid || !p.emailKey) return;
  await db.collection(COLLECTION_PREUVES).doc(uid).set({ spordateUid: uid, emailKey: p.emailKey, kind: p.kind, provedAt: p.maintenant || new Date() });
}

/** La preuve de possession vaut-elle pour CE compte et CETTE adresse ? */
export async function possessionProuvee(db: any, uid: string, emailKey: string): Promise<boolean> {
  const snap = await db.collection(COLLECTION_PREUVES).doc(uid).get();
  if (!snap || !snap.exists) return false;
  const d = snap.data() || {};
  return String(d.spordateUid || '') === uid && String(d.emailKey || '') === emailKey;
}

/**
 * Ferme UNE session du pilote. Idempotent : rend `true` seulement si CET appel l'a fermée.
 * CE QUE CELA FERME, EXACTEMENT : la session du pilote est notée « fermée » ; l'appareil ouvert par le pilote la
 * consulte (`/api/bridge/pilot/status`) et se déconnecte. Les AUTRES appareils du compte ne sont pas touchés.
 * CE QUE CELA NE FAIT PAS : le jeton de rafraîchissement Firebase de cet appareil n'est pas révoqué (Firebase ne
 * sait révoquer que TOUS les jetons d'un compte). Un appareil qui ignorerait la consigne resterait connecté.
 */
export async function fermerSessionPilote(db: any, sid: string, uid: string, maintenant?: Date): Promise<{ connue: boolean; fermee: boolean }> {
  const ref = db.collection(COLLECTION_SESSIONS_PILOTE).doc(sid);
  return db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { connue: false, fermee: false };
    const d = snap.data() || {};
    if (String(d.uid || '') !== uid) return { connue: false, fermee: false };     // la session d'un autre compte : rien
    if (d.status !== 'open') return { connue: true, fermee: false };
    tx.set(ref, { ...d, status: 'closed', closedAt: maintenant || new Date() });
    return { connue: true, fermee: true };
  });
}

/**
 * LA DÉCISION DU MODE PROPRIÉTAIRE, PURE. '' = la session peut être émise.
 * Mêmes exigences que le mode ordinaire (compte existant, même adresse, liaison vers CET identifiant, possession
 * prouvée, rôle lisible), SAUF le refus des comptes privilégiés — remplacé par : l'identifiant doit être EXACTEMENT
 * celui du propriétaire configuré. Tout AUTRE compte, privilégié ou non, est refusé.
 */
export function deciderEntreeProprietaire(e: {
  uidJeton: string; emailJeton: string; uidProprietaire: string;
  compte: { uid: string; email: string } | null;
  uidIndex: string; preuve: boolean; roleLu: boolean;
}): RefusPilote | 'compte_non_autorise' {
  const uid = String(e.uidJeton || '').trim();
  const email = String(e.emailJeton || '').trim().toLowerCase();
  if (!e.uidProprietaire || uid !== e.uidProprietaire) return 'compte_non_autorise';
  if (!email || !e.compte) return 'compte_absent';
  if (e.compte.uid !== uid || String(e.compte.email || '').trim().toLowerCase() !== email) return 'compte_different';
  if (!e.uidIndex) return 'compte_absent';
  if (e.uidIndex !== uid) return 'compte_different';
  if (!e.roleLu) return 'compte_inverifiable';                  // ses droits doivent être RELUS avant d'ouvrir
  if (!e.preuve) return 'possession_non_prouvee';
  return '';
}
