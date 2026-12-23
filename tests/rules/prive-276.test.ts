/**
 * 276 — Étape 2 : sous-collections privées + script de migration (émulateurs).
 *
 * Lancer : firebase emulators:exec --project demo-spordate-276 --only firestore,storage \
 *            'npx tsx tests/rules/prive-276.test.ts'
 */
import { execFileSync } from 'node:child_process';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, where, type Firestore,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes, type FirebaseStorage } from 'firebase/storage';
import { readFileSync } from 'node:fs';

const PROJET = 'demo-spordate-276';
const fs = (x: unknown) => x as Firestore;
const st = (x: unknown) => x as FirebaseStorage;

const FINI = 'uid-fini-276';
const ADMIN = 'uid-admin-276';
const INCONNU = 'uid-inconnu-276';
const P_UID = 'uid-partenaire-276';
const Q_UID = 'uid-autre-partenaire-276';
const E_UID = 'uid-partenaire-email-276';   // partenaire rattaché par e-mail (fiche créée par l'admin)
const P = 'partner-' + P_UID;
const Q = 'partner-' + Q_UID;
const E = 'fiche-admin-276';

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
async function statutHttp(url: string) { try { return (await fetch(url)).status; } catch { return -1; } }
function migrer(...extra: string[]) {
  return execFileSync('npx', ['tsx', 'scripts/migrer-prive-276.ts', '--projet', PROJET, ...extra], {
    env: { ...process.env }, encoding: 'utf8',
  });
}

