/**
 * SÉCURITÉ (consigne 041) — l'accès partenaire décidé par le SERVEUR. Base factice, aucun réseau.
 *
 *   A  la décision pure : statut, validation, DATE DE FIN (jamais lue avant) ;
 *   B  `accesPartenaire` : les trois façons de retrouver une fiche, l'administrateur, la panne ;
 *   C  la route /api/partner/access : jeton exigé, réponse minimale ;
 *   D  la route /api/partner/register-promo : code relu par le serveur, fiche jamais approuvée ;
 *   E  la création de séance refuse un partenaire sans accès.
 *
 * Exécution : npx tsx tests/partner/acces.test.ts
 */
export {};

/* eslint-disable @typescript-eslint/no-explicit-any */

import { creerFirestoreFactice } from '../bridge/fakeFirestore';
import { __setAdminDbForTesting, __setAdminAuthForTesting } from '../../src/lib/firebase/admin';
import { __setVerifyAuthForTesting } from '../../src/lib/auth/verifyAuth';
import { accesPartenaire, deciderAccesPartenaire } from '../../src/lib/partner/acces';

let passes = 0; let echecs = 0;
const vrai = (l: string, c: boolean, d = '') => { if (c) { console.log(`  ✓ ${l}`); passes++; } else { console.error(`  ✗ ${l}\n      ${d || 'condition fausse'}`); echecs++; } };
const section = (t: string) => console.log(`\n--- ${t} ---`);
const N = Date.parse('2026-12-07T12:00:00Z');
const jour = 86400000;
const actif = (extra: Record<string, unknown> = {}) => ({ subscriptionStatus: 'active', isApproved: true, isActive: true, subscriptionEnd: null, ...extra });
const requete = (corps: unknown, jeton = 'j') => ({ json: async () => corps, headers: new Headers(jeton ? { authorization: `Bearer ${jeton}` } : {}) }) as any;

/** Le double de la base n'a pas de requête `where` : on lui en ajoute une, en lecture seule. */
function avecRequetes(db: any) {
  const collectionOrig = db.collection.bind(db);
  db.collection = (nom: string) => {
    const c = collectionOrig(nom);
    const filtres: Array<[string, unknown]> = [];
    const constructeur: any = {
      where(champ: string, _op: string, valeur: unknown) { filtres.push([champ, valeur]); return constructeur; },
      limit() { return constructeur; },
      async get() {
        const docs = (db.lister ? db.lister(nom) : []).filter((d: any) => filtres.every(([k, v]) => (d.data() || {})[k] === v));
        return { empty: docs.length === 0, docs };
      },
    };
    c.where = (champ: string, op: string, valeur: unknown) => { filtres.length = 0; return constructeur.where(champ, op, valeur); };
    return c;
  };
  return db;
}

