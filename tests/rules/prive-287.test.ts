/**
 * 287 — e-mail et date de naissance des membres, revenus des partenaires : hors des documents lisibles par d'autres.
 *   A. règles + données migrées : un autre membre ne lit ni l'e-mail ni la date de naissance ; personne ne lit les
 *      revenus d'un partenaire, sauf lui et l'admin (rôle admin, règle isAdmin()).
 *   B. migration (comptage puis écriture) : déplacement, année publique, cumuls ADDITIONNÉS, idempotence.
 *   C. âge affiché depuis l'année publique.
 *   D. webhook Stripe (simulé) : le crédit du partenaire va dans prive/revenus.
 *   E. Stripe Connect : getPartnerStripeAccount lit le compte au nouvel endroit (et avant migration, à l'ancien).
 *   F. demande de virement : solde = nouvel endroit + ancien, remis à zéro aux deux endroits.
 *   G. e-mail pour écrire au membre : prive, ancien champ, puis Firebase Auth.
 *   H. migration inverse : comptage, puis retour au public sans double comptage.
 *
 * Lancer : firebase emulators:exec --project demo-spordate-287 --only auth,firestore 'npx tsx tests/rules/prive-287.test.ts'
 */
const PROJET = 'demo-spordate-287';
process.env.GCLOUD_PROJECT = PROJET;
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = PROJET;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
delete process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

let ecarts = 0;
function verifier(nom: string, ok: boolean, detail = '') {
  if (!ok) ecarts++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCART '} ${nom}${detail ? ' — ' + detail : ''}`);
}
const lancer = (script: string, ...a: string[]) => {
  try { return execFileSync('npx', ['tsx', script, ...a], { encoding: 'utf8', env: { ...process.env } }); }
  catch (e) { return 'CODE≠0 ' + String((e as { stdout?: string }).stdout || '') + String((e as { stderr?: string }).stderr || ''); }
};
async function essai(f: () => Promise<unknown>) { try { await f(); return true; } catch { return false; } }
const M = (n: string) => `${n}@example.invalid`;