async function main() {
  const env: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: PROJET,
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
    storage: { rules: readFileSync('storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
  });
  await env.clearFirestore(); await env.clearStorage();

  // ---- Données AVANT migration (forme de la production d'aujourd'hui) ----
  let urlSelfie = '';
  await env.withSecurityRulesDisabled(async (ctx) => {
    const sref = ref(st(ctx.storage()), `selfies/${FINI}/1.jpg`);
    await uploadBytes(sref, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' });
    urlSelfie = await getDownloadURL(sref);
    const db = fs(ctx.firestore());
    await setDoc(doc(db, 'users', FINI), {
      uid: FINI, displayName: 'Fini', onboardingComplete: true, role: 'user', city: 'Neuchâtel', sports: [],
      birthDate: Timestamp.fromDate(new Date('1997-03-02')), photoURL: '', bio: 'fictif',
      selfieVerificationStatus: 'pending', selfieVerificationUrl: urlSelfie, selfieVerificationSubmittedAt: Timestamp.now(),
      fcmToken: 'jeton-appareil-fictif', hiddenFromUids: ['x1', 'x2'], leakFlagged: true,
      bioModeration: { toxicity: 0.1, recommendation: 'approve' },
    });
    await setDoc(doc(db, 'users', ADMIN), { uid: ADMIN, onboardingComplete: true, role: 'admin' });
    await setDoc(doc(db, 'partners', P), { partnerId: P, name: 'Studio P', email: 'p276@example.invalid', address: 'Rue 1', city: 'Genève', phone: '+41 00 000 00 01', iban: 'CH9300762011623852957', ibanHolder: 'P Fictif', isActive: true });
    await setDoc(doc(db, 'partners', Q), { partnerId: Q, name: 'Studio Q', email: 'q276@example.invalid', address: 'Rue 2', city: 'Genève', phone: '', isActive: true });
    await setDoc(doc(db, 'partners', E), { partnerId: E, name: 'Studio E', email: 'e276@example.invalid', address: 'Rue 3', city: 'Lausanne', iban: 'CH5604835012345678009', ibanHolder: 'E Fictif', isActive: true });
  });

  const inconnu = env.authenticatedContext(INCONNU);
  const membre = env.authenticatedContext(FINI);
  const admin = env.authenticatedContext(ADMIN);
  const partP = env.authenticatedContext(P_UID, { email: 'p276@example.invalid' });
  const partQ = env.authenticatedContext(Q_UID, { email: 'q276@example.invalid' });
  const partE = env.authenticatedContext(E_UID, { email: 'e276@example.invalid' });
  const anonyme = env.unauthenticatedContext();

  console.log('\n== AVANT MIGRATION : la fuite telle qu\'en production');
  const avant = (await getDoc(doc(fs(inconnu.firestore()), 'users', FINI))).data() || {};
  console.log(`  inconnu lit users/{fini} : selfieVerificationUrl ${avant.selfieVerificationUrl ? 'PRÉSENTE' : 'absente'}, fcmToken ${avant.fcmToken ? 'PRÉSENT' : 'absent'}`);
  console.log(`  téléchargement du selfie par l'URL du profil : HTTP ${await statutHttp(String(avant.selfieVerificationUrl))}`);
  const pAvant = (await getDoc(doc(fs(anonyme.firestore()), 'partners', P))).data() || {};
  console.log(`  anonyme lit partners/{P} : iban ${pAvant.iban ? 'PRÉSENT' : 'absent'}, téléphone ${pAvant.phone ? 'PRÉSENT' : 'absent'}`);

  console.log('\n== SCRIPT : comptage (lecture seule)');
  const sortieComptage = migrer();
  console.log(sortieComptage.trim().split('\n').map((l) => '  | ' + l).join('\n'));
  const encore = (await getDoc(doc(fs(inconnu.firestore()), 'users', FINI))).data() || {};
  verifier('le comptage n\'a rien écrit', !!encore.fcmToken && !!encore.selfieVerificationUrl);
  let refusSansProjet = false;
  try { execFileSync('npx', ['tsx', 'scripts/migrer-prive-276.ts'], { encoding: 'utf8', stdio: 'pipe' }); } catch { refusSansProjet = true; }
  verifier('sans --projet : le script refuse de tourner', refusSansProjet);

  console.log('\n== SCRIPT : écriture + révocation des jetons de selfie');
  console.log(migrer('--ecrire', '--revoquer-selfies').trim().split('\n').map((l) => '  | ' + l).join('\n'));
  const relance = migrer();
  verifier('idempotent : la relance ne trouve plus rien à migrer', /users: lus \d+ \| à migrer 0/.test(relance) && /partners: lus \d+ \| à migrer 0/.test(relance), relance.split('\n').filter((l) => /à migrer/.test(l)).join(' / '));

  console.log('\n== APRÈS : un inconnu ne lit plus rien de privé');
  const apres = (await getDoc(doc(fs(inconnu.firestore()), 'users', FINI))).data() || {};
  for (const c of ['selfieVerificationUrl', 'selfieVerificationSubmittedAt', 'fcmToken', 'hiddenFromUids', 'bioModeration', 'leakFlagged']) {
    verifier(`users/{fini} public sans ${c}`, !(c in apres));
  }
  verifier('profil public intact (nom, ville, statut du selfie)', apres.displayName === 'Fini' && apres.city === 'Neuchâtel' && apres.selfieVerificationStatus === 'pending');
  await cas('inconnu lit users/{fini}/prive/compte', 'refusé', () => getDoc(doc(fs(inconnu.firestore()), 'users', FINI, 'prive', 'compte')));
  const bidon = new URL(urlSelfie); bidon.searchParams.set('token', '00000000-0000-0000-0000-000000000000');
  const stBidon = await statutHttp(bidon.toString());
  console.log(`  témoin : URL avec un jeton inventé -> HTTP ${stBidon} (${stBidon === 200 ? 'l\'émulateur NE contrôle PAS les jetons : révocation non démontrable ici' : 'l\'émulateur contrôle les jetons'})`);
  const ancien = await statutHttp(urlSelfie);
  verifier('ancienne URL du selfie (jeton révoqué) ne télécharge plus', ancien !== 200, `HTTP ${ancien}`);
  const pApres = (await getDoc(doc(fs(anonyme.firestore()), 'partners', P))).data() || {};
  verifier('anonyme lit partners/{P} : plus d\'IBAN, de titulaire ni de téléphone', !('iban' in pApres) && !('ibanHolder' in pApres) && !('phone' in pApres));
  verifier('partners/{P} public intact (nom, adresse, e-mail clé)', pApres.name === 'Studio P' && pApres.address === 'Rue 1' && pApres.email === 'p276@example.invalid');
  await cas('anonyme lit partners/{P}/prive/coordonnees', 'refusé', () => getDoc(doc(fs(anonyme.firestore()), 'partners', P, 'prive', 'coordonnees')));
  await cas('inconnu connecté lit partners/{P}/prive/coordonnees', 'refusé', () => getDoc(doc(fs(inconnu.firestore()), 'partners', P, 'prive', 'coordonnees')));
  await cas('un AUTRE partenaire lit partners/{P}/prive/coordonnees', 'refusé', () => getDoc(doc(fs(partQ.firestore()), 'partners', P, 'prive', 'coordonnees')));

  console.log('\n== CONTRE-PREUVE : propriétaire, admin, partenaire, Découverte, pages publiques');
  const privePropre = (await getDoc(doc(fs(membre.firestore()), 'users', FINI, 'prive', 'compte'))).data() || {};
  verifier('propriétaire lit son prive/compte (fcmToken, selfie, cachés)', privePropre.fcmToken === 'jeton-appareil-fictif' && Array.isArray(privePropre.hiddenFromUids) && !!privePropre.selfieVerificationUrl);
  const nouvelleUrl = String(privePropre.selfieVerificationUrl || '');
  verifier('nouvelle URL du selfie différente de l\'ancienne', !!nouvelleUrl && nouvelleUrl !== urlSelfie);
  const st200 = await statutHttp(nouvelleUrl);
  verifier('la nouvelle URL (privée) télécharge le selfie', st200 === 200, `HTTP ${st200}`);
  const priveAdmin = (await getDoc(doc(fs(admin.firestore()), 'users', FINI, 'prive', 'compte'))).data() || {};
  verifier('admin lit prive/compte (écran de vérification des selfies)', priveAdmin.selfieVerificationUrl === nouvelleUrl && !!priveAdmin.bioModeration);
  await cas('propriétaire écrit son fcmToken (registerPush)', 'autorisé', () => setDoc(doc(fs(membre.firestore()), 'users', FINI, 'prive', 'compte'), { fcmToken: 'nouveau' }, { merge: true }));
  await cas('propriétaire écrit son selfie (verify-selfie)', 'autorisé', () => setDoc(doc(fs(membre.firestore()), 'users', FINI, 'prive', 'compte'), { selfieVerificationUrl: 'https://example.invalid/x', selfieVerificationSubmittedAt: Timestamp.now() }, { merge: true }));
  await cas('propriétaire NE PEUT PAS écrire bioModeration', 'refusé', () => setDoc(doc(fs(membre.firestore()), 'users', FINI, 'prive', 'compte'), { bioModeration: { recommendation: 'approve', toxicity: 0 } }, { merge: true }));
  await cas('propriétaire NE PEUT PAS retirer leakFlagged', 'refusé', () => setDoc(doc(fs(membre.firestore()), 'users', FINI, 'prive', 'compte'), { leakFlagged: false }, { merge: true }));
  await cas('inconnu NE PEUT PAS écrire le prive d\'un autre', 'refusé', () => setDoc(doc(fs(inconnu.firestore()), 'users', FINI, 'prive', 'compte'), { fcmToken: 'pirate' }, { merge: true }));
  await cas('compte neuf crée son prive/compte (premier fcmToken)', 'autorisé', () => setDoc(doc(fs(inconnu.firestore()), 'users', INCONNU, 'prive', 'compte'), { fcmToken: 't' }, { merge: true }));
  const pP = (await getDoc(doc(fs(partP.firestore()), 'partners', P, 'prive', 'coordonnees'))).data() || {};
  verifier('partenaire P (partner-<uid>) lit son IBAN au nouvel endroit', pP.iban === 'CH9300762011623852957' && pP.phone === '+41 00 000 00 01');
  // Revue 276 : l'e-mail (non vérifié) ne prouve rien — une fiche ancienne sans userId/uid n'est lisible
  // qu'après rattachement (admin, ou script --rattacher-verifies) ; l'écran dit « contacte l'administrateur ».
  await cas('fiche rattachée par le seul e-mail : IBAN refusé', 'refusé', () => getDoc(doc(fs(partE.firestore()), 'partners', E, 'prive', 'coordonnees')));
  await cas('admin lit les coordonnées privées (admin/manage)', 'autorisé', () => getDoc(doc(fs(admin.firestore()), 'partners', P, 'prive', 'coordonnees')));
  await cas('inscription partenaire : crée son prive avec le téléphone', 'autorisé', () => setDoc(doc(fs(partQ.firestore()), 'partners', Q, 'prive', 'coordonnees'), { phone: '+41 00 000 00 02' }));
  await cas('partenaire NE PEUT PAS écrire son IBAN directement (route serveur)', 'refusé', () => setDoc(doc(fs(partQ.firestore()), 'partners', Q, 'prive', 'coordonnees'), { iban: 'CH00' }, { merge: true }));
  await cas('pages publiques / lieux : anonyme liste partners', 'autorisé', () => getDocs(collection(fs(anonyme.firestore()), 'partners')));
  await cas('Découverte : liste users onboardingComplete==true', 'autorisé', () => getDocs(query(collection(fs(membre.firestore()), 'users'), where('onboardingComplete', '==', true), limit(50))));
  await cas('chat / profil public : get users/{fini}', 'autorisé', () => getDoc(doc(fs(inconnu.firestore()), 'users', FINI)));

  console.log('\n== SUPPRESSION D\'UN PROFIL (onboardingComplete=false) puis annulation');
  await updateDoc(doc(fs(membre.firestore()), 'users', FINI), { softDeletedAt: Timestamp.now(), onboardingComplete: false, onboardingAvantSuppression: true });
  const liste = await getDocs(query(collection(fs(inconnu.firestore()), 'users'), where('onboardingComplete', '==', true), limit(50)));
  verifier('profil supprimé absent de la Découverte', !liste.docs.some((d) => d.id === FINI));
  await cas('profil supprimé : get refusé à un inconnu', 'refusé', () => getDoc(doc(fs(inconnu.firestore()), 'users', FINI)));
  await updateDoc(doc(fs(membre.firestore()), 'users', FINI), { softDeletedAt: null, onboardingComplete: true, onboardingAvantSuppression: null });
  await cas('profil restauré (softDeletedAt=null) : de nouveau visible', 'autorisé', () => getDoc(doc(fs(inconnu.firestore()), 'users', FINI)));

  await env.clearFirestore(); await env.clearStorage(); await env.cleanup();
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`);
  process.exit(ecarts === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
