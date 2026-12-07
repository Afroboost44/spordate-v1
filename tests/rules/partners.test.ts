/**
 * SÉCURITÉ (consigne 041) — règles Firestore de `partners` : un partenaire ne s'active pas lui-même.
 *
 * Émulateur Firestore, projet de démonstration. Ce que ce banc prouve :
 *   A  la fiche EN ATTENTE que le code écrit (connexion, inscription) passe ;
 *   B  un compte connecté ne peut PLUS créer une fiche active, approuvée, à frais nuls, avec une date de fin, un code
 *      promo, ou à l'adresse d'un autre — c'était la faille ;
 *   C  il ne peut pas non plus se promouvoir ensuite (mise à jour), ni supprimer ;
 *   D  un anonyme n'écrit rien ;
 *   E  l'administrateur garde tous ses gestes (créer une fiche active offerte, valider, suspendre) ;
 *   F  une fiche déjà active et approuvée reste lisible et intacte : rien n'est désactivé.
 *
 * Exécution : firebase emulators:exec --only firestore 'npx tsx tests/rules/partners.test.ts'
 */
import {
  initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { Timestamp, doc, setDoc, updateDoc, deleteDoc, getDoc, type Firestore } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

const asFirestore = (x: unknown): Firestore => x as Firestore;
let passes = 0; let echecs = 0;
const section = (t: string) => console.log(`\n--- ${t} ---`);
async function doitPasser(l: string, p: Promise<unknown>) { try { await assertSucceeds(p); console.log(`PASS  ${l}`); passes++; } catch (e) { console.log(`FAIL  ${l}`, e ?? ''); echecs++; } }
async function doitEchouer(l: string, p: Promise<unknown>) { try { await assertFails(p); console.log(`PASS  ${l}`); passes++; } catch (e) { console.log(`FAIL  ${l}`, e ?? ''); echecs++; } }

const ALICE = 'uid_alice_041';
const MAIL_ALICE = 'alice@example.com';
const ADMIN = 'uid_admin_041';

/** La fiche EN ATTENTE, exactement telle que la page de connexion l'écrit (`creerPartenaireEnAttente`). */
function enAttente(extra: Record<string, unknown> = {}) {
  return {
    partnerId: `partner-${ALICE}`, name: 'Alice', email: MAIL_ALICE, phone: '', address: '', city: '', canton: '',
    type: 'studio', description: '', logo: '', images: [], status: 'pending_payment',
    subscriptionStatus: 'trial', subscriptionEnd: null, promoCode: '', referralId: '',
    isApproved: false, isActive: false, totalBookings: 0, totalRevenue: 0, rating: 0, reviewCount: 0,
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...extra,
  };
}
/** L'ANCIENNE fiche que la page de connexion écrivait : active, approuvée, frais à 0. */
const ancienneFicheActive = () => enAttente({ status: undefined, subscriptionStatus: 'active', monthlyFee: 0, isApproved: true, isActive: true });

async function main(): Promise<void> {
  const env: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-spordate-partners-041',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: 'localhost', port: 8080 },
  });
  const alice = () => asFirestore(env.authenticatedContext(ALICE, { email: MAIL_ALICE }).firestore());
  const admin = () => asFirestore(env.authenticatedContext(ADMIN, { email: 'admin@example.com' }).firestore());
  const anonyme = () => asFirestore(env.unauthenticatedContext().firestore());
  const neuf = async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(asFirestore(ctx.firestore()), 'users', ADMIN), { role: 'admin' }); });
  };
  const sansUndefined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const ref = (db: Firestore, id = `partner-${ALICE}`) => doc(db, 'partners', id);

  section('A — la fiche EN ATTENTE écrite par le code passe');
  await neuf();
  await doitPasser('A1 connexion : fiche en attente de paiement, à son adresse', setDoc(ref(alice()), enAttente()));
  await neuf();
  await doitEchouer('A2 identifiant LIBRE : refusé — la fiche d\'un compte s\'appelle forcément partner-<son identifiant>', setDoc(ref(alice(), 'identifiant-libre'), enAttente({ partnerId: 'identifiant-libre' })));
  await doitEchouer('A3 occuper la fiche d\'un AUTRE compte (partner-<autre>), même en attente et à sa propre adresse : refusé', setDoc(ref(alice(), 'partner-uid_victime'), enAttente({ partnerId: 'partner-uid_victime' })));
  await doitEchouer('A4 occuper l\'ancienne clé d\'un autre compte (partners/<autre>) : refusé', setDoc(ref(alice(), 'uid_victime'), enAttente({ partnerId: 'uid_victime' })));

  section('B — un compte connecté ne peut PLUS s\'activer lui-même (la faille)');
  const interdits: Array<[string, Record<string, unknown>]> = [
    ['B1 l\'ANCIENNE fiche de la page de connexion (active, approuvée, frais à 0)', sansUndefined(ancienneFicheActive())],
    ['B2 statut « active » seul', enAttente({ subscriptionStatus: 'active' })],
    ['B3 « approuvé » seul', enAttente({ isApproved: true })],
    ['B4 « isActive » seul', enAttente({ isActive: true })],
    ['B5 des frais mensuels (même à 0)', enAttente({ monthlyFee: 0 })],
    ['B6 des frais mensuels (payants)', enAttente({ monthlyFee: 4900 })],
    ['B7 une date de fin', enAttente({ subscriptionEnd: Timestamp.fromDate(new Date('2099-01-01')) })],
    ['B8 un code promo', enAttente({ promoCode: 'GRATUIT' })],
    ['B9 le statut « en attente de validation » (réservé au serveur)', enAttente({ status: 'pending_validation' })],
    ['B10 un rôle', enAttente({ role: 'admin' })],
    ['B11 un solde', enAttente({ balance: 100000 })],
    ['B12 un compte Stripe', enAttente({ stripeAccountId: 'acct_x' })],
    ['B13 la fiche d\'un AUTRE (autre adresse)', enAttente({ email: 'victime@example.com' })],
    ['B14 statut « cancelled » puis réactivation impossible : statut autre que « trial »', enAttente({ subscriptionStatus: 'expired' })],
  ];
  for (const [nom, fiche] of interdits) { await neuf(); await doitEchouer(nom, setDoc(ref(alice()), fiche)); }

  section('C — ni promotion après coup, ni suppression');
  await neuf(); await setDoc(ref(alice()), enAttente());
  await doitEchouer('C1 passer sa fiche à « active »', updateDoc(ref(alice()), { subscriptionStatus: 'active' }));
  await doitEchouer('C2 s\'approuver', updateDoc(ref(alice()), { isApproved: true, isActive: true }));
  await doitEchouer('C3 se donner une date de fin lointaine', updateDoc(ref(alice()), { subscriptionEnd: Timestamp.fromDate(new Date('2099-01-01')) }));
  await doitEchouer('C4 réécrire toute la fiche en active (setDoc sur une fiche existante)', setDoc(ref(alice()), sansUndefined(ancienneFicheActive())));
  await doitEchouer('C5 supprimer sa fiche', deleteDoc(ref(alice())));

  section('D — un anonyme n\'écrit rien');
  await neuf();
  await doitEchouer('D1 créer une fiche en attente sans être connecté', setDoc(ref(anonyme()), enAttente()));
  await doitPasser('D2 la lecture publique d\'une fiche reste possible (annuaire)', getDoc(ref(anonyme())));

  section('E — l\'administrateur garde tous ses gestes');
  await neuf();
  await doitPasser('E1 créer une fiche active OFFERTE pour un partenaire (page d\'installation)', setDoc(ref(admin(), 'partner-offert'), sansUndefined({ ...ancienneFicheActive(), partnerId: 'partner-offert', email: 'offert@example.com' })));
  await setDoc(ref(alice()), enAttente());
  await doitPasser('E2 valider une fiche en attente', updateDoc(ref(admin()), { isApproved: true, isActive: true, subscriptionStatus: 'active' }));
  await doitPasser('E3 suspendre une fiche', updateDoc(ref(admin()), { isActive: false }));

  section('F — une fiche déjà active reste intacte (rien n\'est désactivé)');
  await neuf();
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(ref(asFirestore(ctx.firestore())), sansUndefined(ancienneFicheActive())); });
  const lu = await getDoc(ref(alice()));
  if (lu.exists() && lu.data()?.subscriptionStatus === 'active' && lu.data()?.isApproved === true) { console.log('PASS  F1 la fiche existante se lit, toujours active et approuvée'); passes++; } else { console.log('FAIL  F1'); echecs++; }
  await doitEchouer('F2 son titulaire ne peut toujours pas la modifier (comme avant)', updateDoc(ref(alice()), { name: 'Autre nom' }));

  await env.cleanup();
  console.log(`\n=== ${passes} PASS / ${echecs} FAIL ===`);
  if (echecs) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
