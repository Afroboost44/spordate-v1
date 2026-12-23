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
process.env.STRIPE_SECRET_KEY = 'sk_test_fictif_287_aucun_appel';   // le webhook construit un client Stripe ; aucun appel réseau n'est fait
delete process.env.STRIPE_WEBHOOK_SECRET;

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { __setAdminAuthForTesting } from '../../src/lib/firebase/admin';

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

  console.log('\n== R1. compte Stripe : rattaché par le serveur seulement (revue 287, point 1)');
  const pageRetour = readFileSync('src/app/partner/wallet/return/page.tsx', 'utf8');
  verifier('la page de retour n\'écrit plus rien dans Firestore et ne lit plus le partnerId de l\'URL',
    !/setDoc|updateDoc/.test(pageRetour) && !/searchParams\.get\('partnerId'\)/.test(pageRetour) && /stripe-connect\/confirmer/.test(pageRetour));
  const confirmer = await import('../../src/app/api/stripe-connect/confirmer/route').catch(() => null);
  verifier('la route serveur de confirmation existe', !!confirmer);
  if (confirmer) {
    const comptes: Record<string, { id: string; metadata: Record<string, string>; charges_enabled: boolean; payouts_enabled: boolean; details_submitted: boolean }> = {
      acct_pirate287: { id: 'acct_pirate287', metadata: { partnerId: 'partner-autre-compte' }, charges_enabled: true, payouts_enabled: true, details_submitted: true },
      acct_neuf287: { id: 'acct_neuf287', metadata: { partnerId: PID }, charges_enabled: true, payouts_enabled: false, details_submitted: true },
    };
    confirmer.__setLireCompteStripePourTests(async (id) => { if (!comptes[id]) throw new Error('No such account'); return comptes[id]; });
    const appel = async (qui: string | null, accountId: string) => {
      __setVerifyAuthForTesting(async () => qui);
      const rep = await confirmer.POST(new Request('http://localhost/api/stripe-connect/confirmer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId, partnerId: PID }) }) as never);
      __setVerifyAuthForTesting(null);
      return rep.status;
    };
    const compteActuel = async () => (((await adb.doc(`partners/${PID}/prive/revenus`).get()).data() || {}).stripeAccountId);
    verifier('sans jeton : 401', (await appel(null, 'acct_neuf287')) === 401);
    verifier('un membre sans fiche ne rattache rien (404), même avec le partnerId d\'un autre dans le corps', (await appel(B, 'acct_neuf287')) === 404 && (await compteActuel()) === 'acct_fictif_287');
    verifier('le partenaire ne rattache pas un compte créé pour une autre fiche (403)', (await appel(P, 'acct_pirate287')) === 403 && (await compteActuel()) === 'acct_fictif_287');
    verifier('le partenaire rattache le compte créé pour SA fiche (200), écrit par le serveur', (await appel(P, 'acct_neuf287')) === 200 && (await compteActuel()) === 'acct_neuf287');
    confirmer.__setLireCompteStripePourTests(null);
  }
  const connect = await import('../../src/app/api/stripe-connect/route');
  const lien = async (qui: string | null, acc: string) => {
    __setVerifyAuthForTesting(async () => qui);
    const rep = await connect.GET(new Request(`http://localhost/api/stripe-connect?accountId=${acc}&action=dashboard`) as never);
    __setVerifyAuthForTesting(null); return rep.status;
  };
  verifier('lien du tableau de bord Stripe : 401 sans jeton, 401 sans fiche, 403 pour un autre compte',
    (await lien(null, 'acct_neuf287')) === 401 && (await lien(B, 'acct_neuf287')) === 401 && (await lien(P, 'acct_pirate287')) === 403);
  verifier('règles : même l\'admin ne peut pas écrire prive/revenus depuis un navigateur',
    await essai(() => assertFails(setDoc(doc(dbAdm, 'partners', PID, 'prive', 'revenus'), { stripeAccountId: 'acct_x' }, { merge: true }))));
  verifier('règles : l\'admin écrit toujours prive/coordonnees', await essai(() => assertSucceeds(setDoc(doc(dbAdm, 'partners', PID, 'prive', 'coordonnees'), { ibanHolder: 'Studio Fictif' }, { merge: true }))));

  console.log('\n== R2. webhook d\'annulation : pas d\'erreur avalée (revue 287, point 2)');
  const { handleSubCancelled } = await import('../../src/app/api/webhooks/stripe/handler');
  await handleSubCancelled({ id: 'sub_287a', metadata: { packageId: 'partner_monthly', userId: 'sans-fiche-287' } }).catch(() => null);
  const traces = await adb.collection('errorLogs').where('userId', '==', 'sans-fiche-287').get();
  verifier('fiche introuvable : une ligne errorLogs', traces.size === 1, `${traces.size} ligne(s)`);
  __setAdminAuthForTesting({ getUser: async () => { throw Object.assign(new Error('panne Auth simulée'), { code: 'auth/internal-error' }); } });
  const leve = await handleSubCancelled({ id: 'sub_287b', metadata: { packageId: 'partner_monthly', userId: 'panne-287' } }).then(() => false, () => true);
  const routeWebhook = await import('../../src/app/api/webhooks/stripe/route');
  const repWh = await routeWebhook.POST(new Request('http://localhost/api/webhooks/stripe', { method: 'POST', body: JSON.stringify({ id: 'evt_287_panne', type: 'customer.subscription.deleted', data: { object: { id: 'sub_287c', metadata: { packageId: 'partner_monthly', userId: 'panne-287' } } } }) }) as never);
  __setAdminAuthForTesting(null);
  verifier('erreur de recherche : l\'erreur remonte et le webhook répond 5xx (Stripe réessaie)', leve && repWh.status >= 500, `levée=${leve} HTTP ${repWh.status}`);
  verifier('checkout partner_monthly : le serveur pose la fiche dans les metadata', /gardeAbonnementPartenaire[\s\S]{0,300}partnerId = garde\.partnerId/.test(readFileSync('src/app/api/checkout/route.ts', 'utf8')));

  console.log('\n== R3/R4. e-mail : Firebase Auth d\'abord, rien pour un compte anonymisé (revue 287, points 3 et 4)');
  const D = (await aauth.createUser({ email: M('d-vrai'), password: 'Fictif-287-mot' })).uid;
  await adb.doc(`users/${D}`).set({ uid: D, displayName: 'D', email: M('d-faux') });
  await adb.doc(`users/${D}/prive/compte`).set({ email: M('d-prive') });
  const { lireEmailMembre: lire2 } = await import('../../src/lib/prive/serveur');
  verifier('l\'adresse de Firebase Auth passe avant Firestore (le membre ne peut pas la falsifier)', (await lire2(adb, D)) === M('d-vrai'), await lire2(adb, D));
  await adb.doc(`users/${D}`).set({ anonymizedAt: Timestamp.now() }, { merge: true });
  verifier('compte anonymisé : aucune adresse', (await lire2(adb, D)) === '');
  await adb.doc(`users/${D}`).set({ anonymizedAt: null, softDeletedAt: Timestamp.now() }, { merge: true });
  verifier('compte supprimé : aucune adresse', (await lire2(adb, D)) === '');
  const N2 = 'neuf-regles-287';
  const dbN2 = env.authenticatedContext(N2, { email: M('n2') }).firestore() as unknown as Firestore;
  const inscription = { uid: N2, displayName: 'N', photoURL: '', bio: '', gender: 'other', city: '', canton: '', sports: [], credits: 0, referralCode: 'ABC287',
    referredBy: '', isPremium: false, role: 'user', language: 'fr', onboardingComplete: false };
  verifier('règles : une inscription qui écrit son e-mail dans le document public est refusée', await essai(() => assertFails(setDoc(doc(dbN2, 'users', N2), { ...inscription, email: M('n2') }))));
  verifier('règles : l\'inscription réelle (e-mail ou Google : même createUser, sans e-mail) passe', await essai(() => assertSucceeds(setDoc(doc(dbN2, 'users', N2), inscription))));
  verifier('règles : le membre ne peut pas ajouter ni changer son e-mail public', await essai(() => assertFails(updateDoc(doc(dbN2, 'users', N2), { email: M('autre') }))));
  verifier('règles : une mise à jour ordinaire du profil passe toujours', await essai(() => assertSucceeds(updateDoc(doc(dbN2, 'users', N2), { bio: 'Salut' }))));

  console.log('\n== R5. abonnement partenaire : on ne désactive pas la fiche d\'un autre (revue 287, point HIGH)');
  {
    const garde = await import('../../src/lib/partner/abonnement').catch(() => null);
    const payer = async (qui: string | null) => {
      if (!garde) return 0;
      __setVerifyAuthForTesting(async () => qui);
      const r = await garde.gardeAbonnementPartenaire(new Request('http://localhost/api/checkout', { method: 'POST', body: JSON.stringify({ packageId: 'partner_monthly', userId: B, partnerId: PID }) }) as never);
      __setVerifyAuthForTesting(null); return r.ok ? (r.partnerId === PID ? 200 : 500) : r.status;
    };
    const c1 = await payer(null), c2 = await payer(B), c3 = await payer(P);
    verifier('checkout partner_monthly : 401 sans jeton, 404 pour un compte sans fiche (le partnerId du corps est ignoré)', c1 === 401 && c2 === 404, `${c1} / ${c2}`);
    verifier('checkout partner_monthly : le vrai partenaire passe la garde, avec SA fiche', c3 === 200, String(c3));
    const ck = readFileSync('src/app/api/checkout/route.ts', 'utf8');
    verifier('checkout : partnerId jamais lu dans le corps, garde appelée pour partner_monthly', !/body\?*\.partnerId|, partnerId \} = body/.test(ck) && /packageId === 'partner_monthly'\) \{\s*const \{ gardeAbonnementPartenaire \}/.test(ck));
    // activation par le webhook : enregistre l'abonnement sur la fiche du PAYEUR
    const mockStripe = { paymentIntents: { retrieve: async () => ({ payment_method_types: ['card'] }) } };
    await adb.doc(`partners/${PID}`).set({ subscriptionStatus: 'trial', isActive: true }, { merge: true });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await handlePaymentSuccess({ id: 'cs_pm_287', amount_total: 4900, payment_method_types: ['card'], subscription: 'sub_legitime_287', metadata: { userId: P, packageId: 'partner_monthly', creditsToGrant: '0', isPremium: 'false', partnerId: PID } }, mockStripe as any);
    const f1 = (await adb.doc(`partners/${PID}`).get()).data() || {};
    verifier('activation : fiche du payeur active, abonnement enregistré', f1.subscriptionStatus === 'active' && f1.stripeSubscriptionId === 'sub_legitime_287', JSON.stringify({ s: f1.subscriptionStatus, sub: f1.stripeSubscriptionId }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await handlePaymentSuccess({ id: 'cs_pm_287b', amount_total: 4900, payment_method_types: ['card'], subscription: 'sub_pirate_287', metadata: { userId: B, packageId: 'partner_monthly', creditsToGrant: '0', isPremium: 'false', partnerId: PID } }, mockStripe as any).catch(() => null);
    verifier('activation pirate (payeur B, partnerId de P) : la fiche de P ne change pas d\'abonnement', ((await adb.doc(`partners/${PID}`).get()).data() || {}).stripeSubscriptionId === 'sub_legitime_287');
    // l'attaque : B annule SON abonnement en ayant mis le partnerId de P
    await handleSubCancelled({ id: 'sub_pirate_287', metadata: { packageId: 'partner_monthly', userId: B, partnerId: PID } }).catch(() => null);
    await handleSubCancelled({ id: 'sub_pirate_287', metadata: { packageId: 'premium_monthly', userId: B, partnerId: PID } }).catch(() => null);
    await handleSubCancelled({ id: 'sub_autre_287', metadata: { packageId: 'partner_monthly', userId: P } }).catch(() => null);
    const f2 = (await adb.doc(`partners/${PID}`).get()).data() || {};
    verifier('annulation par un autre compte, un autre paquet ou un autre abonnement : fiche toujours active', f2.subscriptionStatus === 'active' && f2.isActive === true, JSON.stringify({ s: f2.subscriptionStatus, a: f2.isActive }));
    const refus = await adb.collection('errorLogs').get();
    verifier('chaque refus laisse une ligne errorLogs', refus.docs.filter((d) => /annulation partenaire refusée/.test(String(d.data().message)) && [B, P].includes(String(d.data().userId))).length === 3);
    await handleSubCancelled({ id: 'sub_legitime_287', metadata: { packageId: 'partner_monthly', userId: P, partnerId: PID } });
    const f3 = (await adb.doc(`partners/${PID}`).get()).data() || {};
    verifier('annulation légitime (même compte, même abonnement) : fiche désactivée', f3.subscriptionStatus === 'cancelled' && f3.isActive === false);
    await adb.doc(`partners/${PID}`).set({ subscriptionStatus: 'active', isActive: true }, { merge: true });
  }

  console.log('\n== G. e-mail pour écrire au membre');
  const { lireEmailMembre } = await import('../../src/lib/prive/serveur');
  verifier('adresse de A (Auth, identique à prive)', (await lireEmailMembre(adb, A, uA)) === M('a'));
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
  verifier('retour : revenus et compte Stripe publics', pP3.totalRevenue === 6250 && pP3.payoutCount === 3 && pP3.stripeAccountId === 'acct_neuf287', JSON.stringify(pP3));
  const fus3 = await lireRevenusPartner(adb, PID, pP3);
  verifier('pas de double comptage si le code 287 revient', fus3.totalRevenue === 6250 && !('totalRevenue' in rP3), JSON.stringify(fus3));

  await env.clearFirestore(); await env.cleanup();
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`);
  process.exit(ecarts === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
