/**
 * 276 — Revue automatique : 4 points (rouge avant correctif, vert après).
 *  R1 coordonnées privées d'un partenaire : jamais par l'e-mail (non vérifié) ; comptage et rattachement sûr.
 *  R2 leakFlagged : une fois vrai, le propriétaire ne peut ni le retirer ni l'effacer.
 *  R3 suppression / anonymisation d'un membre : prive/compte et selfies/{uid}/ effacés.
 *  R4 suppression d'une fiche partenaire : prive/coordonnees effacé avec elle.
 *
 * Lancer : firebase emulators:exec --project demo-spordate-276 --only auth,firestore,storage \
 *            'npx tsx tests/rules/revue-276.test.ts'
 */
const PROJET = 'demo-spordate-276';
const BUCKET = `${PROJET}.appspot.com`;
process.env.GCLOUD_PROJECT = PROJET;
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = PROJET;
process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET = BUCKET;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
process.env.CRON_SECRET = 'secret-test-276';
delete process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteField, doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const fs = (x: unknown) => x as Firestore;
let ecarts = 0;
function verifier(nom: string, ok: boolean, detail = '') {
  if (!ok) ecarts++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCART '} ${nom}${detail ? ' — ' + detail : ''}`);
}
async function cas(nom: string, attendu: 'autorisé' | 'refusé', f: () => Promise<unknown>) {
  let reel: 'autorisé' | 'refusé';
  try { await f(); reel = 'autorisé'; } catch (e) {
    if (!/permission/i.test(String((e as { code?: string }).code) + String(e))) { verifier(nom, false, 'ERREUR ' + String(e).slice(0, 140)); return; }
    reel = 'refusé';
  }
  verifier(nom, reel === attendu, `réel=${reel} attendu=${attendu}`);
}

