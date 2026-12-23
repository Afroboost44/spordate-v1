/**
 * 276 — Retour arrière après une migration --ecrire : la migration inverse remet les champs là où le code d'avant
 * 276 les lit. Comptage par défaut, --projet obligatoire.
 * Lancer : firebase emulators:exec --project demo-spordate-276 --only firestore 'npx tsx tests/rules/retour-276.test.ts'
 */
const PROJET = 'demo-spordate-276';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
import { execFileSync } from 'node:child_process';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

let ecarts = 0;
const verifier = (n: string, ok: boolean, d = '') => { if (!ok) ecarts++; console.log(`  ${ok ? 'OK    ' : 'ÉCART '} ${n}${d ? ' — ' + d : ''}`); };
const lancer = (script: string, ...a: string[]) => {
  try { return execFileSync('npx', ['tsx', script, ...a], { encoding: 'utf8', env: { ...process.env } }); }
  catch (e) { return 'CODE≠0 ' + String((e as { stdout?: string }).stdout || '') + String((e as { stderr?: string }).stderr || ''); }
};
(async () => {
  initializeApp({ projectId: PROJET }); const db = getFirestore();
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJET}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('users/u1').set({ uid: 'u1', displayName: 'U', onboardingComplete: true, fcmToken: 'jeton-u1', hiddenFromUids: ['x'], selfieVerificationUrl: 'https://exemple.invalid/s?token=a', selfieVerificationStatus: 'pending' });
  await db.doc('partners/partner-p1').set({ name: 'P', email: 'p@example.invalid', phone: '+41 00', iban: 'CH9300762011623852957', ibanHolder: 'P' });
  lancer('scripts/migrer-prive-276.ts', '--projet', PROJET, '--ecrire');
  const mig = (await db.doc('users/u1').get()).data() || {};
  verifier('après migration : plus de fcmToken public (le code d\'avant 276 serait sans jeton)', !('fcmToken' in mig));
  verifier('sans --projet : refus', lancer('scripts/restaurer-prive-276.ts').startsWith('CODE≠0'));
  const comptage = lancer('scripts/restaurer-prive-276.ts', '--projet', PROJET);
  verifier('comptage : annonce 1 compte et 1 fiche à recopier', /users: .*à recopier dans le public 1/.test(comptage) && /partners: .*à recopier dans le public 1/.test(comptage));
  verifier('comptage : n\'écrit rien', !('fcmToken' in ((await db.doc('users/u1').get()).data() || {})));
  lancer('scripts/restaurer-prive-276.ts', '--projet', PROJET, '--ecrire');
  const u = (await db.doc('users/u1').get()).data() || {}; const p = (await db.doc('partners/partner-p1').get()).data() || {};
  verifier('après inverse : users.fcmToken / hiddenFromUids / URL selfie de retour', u.fcmToken === 'jeton-u1' && Array.isArray(u.hiddenFromUids) && !!u.selfieVerificationUrl);
  verifier('après inverse : partners.iban / ibanHolder / phone de retour', p.iban === 'CH9300762011623852957' && p.ibanHolder === 'P' && p.phone === '+41 00');
  verifier('les documents privés sont conservés', (await db.doc('users/u1/prive/compte').get()).exists && (await db.doc('partners/partner-p1/prive/coordonnees').get()).exists);
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`); process.exit(ecarts ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
