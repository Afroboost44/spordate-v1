/**
 * 276 — Lecture de `users` et des selfies de vérification (étape 1 du correctif 273 §12).
 *
 * Lancer : firebase emulators:exec --project demo-spordate-276 --only firestore,storage \
 *            'npx tsx tests/rules/users-lecture-276.test.ts'
 *
 * Chaque cas affiche le résultat RÉEL (autorisé / refusé) et l'attendu APRÈS le correctif.
 * Sur les anciennes règles, les cas « inconnu » sortent en ÉCART : c'est la preuve de la fuite.
 * Code de sortie 1 s'il reste au moins un écart.
 */
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, collection, doc, getDoc, getDocs, limit, query, setDoc, where, type Firestore } from 'firebase/firestore';
import { getBytes, ref, uploadBytes, type FirebaseStorage } from 'firebase/storage';
import { readFileSync } from 'node:fs';

const fs = (x: unknown) => x as Firestore;
const st = (x: unknown) => x as FirebaseStorage;

const FINI = 'uid-fini-276';          // profil fini (visible en Découverte)
const NONFINI = 'uid-nonfini-276';    // profil non fini (onboarding pas terminé)
const SUPPRIME = 'uid-supprime-276';  // profil fini mais supprimé (soft delete)
const ADMIN = 'uid-admin-276';
const INCONNU = 'uid-inconnu-276';    // compte fraîchement créé, sans profil

function profil(uid: string, extra: Record<string, unknown> = {}) {
  return {
    uid, email: `${uid}@example.invalid`, displayName: uid, photoURL: '', bio: 'fictif', gender: 'female',
    birthDate: Timestamp.fromDate(new Date('1997-03-02')), city: 'Neuchâtel', canton: 'NE', sports: [],
    credits: 0, referralCode: 'R' + uid.slice(4, 10).toUpperCase(), referredBy: '', isCreator: false, role: 'user',
    isPremium: false, fcmToken: 'jeton-fictif', language: 'fr', onboardingComplete: true,
    selfieVerificationStatus: 'pending', selfieVerificationUrl: 'https://example.invalid/selfie.jpg',
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(), lastActive: Timestamp.now(), ...extra,
  };
}

let ecarts = 0;
async function cas(nom: string, attendu: 'autorisé' | 'refusé', f: () => Promise<unknown>) {
  let reel: 'autorisé' | 'refusé';
  try { await f(); reel = 'autorisé'; } catch (e) {
    const code = (e as { code?: string }).code || '';
    if (!/permission|unauthorized/i.test(code + String(e))) { console.log(`  ERREUR  ${nom} : ${String(e).slice(0, 160)}`); ecarts++; return; }
    reel = 'refusé';
  }
  const ok = reel === attendu;
  if (!ok) ecarts++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCART '} ${nom.padEnd(62)} réel=${reel.padEnd(8)} attendu après=${attendu}`);
}