async function main() {
  if (!getApps().length) initializeApp({ projectId: PROJET, storageBucket: BUCKET });
  const adb = getFirestore(); const aauth = getAuth(); const bucket = getStorage().bucket(BUCKET);
  const env = await initializeTestEnvironment({
    projectId: PROJET,
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  await env.clearFirestore();
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJET}/accounts`, { method: 'DELETE' });
  const [anciens] = await bucket.getFiles({ prefix: 'selfies/' }); await Promise.all(anciens.map((f) => f.delete()));

  // ---------- R1 ----------
  console.log('\n== R1 — coordonnées privées : l\'e-mail ne prouve rien');
  await adb.doc('partners/fiche-ancienne-276').set({ name: 'Ancienne', email: 'ancienne@example.invalid', isActive: true });
  await adb.doc('partners/fiche-ancienne-276/prive/coordonnees').set({ iban: 'CH9300762011623852957' });
  await adb.doc('partners/fiche-liee-276').set({ name: 'Liée', email: 'liee@example.invalid', userId: 'uid-lie-276', isActive: true });
  await adb.doc('partners/fiche-liee-276/prive/coordonnees').set({ iban: 'CH5604835012345678009' });
  const usurpateur = env.authenticatedContext('uid-usurpateur-276', { email: 'ancienne@example.invalid', email_verified: false });
  await cas('compte créé avec l\'e-mail d\'un partenaire (non vérifié) lit son IBAN', 'refusé',
    () => getDoc(doc(fs(usurpateur.firestore()), 'partners', 'fiche-ancienne-276', 'prive', 'coordonnees')));
  const usurpateurVerifie = env.authenticatedContext('uid-usurpateur2-276', { email: 'ancienne@example.invalid', email_verified: true });
  await cas('même avec email_verified : l\'e-mail seul ne rattache pas', 'refusé',
    () => getDoc(doc(fs(usurpateurVerifie.firestore()), 'partners', 'fiche-ancienne-276', 'prive', 'coordonnees')));
  await cas('partenaire rattaché par userId lit son IBAN', 'autorisé',
    () => getDoc(doc(fs(env.authenticatedContext('uid-lie-276').firestore()), 'partners', 'fiche-liee-276', 'prive', 'coordonnees')));

  // comptage + rattachement sûr par le script
  const verifie = await aauth.createUser({ email: 'verifie@example.invalid', emailVerified: true, password: 'Fictif-276-mot' });
  await aauth.createUser({ email: 'nonverifie@example.invalid', emailVerified: false, password: 'Fictif-276-mot' });
  await adb.doc('partners/fiche-verifiee-276').set({ name: 'V', email: 'verifie@example.invalid', isActive: true });
  await adb.doc('partners/fiche-nonverifiee-276').set({ name: 'NV', email: 'nonverifie@example.invalid', isActive: true });
  const lancer = (...a: string[]) => {
    try { return execFileSync('npx', ['tsx', 'scripts/migrer-prive-276.ts', '--projet', PROJET, ...a], { encoding: 'utf8', env: { ...process.env } }); }
    catch (e) { return String((e as { stdout?: string }).stdout || e); }
  };
  const compte = lancer();
  const m = compte.match(/sans rattachement (\d+)/);
  verifier('le comptage (lecture seule) donne les fiches sans userId/uid', !!m && m[1] === '3', m ? `sans rattachement ${m[1]}` : 'ligne absente');
  verifier('le comptage n\'a rien écrit', !(await adb.doc('partners/fiche-verifiee-276').get()).data()?.userId);
  lancer('--ecrire', '--rattacher-verifies');
  const fv = (await adb.doc('partners/fiche-verifiee-276').get()).data() || {};
  const fnv = (await adb.doc('partners/fiche-nonverifiee-276').get()).data() || {};
  const fa = (await adb.doc('partners/fiche-ancienne-276').get()).data() || {};
  verifier('--rattacher-verifies : compte au courriel VÉRIFIÉ rattaché (userId)', fv.userId === verifie.uid);
  verifier('--rattacher-verifies : compte NON vérifié jamais rattaché', !fnv.userId);
  verifier('--rattacher-verifies : fiche sans compte laissée à l\'admin', !fa.userId);

  // ---------- R2 ----------
  console.log('\n== R2 — leakFlagged reste vrai');
  const M = 'uid-membre-276';
  await adb.doc(`users/${M}`).set({ uid: M, onboardingComplete: true, role: 'user' });
  await adb.doc(`users/${M}/prive/compte`).set({ leakFlagged: true, fcmToken: 't' });
  const membre = fs(env.authenticatedContext(M).firestore());
  await cas('propriétaire efface leakFlagged (updateDoc deleteField)', 'refusé',
    () => updateDoc(doc(membre, 'users', M, 'prive', 'compte'), { leakFlagged: deleteField() }));
  await cas('propriétaire efface leakFlagged (setDoc merge deleteField)', 'refusé',
    () => setDoc(doc(membre, 'users', M, 'prive', 'compte'), { leakFlagged: deleteField() }, { merge: true }));
  await cas('propriétaire réécrit le document sans leakFlagged', 'refusé',
    () => setDoc(doc(membre, 'users', M, 'prive', 'compte'), { fcmToken: 'x' }));
  await cas('propriétaire met leakFlagged à false', 'refusé',
    () => updateDoc(doc(membre, 'users', M, 'prive', 'compte'), { leakFlagged: false }));
  await cas('propriétaire change son fcmToken (leakFlagged intact)', 'autorisé',
    () => updateDoc(doc(membre, 'users', M, 'prive', 'compte'), { fcmToken: 'y' }));

  // ---------- R3 ----------
  console.log('\n== R3 — suppression / anonymisation d\'un membre');
  const admin = await aauth.createUser({ email: 'contact.artboost@gmail.com', emailVerified: true, password: 'Fictif-276-mot' });
  await adb.doc(`users/${admin.uid}`).set({ uid: admin.uid, role: 'admin', onboardingComplete: true });
  const semerMembre = async (uid: string, extra: Record<string, unknown> = {}) => {
    await adb.doc(`users/${uid}`).set({ uid, displayName: 'X', onboardingComplete: true, fcmToken: 'ancien', selfieVerificationUrl: 'https://x', ...extra });
    await adb.doc(`users/${uid}/prive/compte`).set({ fcmToken: 'jeton', selfieVerificationUrl: 'https://y' });
    for (const n of ['1.jpg', '2.jpg']) await bucket.file(`selfies/${uid}/${n}`).save(Buffer.from([1, 2, 3]), { contentType: 'image/jpeg' });
  };
  const etat = async (uid: string) => ({
    prive: (await adb.doc(`users/${uid}/prive/compte`).get()).exists,
    selfies: (await bucket.getFiles({ prefix: `selfies/${uid}/` }))[0].length,
    pub: (await adb.doc(`users/${uid}`).get()).data() || null,
  });
  // Panne simulée de l'effacement : rien ne doit être supprimé ni marqué.
  const eff = await import('../../src/lib/prive/effacer') as Record<string, unknown>;
  const simuler = (m: string | null) => { if (typeof eff.__simulerEchecEffacementPourTests === 'function') (eff.__simulerEchecEffacementPourTests as (x: string | null) => void)(m); };
  const peutSimuler = typeof eff.__simulerEchecEffacementPourTests === 'function';
  verifier('panne d\'effacement simulable (crochet de test)', peutSimuler);
  const F = 'uid-panne-suppr-276';
  await aauth.createUser({ uid: F, email: 'panne@example.invalid', password: 'Fictif-276-mot' });
  await semerMembre(F);
  const { __setVerifyAuthForTesting: forcer } = await import('../../src/lib/auth/verifyAuth');
  forcer(async () => admin.uid);
  const { POST: supprimerP } = await import('../../src/app/api/admin/delete-user/route');
  simuler('panne simulée');
  const rf = await supprimerP(new Request('http://localhost/api/admin/delete-user', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer x' }, body: JSON.stringify({ uid: F }) }) as never);
  simuler(null);
  const eF = await etat(F);
  let authF = true; try { await aauth.getUser(F); } catch { authF = false; }
  verifier('delete-user en panne : réponse NON 2xx', peutSimuler && (rf.status < 200 || rf.status >= 300), `HTTP ${rf.status}`);
  verifier('delete-user en panne : users/{uid} conservé', !!eF.pub);
  verifier('delete-user en panne : compte Auth conservé', authF);
  verifier('delete-user en panne : prive/compte conservé (rien d\'à moitié)', eF.prive);

  const G = 'uid-panne-purge-276';
  await semerMembre(G, { softDeletedAt: Timestamp.fromMillis(Date.now() - 40 * 86400000), softDeleteScheduledPurgeAt: Timestamp.fromMillis(Date.now() - 86400000) });
  const { POST: purgerP } = await import('../../src/app/api/cron/purge-old-data/route');
  simuler('panne simulée');
  const rg = await purgerP(new Request('http://localhost/api/cron/purge-old-data', { method: 'POST', headers: { authorization: 'Bearer secret-test-276' } }) as never);
  simuler(null);
  const corpsG = await rg.json().catch(() => ({})) as Record<string, unknown>;
  const eG = await etat(G);
  verifier('purge en panne : membre NON marqué anonymizedAt (reste éligible)', peutSimuler && !!eG.pub && !eG.pub.anonymizedAt);
  verifier('purge en panne : nom non effacé', eG.pub?.displayName === 'X');
  verifier('purge en panne : échecs comptés dans la réponse', Number(corpsG.effacementsEchoues ?? JSON.stringify(corpsG).match(/"effacementsEchoues":(\d+)/)?.[1] ?? 0) >= 1, JSON.stringify(corpsG).slice(0, 160));
  await adb.doc(`users/${G}`).delete(); await adb.doc(`users/${G}/prive/compte`).delete();
  for (const f of (await bucket.getFiles({ prefix: `selfies/${G}/` }))[0]) await f.delete();

  const S = 'uid-supprime-276';
  await semerMembre(S);
  const { __setVerifyAuthForTesting } = await import('../../src/lib/auth/verifyAuth');
  __setVerifyAuthForTesting(async () => admin.uid);
  const { POST: supprimer } = await import('../../src/app/api/admin/delete-user/route');
  const r = await supprimer(new Request('http://localhost/api/admin/delete-user', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer x' }, body: JSON.stringify({ uid: S }) }) as never);
  const eS = await etat(S);
  verifier('delete-user répond 200', r.status === 200, `HTTP ${r.status}`);
  verifier('delete-user efface users/{uid}/prive/compte', !eS.prive);
  verifier('delete-user efface selfies/{uid}/ du Storage', eS.selfies === 0, `${eS.selfies} fichier(s) restant(s)`);

  const A = 'uid-anonymise-276';
  await semerMembre(A, { softDeletedAt: Timestamp.fromMillis(Date.now() - 40 * 86400000), softDeleteScheduledPurgeAt: Timestamp.fromMillis(Date.now() - 86400000) });
  const { POST: purger } = await import('../../src/app/api/cron/purge-old-data/route');
  const rp = await purger(new Request('http://localhost/api/cron/purge-old-data', { method: 'POST', headers: { authorization: 'Bearer secret-test-276' } }) as never);
  const eA = await etat(A);
  verifier('purge : membre anonymisé', rp.status === 200 && !!eA.pub?.anonymizedAt, `HTTP ${rp.status}`);
  verifier('purge : prive/compte effacé', !eA.prive);
  verifier('purge : selfies/{uid}/ effacés', eA.selfies === 0, `${eA.selfies} fichier(s) restant(s)`);
  verifier('purge : anciens champs publics (fcmToken, URL selfie) effacés', !!eA.pub && !('fcmToken' in eA.pub) && !('selfieVerificationUrl' in eA.pub));

  // ---------- R4 ----------
  console.log('\n== R4 — suppression d\'une fiche partenaire');
  await adb.doc('partners/fiche-a-supprimer-276').set({ name: 'S', email: 's@example.invalid', isActive: true });
  await adb.doc('partners/fiche-a-supprimer-276/prive/coordonnees').set({ iban: 'CH00', phone: '+41' });
  let fonction: ((db: Firestore, pid: string) => Promise<void>) | null = null;
  try { fonction = (await import('../../src/lib/prive/client')).supprimerFichePartenaire; } catch { fonction = null; }
  if (!fonction) verifier('supprimerFichePartenaire existe (utilisée par admin/manage et lib/db.ts)', false, 'absente');
  else {
    await fonction(fs(env.authenticatedContext(admin.uid, { email: 'contact.artboost@gmail.com' }).firestore()), 'fiche-a-supprimer-276');
    verifier('fiche partners/{pid} effacée', !(await adb.doc('partners/fiche-a-supprimer-276').get()).exists);
    verifier('partners/{pid}/prive/coordonnees effacé avec elle', !(await adb.doc('partners/fiche-a-supprimer-276/prive/coordonnees').get()).exists);
  }
  const sources = ['src/app/admin/manage/page.tsx', 'src/lib/db.ts'].map((p) => readFileSync(p, 'utf8'));
  verifier('admin/manage et lib/db.ts passent par supprimerFichePartenaire', sources.every((s) => s.includes('supprimerFichePartenaire(')));

  __setVerifyAuthForTesting(null);
  await env.clearFirestore(); await env.cleanup();
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`);
  process.exit(ecarts === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
