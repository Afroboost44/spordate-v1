/**
 * PILOTE AFROBOOST — « compte ordinaire prouvé » : recette locale. Base et annuaire FACTICES, aucun réseau.
 *
 *   A  éteint par défaut : sans secret du pilote, les trois routes répondent 404 ;
 *   B  entrée historique INCHANGÉE (elle ouvre toujours, et n'écrit aucune preuve) ;
 *   C  accès pilote d'un compte ordinaire dont la possession est prouvée ;
 *   D  refus AVANT toute émission : administrateur, partenaire, autre compte, lien automatique sans preuve,
 *      compte absent, rôle illisible — et un refus n'écrit rien ;
 *   E  jeton : usage unique (rejeu, rejeu concurrent), durée courte, audience dédiée, jamais de repli ;
 *   F  preuves : `link-existing` et l'activation en écrivent une ; le pont historique n'en écrit pas ;
 *   G  resolve-links : `privilegie` et `prouve`, absents quand on ne peut pas savoir ;
 *   H  fermeture : authentifiée, idempotente, liée au compte ET à la session ; deux appareils — seul celui du pilote
 *      est fermé ; AUCUNE révocation globale des jetons du compte.
 *
 * Exécution : npx tsx tests/bridge/pilote.test.ts
 */
export {};

/* eslint-disable @typescript-eslint/no-explicit-any */

import crypto from 'node:crypto';

const SECRET_HISTORIQUE = 'secret-historique-de-banc-jamais-en-production';
const SECRET_PILOTE = 'secret-pilote-de-banc-jamais-en-production';
process.env.AFRO_SPORDATE_SHARED_SECRET = SECRET_HISTORIQUE;
process.env.AFRO_SPORDATE_PILOT_SECRET = SECRET_PILOTE;

import { creerFirestoreFactice } from './fakeFirestore';
import { __setAdminDbForTesting, __setAdminAuthForTesting } from '../../src/lib/firebase/admin';
import { COLLECTION_INDEX, COLLECTION_LIENS, cleIndexEmail, enregistrerLiaison } from '../../src/lib/bridge/identityLink';
import {
  AUDIENCE_PILOTE, AUDIENCE_PILOTE_FERMER, COLLECTION_PREUVES, COLLECTION_SESSIONS_PILOTE, deciderEntreePilote,
  enregistrerPreuve, estComptePrivilegie, lireJetonPilote,
} from '../../src/lib/bridge/pilote';
import { ADMIN_EMAILS } from '../../src/lib/sports';