async function main() {
  if (!getApps().length) initializeApp({ projectId: PROJET });
  const adb = getFirestore(); const aauth = getAuth();
  const env = await initializeTestEnvironment({ projectId: PROJET, firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJET}/accounts`, { method: 'DELETE' });

  // ---- état de production d'AVANT la migration 287 (la 276 a déjà tourné) ----
  const A = (await aauth.createUser({ email: M('a'), password: 'Fictif-287-mot' })).uid;
  const B = (await aauth.createUser({ email: M('b'), password: 'Fictif-287-mot' })).uid;
  const P = (await aauth.createUser({ email: M('p'), password: 'Fictif-287-mot' })).uid;
  const ADM = (await aauth.createUser({ email: M('gestion'), password: 'Fictif-287-mot' })).uid;
  const PID = `partner-${P}`;
  const fini = { onboardingComplete: true, city: 'Neuchâtel', sports: [] };
  await adb.doc(`users/${A}`).set({ uid: A, ...fini, displayName: 'Amina', email: M('a'), birthDate: Timestamp.fromDate(new Date('1997-03-02')) });
  await adb.doc(`users/${B}`).set({ uid: B, ...fini, displayName: 'Bruno', email: M('b') });
  await adb.doc(`users/${P}`).set({ uid: P, ...fini, displayName: 'Studio', role: 'partner', email: M('p') });
  await adb.doc(`users/${ADM}`).set({ uid: ADM, ...fini, displayName: 'Gestion', role: 'admin', email: M('gestion') });
  await adb.doc(`partners/${PID}`).set({ partnerId: PID, name: 'Studio', email: M('p'), isActive: true,
    balance: 1000, totalRevenue: 5000, commissionPaid: 200, payoutCount: 2, stripeAccountId: 'acct_fictif_287', stripeChargesEnabled: true });
  await adb.doc(`partners/${PID}/prive/coordonnees`).set({ iban: 'CH9300762011623852957', ibanHolder: 'Studio Fictif' });

  console.log('\n== E1. Stripe Connect AVANT migration (ancien champ public)');
  const { getPartnerStripeAccount } = await import('../../src/lib/stripe/connectHelpers');
  verifier('getPartnerStripeAccount lit l\'ancien champ', (await getPartnerStripeAccount(P).catch((e) => String(e))) === 'acct_fictif_287');

  console.log('\n== D. webhook simulé APRÈS la mise en ligne, AVANT la migration : crédit au nouvel endroit');
  const { handlePaymentSuccess } = await import('../../src/app/api/webhooks/stripe/handler');
  await adb.doc('activities/act287').set({ activityId: 'act287', title: 'Yoga', partnerId: P, isActive: true });
  await adb.doc('sessions/ses287').set({ sessionId: 'ses287', activityId: 'act287', partnerId: P, title: 'Yoga', status: 'open',
    startAt: Timestamp.fromMillis(Date.now() + 5 * 864e5), endAt: Timestamp.fromMillis(Date.now() + 5 * 864e5 + 36e5), maxParticipants: 8, currentParticipants: 0, currentPrice: 2500, pricingTiers: [] });
  const inviteId = `${A}_${B}_ses287`;
  await adb.doc(`invites/${inviteId}`).set({ inviteId, fromUserId: A, toUserId: B, activityId: 'act287', sessionId: 'ses287', status: 'pending', mode: 'split',
    splitInviterAmountCents: 1250, splitInviteeAmountCents: 1250, expiresAt: Timestamp.fromMillis(Date.now() + 4 * 864e5) });
  await handlePaymentSuccess({ id: 'cs_287', payment_intent: 'pi_287', amount_total: 1250, payment_method_types: ['card'],
    metadata: { mode: 'invite-prepay', inviteId, fromUserId: A, toUserId: B, sessionId: 'ses287', activityId: 'act287', partnerId: P, inviteMode: 'split', amount: '1250', applicationFeeAmount: '250' } },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { paymentIntents: { retrieve: async () => ({ payment_method_types: ['card'] }) } } as any);
  const rev1 = (await adb.doc(`partners/${PID}/prive/revenus`).get()).data() || {};
  const pub1 = (await adb.doc(`partners/${PID}`).get()).data() || {};
  verifier('le crédit va dans prive/revenus', Number(rev1.balance) === 1000 && Number(rev1.totalRevenue) === 1250, JSON.stringify({ balance: rev1.balance, totalRevenue: rev1.totalRevenue, commissionPaid: rev1.commissionPaid }));
  verifier('le document public n\'est pas incrémenté', pub1.balance === 1000 && pub1.totalRevenue === 5000, JSON.stringify({ balance: pub1.balance, totalRevenue: pub1.totalRevenue }));
  const { lireRevenusPartner } = await import('../../src/lib/prive/serveur');
  const fus = await lireRevenusPartner(adb, PID, pub1);
  verifier('solde lu = ancien + nouveau (rien de perdu pendant la transition)', fus.balance === 2000 && fus.totalRevenue === 6250, JSON.stringify(fus));

  console.log('\n== B. migration');
  const comptage = lancer('scripts/migrer-prive-276.ts', '--projet', PROJET);
  const ligneU = comptage.split('\n').find((l) => l.startsWith('users:')) || '';
  verifier('comptage : MODE COMPTAGE et ÉMULATEUR', /MODE COMPTAGE/.test(comptage) && /\(ÉMULATEUR\)/.test(comptage));
  verifier('comptage : e-mail et date de naissance annoncés', /"email":4/.test(ligneU) && /"birthDate":1/.test(ligneU) && /années publiques à poser 1/.test(ligneU), ligneU);
  verifier('comptage : revenus annoncés', /partners\/revenus: .*à migrer 1/.test(comptage), comptage.split('\n').find((l) => l.startsWith('partners/revenus')) || comptage.slice(0, 300));
  verifier('comptage : rien n\'est écrit', 'email' in ((await adb.doc(`users/${A}`).get()).data() || {}) && 'balance' in ((await adb.doc(`partners/${PID}`).get()).data() || {}));
  const ecr = lancer('scripts/migrer-prive-276.ts', '--projet', PROJET, '--ecrire');
  verifier('écriture sans erreur', !ecr.startsWith('CODE≠0') && !/erreurs [1-9]/.test(ecr), ecr.split('\n').filter((l) => /^(users|partners)/.test(l)).join(' / '));
  const uA = (await adb.doc(`users/${A}`).get()).data() || {};
  const cA = (await adb.doc(`users/${A}/prive/compte`).get()).data() || {};
  verifier('users/A : plus d\'email ni de birthDate publics, birthYear = 1997', !('email' in uA) && !('birthDate' in uA) && uA.birthYear === 1997, JSON.stringify(Object.keys(uA)));
  verifier('prive/compte de A : email et birthDate', cA.email === M('a') && !!cA.birthDate);
  const pP = (await adb.doc(`partners/${PID}`).get()).data() || {};
  const rP = (await adb.doc(`partners/${PID}/prive/revenus`).get()).data() || {};
  verifier('partners public : plus aucun chiffre de revenus ni compte Stripe', !['balance', 'totalRevenue', 'commissionPaid', 'payoutCount', 'stripeAccountId', 'stripeChargesEnabled', 'lastSaleAt'].some((k) => k in pP), JSON.stringify(Object.keys(pP)));
  verifier('prive/revenus : cumuls ADDITIONNÉS, valeurs déplacées', rP.balance === 2000 && rP.totalRevenue === 6250 && rP.commissionPaid === 450 && rP.payoutCount === 2 && rP.stripeAccountId === 'acct_fictif_287' && rP.stripeChargesEnabled === true, JSON.stringify(rP));
  const re = lancer('scripts/migrer-prive-276.ts', '--projet', PROJET);
  verifier('recomptage : plus rien à migrer', /users: .*à migrer 0/.test(re) && /partners\/revenus: .*à migrer 0/.test(re));

  console.log('\n== A. règles, données migrées');
  const dbB = env.authenticatedContext(B, { email: M('b'), email_verified: true }).firestore() as unknown as Firestore;
  const vuParB = (await getDoc(doc(dbB, 'users', A))).data() || {};
  verifier('B lit le profil de A sans e-mail ni date de naissance, avec l\'année', !('email' in vuParB) && !('birthDate' in vuParB) && vuParB.birthYear === 1997);
  verifier('B ne lit pas users/A/prive/compte', await essai(() => assertFails(getDoc(doc(dbB, 'users', A, 'prive', 'compte')))));
  const dbAnon = env.unauthenticatedContext().firestore() as unknown as Firestore;
  const fichePub = (await getDoc(doc(dbAnon, 'partners', PID))).data() || {};
  verifier('un visiteur lit la fiche publique sans revenus ni compte Stripe', fichePub.name === 'Studio' && !('balance' in fichePub) && !('stripeAccountId' in fichePub));
  verifier('un visiteur ne lit pas prive/revenus', await essai(() => assertFails(getDoc(doc(dbAnon, 'partners', PID, 'prive', 'revenus')))));
  verifier('un membre ne lit pas prive/revenus', await essai(() => assertFails(getDoc(doc(dbB, 'partners', PID, 'prive', 'revenus')))));
  const dbP = env.authenticatedContext(P, { email: M('p') }).firestore() as unknown as Firestore;
  verifier('le partenaire lit SES revenus', await essai(() => assertSucceeds(getDoc(doc(dbP, 'partners', PID, 'prive', 'revenus')))));
  const dbAdm = env.authenticatedContext(ADM, { email: M('gestion') }).firestore() as unknown as Firestore;
  verifier('l\'admin lit les revenus et l\'e-mail', await essai(() => assertSucceeds(getDoc(doc(dbAdm, 'partners', PID, 'prive', 'revenus'))))
    && await essai(() => assertSucceeds(getDoc(doc(dbAdm, 'users', A, 'prive', 'compte')))));
  verifier('le partenaire ne peut pas écrire ses revenus', await essai(() => assertFails(setDoc(doc(dbP, 'partners', PID, 'prive', 'revenus'), { balance: 999999 }, { merge: true }))));
  const dbA = env.authenticatedContext(A, { email: M('a') }).firestore() as unknown as Firestore;
  verifier('A lit son propre e-mail privé', ((await getDoc(doc(dbA, 'users', A, 'prive', 'compte'))).data() || {}).email === M('a'));

  console.log('\n== C. âge affiché');
  const { agePublic } = await import('../../src/lib/profile/extras');
  const an = new Date().getFullYear();
  verifier('âge depuis l\'année publique', agePublic(vuParB) === an - 1997, `${agePublic(vuParB)} vs ${an - 1997}`);
  const avantAnniv = new Date() < new Date(an, 2, 2);
  verifier('âge exact si la date est encore là (transition)', agePublic({ birthDate: new Date('1997-03-02') }) === an - 1997 - (avantAnniv ? 1 : 0));
  verifier('aucun âge sans donnée', agePublic({}) === null);

  console.log('\n== E2. Stripe Connect APRÈS migration');
  verifier('getPartnerStripeAccount lit prive/revenus', (await getPartnerStripeAccount(P).catch((e) => String(e))) === 'acct_fictif_287');

  console.log('\n== F. demande de virement');
  await adb.doc(`partners/${PID}`).set({ balance: 50 }, { merge: true });   // reste d'un ancien solde public (transition)
  const { __setVerifyAuthForTesting } = await import('../../src/lib/auth/verifyAuth');
  __setVerifyAuthForTesting(async () => P);
  const { POST: virement } = await import('../../src/app/api/wallet/request-payout/route');
  const r = await virement(new Request('http://localhost/api/wallet/request-payout', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer x' }, body: JSON.stringify({ partnerId: PID }) }) as never);
  const corps = await r.json().catch(() => ({}));
  __setVerifyAuthForTesting(null);
  const rP2 = (await adb.doc(`partners/${PID}/prive/revenus`).get()).data() || {};
  const pP2 = (await adb.doc(`partners/${PID}`).get()).data() || {};
  verifier('virement demandé pour ancien + nouveau solde', r.status === 200 && corps.amountCents === 2050, `HTTP ${r.status} ${JSON.stringify(corps)}`);
  verifier('solde à 0 aux deux endroits, compteur absolu', rP2.balance === 0 && !('balance' in pP2) && rP2.payoutCount === 3, JSON.stringify({ rev: rP2.balance, pub: pP2.balance, n: rP2.payoutCount }));

  console.log('\n== G. e-mail pour écrire au membre');
  const { lireEmailMembre } = await import('../../src/lib/prive/serveur');
  verifier('prive/compte d\'abord', (await lireEmailMembre(adb, A, uA)) === M('a'));
  const neuf = await aauth.createUser({ email: M('neuf'), password: 'Fictif-287-mot' });
  await adb.doc(`users/${neuf.uid}`).set({ uid: neuf.uid, displayName: 'Neuf' });
  verifier('sinon Firebase Auth (compte créé par le code 287, sans e-mail public)', (await lireEmailMembre(adb, neuf.uid, { displayName: 'Neuf' })) === M('neuf'));
  verifier('ancien champ public pendant la transition', (await lireEmailMembre(adb, 'inexistant-287', { email: M('vieux') })) === M('vieux'));

  console.log('\n== H. migration inverse');
  const inv0 = lancer('scripts/restaurer-prive-276.ts', '--projet', PROJET);
  verifier('comptage seul, rien d\'écrit', /MODE COMPTAGE/.test(inv0) && /partners\/revenus: .*à recopier dans le public 1/.test(inv0) && !('email' in ((await adb.doc(`users/${A}`).get()).data() || {})), inv0.split('\n').filter((l) => l.startsWith('partners')).join(' / '));
  lancer('scripts/restaurer-prive-276.ts', '--projet', PROJET, '--ecrire');
  const uA3 = (await adb.doc(`users/${A}`).get()).data() || {};
  const pP3 = (await adb.doc(`partners/${PID}`).get()).data() || {};
  const rP3 = (await adb.doc(`partners/${PID}/prive/revenus`).get()).data() || {};
  verifier('retour : e-mail et date de naissance publics (code d\'avant 287)', uA3.email === M('a') && !!uA3.birthDate);
  verifier('retour : revenus et compte Stripe publics', pP3.totalRevenue === 6250 && pP3.payoutCount === 3 && pP3.stripeAccountId === 'acct_fictif_287', JSON.stringify(pP3));
  const fus3 = await lireRevenusPartner(adb, PID, pP3);
  verifier('pas de double comptage si le code 287 revient', fus3.totalRevenue === 6250 && !('totalRevenue' in rP3), JSON.stringify(fus3));

  await env.clearFirestore(); await env.cleanup();
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`);
  process.exit(ecarts === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
