/**
 * 276 — users.email (écrit librement par le propriétaire) ne doit JAMAIS désigner une fiche partenaire côté serveur.
 *  - discovery-opt-in : un inconnu qui recopie l'e-mail d'un partenaire dans SON users.email ne bascule pas la fiche ;
 *  - lib/partner/findPartnerDoc (webhook Stripe : revenus, solde) et connectHelpers (compte Stripe de destination) :
 *    l'uid d'un inconnu ne se résout pas vers la fiche d'un autre par l'e-mail.
 *  Contre-preuve : la fiche partner-<uid> du vrai partenaire, et une fiche ancienne retrouvée par le courriel VÉRIFIÉ
 *  du compte (Firebase Auth), marchent toujours.
 *
 * Lancer : firebase emulators:exec --project demo-spordate-276 --only auth,firestore \
 *            'npx tsx tests/rules/email-partenaire-276.test.ts'
 */
const PROJET = 'demo-spordate-276';
process.env.GCLOUD_PROJECT = PROJET;
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = PROJET;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
delete process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, updateDoc, type Firestore } from 'firebase/firestore';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

let ecarts = 0;
function verifier(nom: string, ok: boolean, detail = '') {
  if (!ok) ecarts++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCART '} ${nom}${detail ? ' — ' + detail : ''}`);
}

async function main() {
  if (!getApps().length) initializeApp({ projectId: PROJET });
  const adb = getFirestore(); const aauth = getAuth();
  const env = await initializeTestEnvironment({ projectId: PROJET, firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJET}/accounts`, { method: 'DELETE' });

  // Victime : fiche à identifiant libre (comme les fiches anciennes), compte Stripe et solde.
  const victime = await aauth.createUser({ email: 'victime@example.invalid', emailVerified: true, password: 'Fictif-276-mot' });
  await adb.doc('partners/fiche-victime-276').set({ name: 'Victime', email: 'victime@example.invalid', includeInDiscovery: false,
    stripeAccountId: 'acct_victime_fictif', isActive: true, balance: 0, totalRevenue: 0 });
  await adb.doc(`users/${victime.uid}`).set({ uid: victime.uid, email: 'victime@example.invalid', role: 'partner', onboardingComplete: true });
  // Inconnu : compte normal, profil fini.
  const inconnu = await aauth.createUser({ email: 'inconnu@example.invalid', emailVerified: false, password: 'Fictif-276-mot' });
  await adb.doc(`users/${inconnu.uid}`).set({ uid: inconnu.uid, email: 'inconnu@example.invalid', role: 'user', onboardingComplete: true });

  console.log('\n== Les règles laissent-elles le propriétaire écrire son users.email ?');
  let ecrit = true;
  try { await updateDoc(doc(env.authenticatedContext(inconnu.uid).firestore() as unknown as Firestore, 'users', inconnu.uid), { email: 'victime@example.invalid' }); }
  catch { ecrit = false; }
  console.log(`  écriture de users.email = e-mail de la victime par l'inconnu : ${ecrit ? 'AUTORISÉE' : 'refusée'}`);
  if (!ecrit) await adb.doc(`users/${inconnu.uid}`).update({ email: 'victime@example.invalid' });

  console.log('\n== discovery-opt-in');
  const { __setVerifyAuthForTesting } = await import('../../src/lib/auth/verifyAuth');
  const { POST: optIn } = await import('../../src/app/api/partner/discovery-opt-in/route');
  const appel = async (uid: string) => {
    __setVerifyAuthForTesting(async () => uid);
    const r = await optIn(new Request('http://localhost/api/partner/discovery-opt-in', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer x' }, body: JSON.stringify({ includeInDiscovery: true }) }) as never);
    return r.status;
  };
  const st = await appel(inconnu.uid);
  const apres = (await adb.doc('partners/fiche-victime-276').get()).data() || {};
  verifier('inconnu (users.email = e-mail de la victime) NE bascule PAS la fiche de la victime', apres.includeInDiscovery === false, `HTTP ${st}, includeInDiscovery=${apres.includeInDiscovery}`);
  const vrai = await aauth.createUser({ email: 'vrai@example.invalid', emailVerified: false, password: 'Fictif-276-mot' });
  await adb.doc(`users/${vrai.uid}`).set({ uid: vrai.uid, email: 'vrai@example.invalid', role: 'partner', onboardingComplete: true });
  await adb.doc(`partners/partner-${vrai.uid}`).set({ name: 'Vrai', email: 'vrai@example.invalid', includeInDiscovery: false, isActive: true });
  const st2 = await appel(vrai.uid);
  verifier('le vrai partenaire (fiche partner-<uid>) bascule SA fiche', st2 === 200 && (await adb.doc(`partners/partner-${vrai.uid}`).get()).data()?.includeInDiscovery === true, `HTTP ${st2}`);
  const st3 = await appel(victime.uid);
  verifier('la victime (fiche ancienne, courriel VÉRIFIÉ du compte) bascule sa fiche', st3 === 200 && (await adb.doc('partners/fiche-victime-276').get()).data()?.includeInDiscovery === true, `HTTP ${st3}`);
  await adb.doc('partners/fiche-victime-276').update({ includeInDiscovery: false });
  __setVerifyAuthForTesting(null);

  console.log('\n== webhook Stripe (lib/partner/findPartnerDoc) et compte de destination (connectHelpers)');
  const { findPartnerDoc } = await import('../../src/lib/partner/findPartnerDoc');
  const id = await findPartnerDoc(adb, inconnu.uid);
  verifier('findPartnerDoc(uid de l\'inconnu) ne donne PAS la fiche de la victime (revenus/solde)', id !== 'fiche-victime-276', `résolu : ${id}`);
  verifier('findPartnerDoc(uid de la victime) donne sa fiche ancienne (courriel vérifié)', (await findPartnerDoc(adb, victime.uid)) === 'fiche-victime-276');
  const { getPartnerStripeAccount } = await import('../../src/lib/stripe/connectHelpers');
  let compte: string; try { compte = await getPartnerStripeAccount(inconnu.uid); } catch (e) { compte = 'refus: ' + (e as Error).message; }
  verifier('getPartnerStripeAccount(uid de l\'inconnu) ne donne PAS le compte Stripe de la victime', compte !== 'acct_victime_fictif', compte);
  let compteV: string; try { compteV = await getPartnerStripeAccount(victime.uid); } catch (e) { compteV = 'refus: ' + (e as Error).message; }
  verifier('getPartnerStripeAccount(uid de la victime) donne son compte', compteV === 'acct_victime_fictif', compteV);

  // Courriel NON vérifié : jamais de liaison par l'adresse, même identique.
  const nv = await aauth.createUser({ email: 'nonverifie@example.invalid', emailVerified: false, password: 'Fictif-276-mot' });
  await adb.doc('partners/fiche-nonverifiee-276').set({ name: 'NV', email: 'nonverifie@example.invalid', isActive: true, stripeAccountId: 'acct_nv' });
  verifier('compte au courriel NON vérifié : pas de liaison par l\'adresse', (await findPartnerDoc(adb, nv.uid)) === null);

  await env.clearFirestore(); await env.cleanup();
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`);
  process.exit(ecarts === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