let passes = 0;
let echecs = 0;
function vrai(label: string, cond: boolean, detail = ''): void {
  if (cond) { console.log(`  ✓ ${label}`); passes++; } else { console.error(`  ✗ ${label}\n      ${detail || 'condition fausse'}`); echecs++; }
}
function section(t: string): void { console.log(`\n--- ${t} ---`); }
function b64url(buf: Buffer | string): string { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function forger(charge: Record<string, unknown>, secret: string, alg = 'HS256'): string {
  const e = b64url(JSON.stringify({ alg, typ: 'JWT' })); const c = b64url(JSON.stringify(charge));
  return `${e}.${c}.${b64url(crypto.createHmac('sha256', secret).update(`${e}.${c}`).digest())}`;
}
let n = 0;
function jetonPilote(extra: Record<string, unknown> = {}, secret = SECRET_PILOTE): string {
  const t = Math.floor(Date.now() / 1000);
  return forger({ aud: AUDIENCE_PILOTE, iss: 'afroboost', iat: t, exp: t + 120, jti: `pj_${++n}`, email: 'awa@exemple.invalid', uid: 'uid-awa', sid: `sid_pilote_${n}`, ...extra }, secret);
}
function requete(corps: unknown): any { return { json: async () => corps }; }

const ADMIN = Array.from(ADMIN_EMAILS as any)[0] as string;

/** Annuaire factice : `comptes` = uid -> e-mail. `revocations` compte toute révocation GLOBALE (il ne doit pas y en avoir). */
function creerAuth(comptes: Record<string, string>, jetonsId: Record<string, any> = {}) {
  const journal: string[] = [];
  return {
    journal, revocations: [] as string[],
    async getUser(uid: string) { if (!comptes[uid]) throw new Error('auth/user-not-found'); return { uid, email: comptes[uid] }; },
    async getUserByEmail(email: string) { const uid = Object.keys(comptes).find((u) => comptes[u] === email); if (!uid) throw new Error('auth/user-not-found'); return { uid, email }; },
    async createUser({ email }: { email: string }) { const uid = `uid_cree_${Object.keys(comptes).length}`; comptes[uid] = email; journal.push(`createUser:${uid}`); return { uid, email }; },
    async createCustomToken(uid: string, claims: Record<string, unknown>) { journal.push(`session:${uid}:${JSON.stringify(claims)}`); return `custom_${uid}`; },
    async verifyIdToken(t: string) { if (!jetonsId[t]) throw new Error('auth/argument-error'); return jetonsId[t]; },
    async revokeRefreshTokens(uid: string) { (this as any).revocations.push(uid); },
  };
}

async function principal() {
  const { POST: entrer } = await import('../../src/app/api/bridge/pilot/verify/route');
  const { POST: fermer } = await import('../../src/app/api/bridge/pilot/close/route');
  const { POST: etat } = await import('../../src/app/api/bridge/pilot/status/route');
  const { POST: historique } = await import('../../src/app/api/bridge/verify/route');
  const { POST: resoudre } = await import('../../src/app/api/bridge/resolve-links/route');

  /** Un monde : Awa (ordinaire, prouvée), Lia (liée par le pont, non prouvée), un partenaire, un administrateur. */
  async function monde() {
    const db: any = creerFirestoreFactice();
    // Le vrai Firestore sait lire plusieurs documents d'un coup ; le double l'apprend ici (lecture seule).
    db.getAll = async (...refs: any[]) => Promise.all(refs.map((r: any) => r.get()));
    const jetonsId: Record<string, any> = {};
    const auth: any = creerAuth({ 'uid-awa': 'awa@exemple.invalid', 'uid-lia': 'lia@exemple.invalid', 'uid-part': 'partenaire@exemple.invalid', 'uid-admin': ADMIN, 'uid-voleur': 'voleur@exemple.invalid' }, jetonsId);
    __setAdminDbForTesting(db); __setAdminAuthForTesting(auth);
    for (const [uid, email] of [['uid-awa', 'awa@exemple.invalid'], ['uid-lia', 'lia@exemple.invalid'], ['uid-part', 'partenaire@exemple.invalid'], ['uid-admin', ADMIN]] as const) {
      await enregistrerLiaison(db, { uid, email, origine: 'compte' });
    }
    await db.collection('users').doc('uid-awa').set({ role: 'user' });
    await db.collection('users').doc('uid-lia').set({ role: 'user' });
    await db.collection('users').doc('uid-part').set({ role: 'partner' });
    await db.collection('users').doc('uid-admin').set({ role: 'admin' });
    for (const [uid, email] of [['uid-awa', 'awa@exemple.invalid'], ['uid-part', 'partenaire@exemple.invalid'], ['uid-admin', ADMIN]] as const) {
      await enregistrerPreuve(db, { uid, emailKey: cleIndexEmail(email), kind: 'link-existing' });
    }
    return { db, auth, jetonsId };
  }
  const nb = (db: any, col: string) => db.compter ? db.compter(col) : 0;

  section('A. éteint par défaut');
  {
    const m = await monde();
    delete process.env.AFRO_SPORDATE_PILOT_SECRET;
    const codes = [(await entrer(requete({ t: jetonPilote() }))).status, (await fermer(requete({ t: 'x' }))).status, (await etat(requete({ idToken: 'x' }))).status];
    vrai('A1 sans secret du pilote : entrée, fermeture et état répondent 404', JSON.stringify(codes) === '[404,404,404]', JSON.stringify(codes));
    vrai('A2 … et aucune session n’a été émise', m.auth.journal.filter((x: string) => x.startsWith('session:')).length === 0);
    process.env.AFRO_SPORDATE_PILOT_SECRET = SECRET_PILOTE;
  }

  section('B. entrée historique inchangée');
  {
    const m = await monde();
    const t = Math.floor(Date.now() / 1000);
    const r = await historique(requete({ t: forger({ email: 'lia@exemple.invalid', jti: 'h_1', aud: 'spordate', iss: 'afroboost', iat: t, exp: t + 900, origine: 'compte' }, SECRET_HISTORIQUE) }));
    const corps = await r.json();
    vrai('B1 le pont historique ouvre toujours la session, avec sa marque d’origine', r.status === 200 && corps.token === 'custom_uid-lia' && m.auth.journal.some((x: string) => x === 'session:uid-lia:{"via":"afroboost"}'), JSON.stringify(corps));
    const preuve = await m.db.collection(COLLECTION_PREUVES).doc('uid-lia').get();
    vrai('B2 … et il n’écrit AUCUNE preuve de possession', !preuve.exists);
  }

  section('C. accès pilote d’un compte ordinaire prouvé');
  {
    const m = await monde();
    const r = await entrer(requete({ t: jetonPilote({ sid: 'sid_pilote_awa' }) }));
    const corps = await r.json();
    vrai('C1 session émise, marquée « pilote », avec le numéro de la session du pilote', r.status === 200 && corps.token === 'custom_uid-awa' && corps.sid === 'sid_pilote_awa'
      && m.auth.journal.includes('session:uid-awa:{"via":"afroboost-pilote","pilotSid":"sid_pilote_awa"}'), JSON.stringify(corps) + m.auth.journal.join('|'));
    const s = await m.db.collection(COLLECTION_SESSIONS_PILOTE).doc('sid_pilote_awa').get();
    vrai('C2 la session du pilote est notée ouverte, pour ce compte', s.exists && s.data().uid === 'uid-awa' && s.data().status === 'open');
    vrai('C3 aucun compte créé, aucune liaison modifiée', !m.auth.journal.some((x: string) => x.startsWith('createUser')) && (await m.db.collection(COLLECTION_LIENS).doc('uid-awa').get()).data().origine === 'compte');
  }

  section('D. refus AVANT toute émission');
  {
    const cas: Array<[string, Record<string, unknown>, string]> = [
      ['administrateur', { email: ADMIN, uid: 'uid-admin' }, 'compte_privilegie'],
      ['partenaire', { email: 'partenaire@exemple.invalid', uid: 'uid-part' }, 'compte_privilegie'],
      ['lien automatique du pont, possession non prouvée', { email: 'lia@exemple.invalid', uid: 'uid-lia' }, 'possession_non_prouvee'],
      ['identifiant d’un AUTRE compte pour cette adresse', { email: 'awa@exemple.invalid', uid: 'uid-voleur' }, 'compte_different'],
      ['adresse d’un autre, identifiant d’Awa', { email: 'lia@exemple.invalid', uid: 'uid-awa' }, 'compte_different'],
      ['compte inexistant', { email: 'personne@exemple.invalid', uid: 'uid-inconnu' }, 'compte_absent'],
      ['compte existant mais jamais lié', { email: 'voleur@exemple.invalid', uid: 'uid-voleur' }, 'compte_absent'],
    ];
    for (const [nom, charge, attendu] of cas) {
      const m = await monde();
      const r = await entrer(requete({ t: jetonPilote(charge) }));
      const corps = await r.json();
      const sessions = m.auth.journal.filter((x: string) => x.startsWith('session:')).length;
      const ouvertes = (await m.db.collection(COLLECTION_SESSIONS_PILOTE).doc(String((charge as any).sid || `sid_pilote_${n}`)).get()).exists;
      vrai(`D ${nom} -> 403 « ${attendu} », aucune session, rien d’écrit`, r.status === 403 && corps.error === attendu && sessions === 0 && !ouvertes, `${r.status} ${JSON.stringify(corps)}`);
    }
    const m = await monde();
    m.db.collection = ((orig: any) => (nom: string) => { if (nom === 'users') throw new Error('base illisible'); return orig(nom); })(m.db.collection.bind(m.db));
    const r = await entrer(requete({ t: jetonPilote() }));
    vrai('D rôle illisible (base en panne) -> 403 « compte_inverifiable », jamais d’ouverture par défaut', r.status === 403 && (await r.json()).error === 'compte_inverifiable');
    vrai('D règle pure : privilégié = rôle admin ou partner, ou adresse d’administrateur', estComptePrivilegie({ role: 'admin' }) && estComptePrivilegie({ role: 'partner' }) && estComptePrivilegie({ emailAuthentifie: ADMIN, role: 'user' }) && !estComptePrivilegie({ emailAuthentifie: 'awa@exemple.invalid', role: 'user' }) && !estComptePrivilegie({ role: null }));
    vrai('D règle pure : tout réuni -> entrée ; chaque manque -> son refus',
      deciderEntreePilote({ uidJeton: 'u', emailJeton: 'a@x.invalid', compte: { uid: 'u', email: 'A@x.invalid' }, uidIndex: 'u', preuve: true, roleLu: true, role: 'user' }) === ''
      && deciderEntreePilote({ uidJeton: 'u', emailJeton: 'a@x.invalid', compte: { uid: 'u', email: 'a@x.invalid' }, uidIndex: 'u', preuve: true, roleLu: false, role: null }) === 'compte_inverifiable'
      && deciderEntreePilote({ uidJeton: 'u', emailJeton: 'a@x.invalid', compte: null, uidIndex: 'u', preuve: true, roleLu: true, role: 'user' }) === 'compte_absent');
  }

  section('E. le jeton');
  {
    const m = await monde();
    const t = jetonPilote({ sid: 'sid_pilote_rejeu' });
    const r1 = await entrer(requete({ t })); const r2 = await entrer(requete({ t }));
    vrai('E1 rejeu : la seconde fois 409, une seule session émise', r1.status === 200 && r2.status === 409 && m.auth.journal.filter((x: string) => x.startsWith('session:')).length === 1);
    const m2 = await monde();
    const t2 = jetonPilote({ sid: 'sid_pilote_concurrent' });
    const codes = (await Promise.all(Array.from({ length: 8 }, () => entrer(requete({ t: t2 }))))).map((r: any) => r.status);
    vrai('E2 rejeu CONCURRENT (8 demandes) : une seule passe', codes.filter((c: number) => c === 200).length === 1 && codes.filter((c: number) => c === 409).length === 7 && m2.auth.journal.filter((x: string) => x.startsWith('session:')).length === 1, JSON.stringify(codes));
    const now = Math.floor(Date.now() / 1000);
    const refuses = [
      ['jeton long (1 heure)', jetonPilote({ exp: now + 3600 })], ['expiré', jetonPilote({ iat: now - 300, exp: now - 5 })], ['sans numéro', jetonPilote({ jti: '' })],
      ['mal signé', jetonPilote({}, 'autre-secret')], ['signé avec le secret HISTORIQUE', jetonPilote({}, SECRET_HISTORIQUE)], ['audience historique', jetonPilote({ aud: 'spordate' })],
      ['audience de fermeture', jetonPilote({ aud: AUDIENCE_PILOTE_FERMER })], ['algorithme « none »', forger({ aud: AUDIENCE_PILOTE, iss: 'afroboost', iat: now, exp: now + 60, jti: 'x', email: 'awa@exemple.invalid', uid: 'uid-awa', sid: 'sid_pilote_none' }, SECRET_PILOTE, 'none')],
    ] as const;
    const m3 = await monde();
    const st = await Promise.all(refuses.map(([, j]) => entrer(requete({ t: j }))));
    vrai('E3 jeton long, expiré, sans numéro, mal signé, secret historique, autre audience, « none » : tous 401', st.every((r: any) => r.status === 401), JSON.stringify(st.map((r: any) => r.status)));
    vrai('E4 … et aucun n’a ouvert de session', m3.auth.journal.filter((x: string) => x.startsWith('session:')).length === 0);
    const rh = await historique(requete({ t: jetonPilote() }));
    vrai('E5 un jeton du pilote présenté au pont HISTORIQUE : refusé (401) — jamais de repli', rh.status === 401 && m3.auth.journal.filter((x: string) => x.startsWith('session:')).length === 0);
    vrai('E6 lecture pure : un jeton correct est lu, un jeton d’une autre audience ne l’est pas', !!lireJetonPilote(jetonPilote(), SECRET_PILOTE, AUDIENCE_PILOTE, Date.now()) && !lireJetonPilote(jetonPilote(), SECRET_PILOTE, AUDIENCE_PILOTE_FERMER, Date.now()));
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../src/app/api/bridge/pilot/verify/route.ts'), 'utf8');
    vrai('E7 le code de l’entrée du pilote n’appelle ni le pont historique, ni la création de compte', !/bridge\/verify\/route|createUser|getUserByEmail|AFRO_SPORDATE_SHARED_SECRET/.test(src));
  }

  section('F. les preuves de possession');
  {
    const m = await monde();
    const { POST: lier } = await import('../../src/app/api/bridge/link-existing/route');
    const now = Math.floor(Date.now() / 1000);
    m.jetonsId['id-lia'] = { uid: 'uid-lia', email: 'lia@exemple.invalid' };
    const activation = forger({ aud: 'spordate-activate', iss: 'afroboost', iat: now, exp: now + 600, jti: 'act_1', email: 'lia@exemple.invalid', consent: true }, SECRET_HISTORIQUE);
    const avant = await entrer(requete({ t: jetonPilote({ email: 'lia@exemple.invalid', uid: 'uid-lia' }) }));
    const r = await lier(requete({ t: activation, idToken: 'id-lia' }));
    const preuve = await m.db.collection(COLLECTION_PREUVES).doc('uid-lia').get();
    vrai('F1 `link-existing` (la personne s’est connectée à son compte) écrit la preuve', r.status === 200 && preuve.exists && preuve.data().kind === 'link-existing' && preuve.data().emailKey === cleIndexEmail('lia@exemple.invalid'), `${r.status}`);
    const apres = await entrer(requete({ t: jetonPilote({ email: 'lia@exemple.invalid', uid: 'uid-lia' }) }));
    vrai('F2 avant la preuve : refusée ; après : le pilote ouvre', avant.status === 403 && apres.status === 200, `${avant.status} ${apres.status}`);
  }

  section('G. resolve-links');
  {
    const m = await monde();
    const now = Math.floor(Date.now() / 1000);
    const srv = () => forger({ aud: 'spordate-link-resolve', iss: 'afroboost', iat: now, exp: now + 30 }, SECRET_HISTORIQUE);
    const r = await resoudre(requete({ t: srv(), emails: ['awa@exemple.invalid', 'lia@exemple.invalid', 'partenaire@exemple.invalid', ADMIN, 'personne@exemple.invalid'] }));
    const res = (await r.json()).resultats;
    vrai('G1 compte ordinaire prouvé : lié, non privilégié, prouvé', JSON.stringify(res['awa@exemple.invalid']) === JSON.stringify({ lie: true, uid: 'uid-awa', prouve: true, privilegie: false }), JSON.stringify(res['awa@exemple.invalid']));
    vrai('G2 lien automatique : lié, non prouvé', res['lia@exemple.invalid'].prouve === false && res['lia@exemple.invalid'].privilegie === false);
    vrai('G3 partenaire et administrateur : privilégiés', res['partenaire@exemple.invalid'].privilegie === true && res[ADMIN].privilegie === true);
    vrai('G4 adresse non liée : `lie: false`, rien d’autre', JSON.stringify(res['personne@exemple.invalid']) === '{"lie":false}');
    m.auth.getUser = async () => { throw new Error('annuaire muet'); };
    const r2 = await resoudre(requete({ t: srv(), emails: ['awa@exemple.invalid'] }));
    const res2 = (await r2.json()).resultats['awa@exemple.invalid'];
    vrai('G5 annuaire illisible : `privilegie` est ABSENT (invérifiable), jamais « faux »', res2.lie === true && !('privilegie' in res2), JSON.stringify(res2));
  }

  section('H. fermeture, deux appareils');
  {
    const m = await monde();
    await entrer(requete({ t: jetonPilote({ sid: 'sid_pilote_ferme' }) }));
    // Deux appareils d'Awa : celui ouvert par le pilote (son jeton porte la session du pilote), et son téléphone habituel.
    m.jetonsId['id-pilote'] = { uid: 'uid-awa', pilotSid: 'sid_pilote_ferme' };
    m.jetonsId['id-telephone'] = { uid: 'uid-awa' };
    const lire = async (id: string) => (await etat(requete({ idToken: id }))).json();
    const avant = [await lire('id-pilote'), await lire('id-telephone')];
    const now = Math.floor(Date.now() / 1000);
    const jf = (extra: Record<string, unknown> = {}, secret = SECRET_PILOTE) => forger({ aud: AUDIENCE_PILOTE_FERMER, iss: 'afroboost', iat: now, exp: now + 60, jti: `f_${++n}`, uid: 'uid-awa', sid: 'sid_pilote_ferme', ...extra }, secret);
    const mauvais = [(await fermer(requete({ t: jf({}, 'autre-secret') }))).status, (await fermer(requete({ t: jetonPilote({ sid: 'sid_pilote_ferme' }) }))).status];
    vrai('H1 fermeture authentifiée : mal signée ou jeton d’entrée -> 401, la session reste ouverte', JSON.stringify(mauvais) === '[401,401]' && (await lire('id-pilote')).open === true, JSON.stringify(mauvais));
    const autre = await (await fermer(requete({ t: jf({ uid: 'uid-lia' }) }))).json();
    vrai('H2 fermeture demandée pour un AUTRE compte : rien n’est fermé', autre.fermee === false && autre.connue === false && (await lire('id-pilote')).open === true, JSON.stringify(autre));
    const f1 = await (await fermer(requete({ t: jf() }))).json();
    const f2 = await (await fermer(requete({ t: jf() }))).json();
    vrai('H3 fermeture : faite une fois, idempotente ensuite ; la réponse dit ce qui est fait', f1.fermee === true && f2.fermee === false && f2.connue === true && f1.revocation === 'cooperative' && f1.autres_appareils === 'non_touches', JSON.stringify([f1, f2]));
    const apres = [await lire('id-pilote'), await lire('id-telephone')];
    vrai('H4 DEUX APPAREILS : celui du pilote apprend que sa session est fermée ; le téléphone habituel n’est pas concerné',
      avant[0].open === true && apres[0].open === false && apres[0].pilote === true && apres[1].open === true && apres[1].pilote === false, JSON.stringify([avant, apres]));
    vrai('H5 AUCUNE révocation globale des jetons du compte (les autres appareils restent connectés)', m.auth.revocations.length === 0);
    const inconnue = await (await fermer(requete({ t: jf({ sid: 'sid_jamais_ouverte' }) }))).json();
    vrai('H6 session inconnue : réponse neutre, rien de créé', inconnue.ok === true && inconnue.connue === false && !(await m.db.collection(COLLECTION_SESSIONS_PILOTE).doc('sid_jamais_ouverte').get()).exists);
    vrai('H7 l’état exige un vrai jeton d’identité', (await etat(requete({ idToken: 'invente' }))).status === 401 && (await etat(requete({}))).status === 400);
    void nb; void COLLECTION_INDEX;
  }

  section('I. compte DU PROPRIÉTAIRE (consigne 037)');
  {
    const { POST: proprietaire } = await import('../../src/app/api/bridge/pilot/owner/route');
    const jp = (extra: Record<string, unknown> = {}, secret = SECRET_PILOTE) => {
      const t = Math.floor(Date.now() / 1000);
      return forger({ aud: 'spordate-pilote-proprietaire', iss: 'afroboost', iat: t, exp: t + 120, jti: `po_${++n}`, email: ADMIN, uid: 'uid-admin', sid: `sid_proprio_${n}`, ...extra }, secret);
    };
    const m = await monde();
    delete process.env.SPORDATE_PILOT_OWNER_UID;
    vrai('I1 sans identifiant du propriétaire configuré : 404, aucune session', (await proprietaire(requete({ t: jp() }))).status === 404 && m.auth.journal.filter((x: string) => x.startsWith('session:')).length === 0);
    process.env.SPORDATE_PILOT_OWNER_UID = 'uid-admin';
    const r = await proprietaire(requete({ t: jp({ sid: 'sid_proprio_ok' }) }));
    const d = await r.json();
    vrai('I2 le compte ADMINISTRATEUR du propriétaire s’ouvre, avec ses droits habituels (rien d’ajouté au jeton)',
      r.status === 200 && d.token === 'custom_uid-admin' && d.privilegie === true && m.auth.journal.includes('session:uid-admin:{"via":"afroboost-pilote","pilotSid":"sid_proprio_ok"}'), JSON.stringify(d));
    vrai('I3 aucun rôle modifié', (await m.db.collection('users').doc('uid-admin').get()).data().role === 'admin');
    const autre = await proprietaire(requete({ t: jp({ email: 'partenaire@exemple.invalid', uid: 'uid-part' }) }));
    vrai('I4 un AUTRE compte privilégié (partenaire) : refusé « compte_non_autorise »', autre.status === 403 && (await autre.json()).error === 'compte_non_autorise');
    const ord = await proprietaire(requete({ t: jp({ email: 'awa@exemple.invalid', uid: 'uid-awa' }) }));
    vrai('I5 un compte ordinaire par ce chemin : refusé aussi', ord.status === 403 && (await ord.json()).error === 'compte_non_autorise');
    vrai('I6 bon identifiant, adresse d’un autre : refusé', (await proprietaire(requete({ t: jp({ email: 'awa@exemple.invalid' }) }))).status === 403);
    await m.db.collection(COLLECTION_PREUVES).doc('uid-admin').set({ spordateUid: 'uid-admin', emailKey: 'autre', kind: 'link-existing', provedAt: new Date() });
    const sansPreuve = await proprietaire(requete({ t: jp() }));
    vrai('I7 possession non prouvée : refusé, même pour le propriétaire', sansPreuve.status === 403 && (await sansPreuve.json()).error === 'possession_non_prouvee');
    await enregistrerPreuve(m.db, { uid: 'uid-admin', emailKey: cleIndexEmail(ADMIN), kind: 'link-existing' });
    const t = jp();
    vrai('I8 rejeu : 409', (await proprietaire(requete({ t }))).status === 200 && (await proprietaire(requete({ t }))).status === 409);
    const refuses = await Promise.all([jp({}, SECRET_HISTORIQUE), jp({ aud: 'spordate-pilote' }), jp({ exp: Math.floor(Date.now() / 1000) + 3600 })].map((x) => proprietaire(requete({ t: x }))));
    vrai('I9 secret historique, audience du mode ordinaire, jeton long : 401', refuses.every((x: any) => x.status === 401));
    vrai('I10 un jeton PROPRIÉTAIRE au mode ordinaire : 401 ; au pont historique : 401', (await entrer(requete({ t: jp() }))).status === 401 && (await historique(requete({ t: jp() }))).status === 401);
    m.jetonsId['id-proprio'] = { uid: 'uid-admin', pilotSid: 'sid_proprio_ok' };
    const now = Math.floor(Date.now() / 1000);
    const f = await (await fermer(requete({ t: forger({ aud: AUDIENCE_PILOTE_FERMER, iss: 'afroboost', iat: now, exp: now + 60, jti: `f_${++n}`, uid: 'uid-admin', sid: 'sid_proprio_ok' }, SECRET_PILOTE) }))).json();
    vrai('I11 la session du propriétaire se ferme comme les autres (coopérative)', f.fermee === true && (await (await etat(requete({ idToken: 'id-proprio' }))).json()).open === false);
  }

  console.log(`\n=== ${passes} PASS / ${echecs} FAIL ===`);
  if (echecs) process.exit(1);
}

principal().catch((e) => { console.error(e); process.exit(1); });