async function main() {
  const env: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-spordate-276',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
    storage: { rules: readFileSync('storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
  });
  await env.clearFirestore(); await env.clearStorage();
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = fs(ctx.firestore());
    await setDoc(doc(db, 'users', FINI), profil(FINI));
    await setDoc(doc(db, 'users', NONFINI), profil(NONFINI, { onboardingComplete: false }));
    await setDoc(doc(db, 'users', SUPPRIME), profil(SUPPRIME, { softDeletedAt: Timestamp.now() }));
    await setDoc(doc(db, 'users', ADMIN), profil(ADMIN, { role: 'admin' }));
    for (const u of [FINI, NONFINI]) await uploadBytes(ref(st(ctx.storage()), `selfies/${u}/1.jpg`), jpeg, { contentType: 'image/jpeg' });
  });

  const inconnu = env.authenticatedContext(INCONNU);
  const membre = env.authenticatedContext(FINI);
  const nonfini = env.authenticatedContext(NONFINI);
  const admin = env.authenticatedContext(ADMIN);
  const anonyme = env.unauthenticatedContext();
  const dbI = fs(inconnu.firestore()), dbM = fs(membre.firestore()), dbN = fs(nonfini.firestore()), dbA = fs(admin.firestore());

  console.log('\n== FUITE : un inconnu fraîchement inscrit');
  await cas('inconnu lit le selfie d\'un autre (storage)', 'refusé', () => getBytes(ref(st(inconnu.storage()), `selfies/${FINI}/1.jpg`)));
  await cas('inconnu lit le selfie d\'un profil non fini (storage)', 'refusé', () => getBytes(ref(st(inconnu.storage()), `selfies/${NONFINI}/1.jpg`)));
  await cas('inconnu lit users/{non fini}', 'refusé', () => getDoc(doc(dbI, 'users', NONFINI)));
  await cas('inconnu lit users/{supprimé}', 'refusé', () => getDoc(doc(dbI, 'users', SUPPRIME)));
  await cas('inconnu liste TOUTE la collection users', 'refusé', () => getDocs(collection(dbI, 'users')));
  await cas('inconnu liste users par referralCode, sans filtre « fini »', 'refusé', () => getDocs(query(collection(dbI, 'users'), where('referralCode', '==', 'X'), limit(1))));
  await cas('anonyme (non connecté) lit users/{fini}', 'refusé', () => getDoc(doc(fs(anonyme.firestore()), 'users', FINI)));
  await cas('anonyme lit un selfie', 'refusé', () => getBytes(ref(st(anonyme.storage()), `selfies/${FINI}/1.jpg`)));

  console.log('\n== CONTRE-PREUVE : ce qui doit continuer de marcher');
  await cas('propriétaire lit son selfie (storage)', 'autorisé', () => getBytes(ref(st(membre.storage()), `selfies/${FINI}/1.jpg`)));
  await cas('propriétaire NON FINI lit son selfie (storage)', 'autorisé', () => getBytes(ref(st(nonfini.storage()), `selfies/${NONFINI}/1.jpg`)));
  await cas('propriétaire envoie son selfie (storage)', 'autorisé', () => uploadBytes(ref(st(membre.storage()), `selfies/${FINI}/2.jpg`), jpeg, { contentType: 'image/jpeg' }));
  await cas('admin lit un selfie (storage, firestore.get inter-services)', 'autorisé', () => getBytes(ref(st(admin.storage()), `selfies/${NONFINI}/1.jpg`)));
  await cas('propriétaire NON FINI lit son propre users/{uid}', 'autorisé', () => getDoc(doc(dbN, 'users', NONFINI)));
  await cas('compte neuf lit son users/{uid} inexistant (AuthContext)', 'autorisé', () => getDoc(doc(dbI, 'users', INCONNU)));
  await cas('admin lit users/{non fini}', 'autorisé', () => getDoc(doc(dbA, 'users', NONFINI)));
  await cas('admin liste users (admin/manage, orderBy createdAt)', 'autorisé', () => getDocs(collection(dbA, 'users')));
  await cas('Découverte : liste where onboardingComplete==true limit 50', 'autorisé', () => getDocs(query(collection(dbM, 'users'), where('onboardingComplete', '==', true), limit(50))));
  await cas('Découverte d\'un NON FINI (membre venu par le pont)', 'autorisé', () => getDocs(query(collection(dbN, 'users'), where('onboardingComplete', '==', true), limit(50))));
  await cas('profil public / chat / avis / blocages : get users/{fini}', 'autorisé', () => getDoc(doc(dbN, 'users', FINI)));
  await cas('parrainage : referralCode + onboardingComplete==true', 'autorisé', () => getDocs(query(collection(dbI, 'users'), where('referralCode', '==', 'X'), where('onboardingComplete', '==', true), limit(1))));

  await env.clearFirestore(); await env.clearStorage();
  await env.cleanup();
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`);
  process.exit(ecarts === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