async function principal() {
  section('A. la décision');
  vrai('A1 actif, approuvé, sans date de fin : accès', deciderAccesPartenaire(actif(), N).ok);
  vrai('A2 actif, approuvé, date de fin FUTURE : accès', deciderAccesPartenaire(actif({ subscriptionEnd: new Date(N + 30 * jour) }), N).ok);
  vrai('A3 actif, approuvé, date de fin PASSÉE : refus « echu » (la date n\'était jamais lue avant)', deciderAccesPartenaire(actif({ subscriptionEnd: new Date(N - jour) }), N).raison === 'echu');
  vrai('A4 date de fin à l\'instant exact : refus', deciderAccesPartenaire(actif({ subscriptionEnd: N }), N).raison === 'echu');
  vrai('A5 date de fin au format Firestore (secondes) et en texte : lues', deciderAccesPartenaire(actif({ subscriptionEnd: { seconds: (N + jour) / 1000 } }), N).ok && deciderAccesPartenaire(actif({ subscriptionEnd: '2020-01-01' }), N).raison === 'echu');
  vrai('A6 date de fin illisible : refus (jamais d\'ouverture par défaut)', deciderAccesPartenaire(actif({ subscriptionEnd: 'pas-une-date' }), N).raison === 'echu');
  vrai('A7 en attente de paiement (« trial », « expired », vide) : refus', ['trial', 'expired', '', undefined].every((s) => deciderAccesPartenaire(actif({ subscriptionStatus: s }), N).raison === 'paiement_requis'));
  vrai('A8 résilié : refus', deciderAccesPartenaire(actif({ subscriptionStatus: 'cancelled' }), N).raison === 'resilie');
  vrai('A9 payé mais pas encore validé : refus', deciderAccesPartenaire(actif({ isApproved: false }), N).raison === 'en_attente_de_validation');
  vrai('A10 aucune fiche : refus', deciderAccesPartenaire(null, N).raison === 'aucun_partenaire');
  vrai('A11 la fiche EN ATTENTE que la connexion crée désormais : refus', !deciderAccesPartenaire({ subscriptionStatus: 'trial', isApproved: false, isActive: false, subscriptionEnd: null }, N).ok);

  section('B. retrouver la fiche et décider');
  {
    const db: any = avecRequetes(creerFirestoreFactice());
    const fiches: Record<string, any> = {};
    db.lister = (nom: string) => (nom === 'partners' ? Object.entries(fiches).map(([id, v]) => ({ id, data: () => v })) : []);
    const sansEmail = async () => ({ email: null, verifiee: false });
    const verifiee = (email: string) => async () => ({ email, verifiee: true });
    await db.collection('partners').doc('partner-uid-prefixe').set(actif());
    await db.collection('partners').doc('uid-direct').set(actif({ subscriptionEnd: new Date(N - jour) }));
    await db.collection('users').doc('uid-admin').set({ role: 'admin' });
    await db.collection('partners').doc('partner-uid-attente').set({ subscriptionStatus: 'trial', isApproved: false });
    vrai('B1 fiche « partner-<identifiant> » active : accès', (await accesPartenaire(db, 'uid-prefixe', N, sansEmail)).ok);
    vrai('B2 fiche à l\'identifiant direct, échue : refus « echu »', (await accesPartenaire(db, 'uid-direct', N, sansEmail)).raison === 'echu');
    vrai('B3 administrateur : accès, sans fiche', (await accesPartenaire(db, 'uid-admin', N, sansEmail)).raison === 'admin');
    vrai('B4 fiche en attente : refus', (await accesPartenaire(db, 'uid-attente', N, sansEmail)).raison === 'paiement_requis');
    vrai('B5 compte sans fiche : refus', (await accesPartenaire(db, 'uid-inconnu', N, sansEmail)).raison === 'aucun_partenaire');
    const enPanne: any = { collection() { throw new Error('base en panne'); } };
    vrai('B6 base en panne : refus « illisible », aucune exception', (await accesPartenaire(enPanne, 'uid-prefixe', N, sansEmail)).raison === 'illisible');
    // Fiche à identifiant libre (ancienne inscription) : retrouvée par l'adresse du COMPTE, jamais par un document.
    fiches['fiche-libre-de-lina'] = actif({ email: 'lina@example.com' });
    await db.collection('partners').doc('fiche-libre-de-lina').set(fiches['fiche-libre-de-lina']);
    vrai('B7 ancienne fiche à identifiant libre : retrouvée par l\'adresse du compte (Firebase Authentication)',
      (await accesPartenaire(db, 'uid-lina', N, verifiee('lina@example.com'))).ok);
    vrai('B7b même adresse mais NON VÉRIFIÉE (n\'importe qui peut ouvrir un compte avec l\'adresse d\'un autre) : refus',
      (await accesPartenaire(db, 'uid-usurpateur', N, async () => ({ email: 'lina@example.com', verifiee: false }))).raison === 'aucun_partenaire');
    vrai('B7c adresse vérifiée écrite avec des majuscules : la fiche est retrouvée quand même', (await accesPartenaire(db, 'uid-lina', N, verifiee('Lina@Example.com'))).ok);
    await db.collection('users').doc('uid-voleur').set({ email: 'lina@example.com', role: 'user' });
    vrai('B8 FAUSSE ADRESSE dans son document utilisateur (celle d\'un partenaire actif) : IGNORÉE — refus',
      (await accesPartenaire(db, 'uid-voleur', N, verifiee('voleur@example.com'))).raison === 'aucun_partenaire');
    fiches['partner-uid-autre'] = actif({ email: 'partage@example.com' });
    vrai('B9 fiche rattachée à un AUTRE compte (partner-<autre>) : jamais servie, même avec la même adresse',
      (await accesPartenaire(db, 'uid-curieux', N, verifiee('partage@example.com'))).raison === 'aucun_partenaire');
    fiches['doublon-1'] = actif({ email: 'double@example.com' }); fiches['doublon-2'] = actif({ email: 'double@example.com' });
    vrai('B10 adresse qui désigne DEUX fiches : aucune décision par défaut — refus',
      (await accesPartenaire(db, 'uid-double', N, verifiee('double@example.com'))).raison === 'aucun_partenaire');
    vrai('B11 adresse du compte illisible : refus', (await accesPartenaire(db, 'uid-lina', N, sansEmail)).raison === 'aucun_partenaire');
  }

  section('C. la route /api/partner/access');
  {
    const db: any = avecRequetes(creerFirestoreFactice());
    db.lister = () => [];
    __setAdminDbForTesting(db);
    await db.collection('partners').doc('partner-uid-actif').set(actif({ name: 'Studio', partnerId: 'partner-uid-actif', email: 'secret@example.com', balance: 999 }));
    __setAdminAuthForTesting({ async getUser(uid: string) { return { uid, email: `${uid}@example.com`, emailVerified: true }; } } as any);
    const { GET } = await import('../../src/app/api/partner/access/route');
    __setVerifyAuthForTesting(async () => null);
    vrai('C1 sans jeton valide : 401', (await GET(requete(null, ''))).status === 401);
    __setVerifyAuthForTesting(async () => 'uid-actif');
    const r = await GET(requete(null)); const d = await r.json();
    vrai('C2 partenaire actif : accès', r.status === 200 && d.ok === true && d.raison === 'ok');
    vrai('C3 réponse minimale : ni adresse, ni solde', !JSON.stringify(d).includes('secret@example.com') && !('balance' in (d.partenaire || {})), JSON.stringify(d));
    __setVerifyAuthForTesting(async () => 'uid-sans-fiche');
    const r2 = await (await GET(requete(null))).json();
    vrai('C4 compte sans fiche : refus dit en clair', r2.ok === false && r2.raison === 'aucun_partenaire');
  }

  section('D. la route /api/partner/register-promo');
  {
    const db: any = avecRequetes(creerFirestoreFactice());
    db.lister = (nom: string) => (nom === 'promos' ? [{ id: 'p1', data: () => ({ code: 'BIENVENUE', isActive: true }) }, { id: 'p2', data: () => ({ code: 'ANCIEN', isActive: false }) }] : []);
    __setAdminDbForTesting(db);
    const { POST } = await import('../../src/app/api/partner/register-promo/route');
    const fiche = () => db.collection('partners').doc('partner-uid-neuf').get().then((s: any) => s.data());
    await db.collection('partners').doc('partner-uid-neuf').set({ subscriptionStatus: 'trial', isApproved: false, isActive: false, status: 'pending_payment', promoCode: '' });
    __setVerifyAuthForTesting(async () => null);
    vrai('D1 sans jeton : 401', (await POST(requete({ code: 'BIENVENUE' }, ''))).status === 401);
    __setVerifyAuthForTesting(async () => 'uid-neuf');
    vrai('D2 code inconnu : refusé, fiche inchangée', (await POST(requete({ code: 'INVENTE' }))).status === 400 && (await fiche()).subscriptionStatus === 'trial');
    vrai('D3 code désactivé : refusé', (await POST(requete({ code: 'ANCIEN' }))).status === 400 && (await fiche()).subscriptionStatus === 'trial');
    const ok = await POST(requete({ code: ' bienvenue ' })); const f = await fiche();
    vrai('D4 code valide (relu par le serveur) : frais à 0, code noté, en attente de validation', ok.status === 200 && f.subscriptionStatus === 'active' && f.monthlyFee === 0 && f.promoCode === 'BIENVENUE' && f.status === 'pending_validation', JSON.stringify(f));
    vrai('D5 … mais JAMAIS approuvée : l\'accès reste fermé jusqu\'à la validation par l\'administrateur', f.isApproved === false && !(await accesPartenaire(db, 'uid-neuf', N)).ok);
    vrai('D6 second appel : refusé (fiche déjà traitée)', (await POST(requete({ code: 'BIENVENUE' }))).status === 409);
    __setVerifyAuthForTesting(async () => 'uid-sans-fiche');
    vrai('D7 compte sans fiche : 404', (await POST(requete({ code: 'BIENVENUE' }))).status === 404);
  }

  section('E. le code du site n\'écrit plus les champs de droit');
  {
    const fs = require('node:fs'); const chemin = require('node:path');
    const lire = (f: string) => fs.readFileSync(chemin.join(__dirname, '../../src/app/partner', f), 'utf8');
    const connexion = lire('login/page.tsx'); const inscription = lire('register/page.tsx');
    vrai('E1 la page de connexion n\'écrit plus « active », « approuvé », frais, ni rôle partenaire',
      !/subscriptionStatus:\s*'active'/.test(connexion) && !/isApproved:\s*true/.test(connexion) && !/monthlyFee/.test(connexion) && !/role:\s*'partner'/.test(connexion));
    vrai('E2 la page d\'inscription n\'écrit plus « active » ni des frais', !/'active'/.test(inscription) && !/monthlyFee/.test(inscription));
    vrai('E3 le gabarit demande l\'accès au serveur', /\/api\/partner\/access/.test(lire('layout.tsx')));
    // Le build de production échouait : une page du navigateur importait le fichier serveur (module d'administration).
    const pages = ['layout.tsx', 'login/page.tsx', 'register/page.tsx'].map(lire).join('\n');
    vrai('E4 aucune page partenaire n\'importe le fichier SERVEUR de l\'accès ni le module d\'administration',
      !/from '@\/lib\/partner\/acces'/.test(pages) && !/firebase\/admin/.test(pages) && /from '@\/lib\/partner\/decisionAcces'/.test(lire('layout.tsx')));
    const pure = fs.readFileSync(chemin.join(__dirname, '../../src/lib/partner/decisionAcces.ts'), 'utf8');
    vrai('E5 la décision pure ne dépend de rien (aucun import)', !/^import /m.test(pure));
    // Consigne 043 (parcours navigateur) — deux parcours légitimes réparés.
    vrai('E6 un code promo saisi est soumis au serveur même si le navigateur n\'a pas pu le vérifier (visiteur sans compte)',
      /promoValid !== false/.test(inscription) && !/hasPromo = formData\.promoCode\.trim\(\) !== '' && promoValid === true/.test(inscription)
      && /catch \{[\s\S]{0,400}setPromoValid\(null\)/.test(inscription));
    vrai('E7 l\'écran de connexion applique la décision complète (date de fin) avant d\'envoyer au tableau de bord',
      /deciderAccesPartenaire\(partner[\s\S]{0,400}needs_payment[\s\S]{0,300}router\.push\('\/partner\/dashboard'\)/.test(connexion));
  }

  console.log(`\n=== ${passes} PASS / ${echecs} FAIL ===`);
  if (echecs) process.exit(1);
}
principal().catch((e) => { console.error(e); process.exit(1); });
