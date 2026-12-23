/**
 * 273 lot 2 — règle passes/{id} : « Revoir les profils passés » efface les passes du membre.
 *  P1 un membre efface SES passes : OUI
 *  P2 un membre efface les passes d'un autre : NON
 *  P3 sans connexion : NON
 *  P4 l'admin garde le droit d'effacer
 *  P5 aucune autre ouverture : update par le membre NON, création au nom d'un autre NON, lecture d'un autre NON
 *
 * Lancer : firebase emulators:exec --project demo-spordate-273t --only firestore 'npx tsx tests/rules/passes-273.test.ts'
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';

const PROJET = 'demo-spordate-273t';
const [HOTE, PORT] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
const fs = (x: unknown) => x as Firestore;
let ecarts = 0;
function verifier(nom: string, ok: boolean, detail = '') { if (!ok) ecarts++; console.log(`  ${ok ? 'OK    ' : 'ÉCART '} ${nom}${detail ? ' — ' + detail : ''}`); }
async function cas(nom: string, attendu: 'autorisé' | 'refusé', f: () => Promise<unknown>) {
  let reel: 'autorisé' | 'refusé';
  try { await f(); reel = 'autorisé'; } catch (e) {
    if (!/permission/i.test(String((e as { code?: string }).code) + String(e))) { verifier(nom, false, 'ERREUR ' + String(e).slice(0, 140)); return; }
    reel = 'refusé';
  }
  verifier(nom, reel === attendu, `réel=${reel} attendu=${attendu}`);
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: PROJET,
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: HOTE, port: Number(PORT) },
  });
  await env.clearFirestore();
  const semer = async () => env.withSecurityRulesDisabled(async (c) => {
    const db = fs(c.firestore());
    await setDoc(doc(db, 'users/admin1'), { role: 'admin' });
    await setDoc(doc(db, 'users/alice'), { role: 'user' });
    await setDoc(doc(db, 'users/bob'), { role: 'user' });
    await setDoc(doc(db, 'passes/alice_bob'), { fromUid: 'alice', toUid: 'bob' });
    await setDoc(doc(db, 'passes/bob_alice'), { fromUid: 'bob', toUid: 'alice' });
  });
  const alice = () => fs(env.authenticatedContext('alice').firestore());
  const admin = () => fs(env.authenticatedContext('admin1').firestore());
  const anonyme = () => fs(env.unauthenticatedContext().firestore());

  console.log('\n== passes/{id} — suppression');
  await semer();
  await cas('P2 alice efface le pass de bob', 'refusé', () => deleteDoc(doc(alice(), 'passes/bob_alice')));
  await cas('P3 sans connexion, effacer un pass', 'refusé', () => deleteDoc(doc(anonyme(), 'passes/alice_bob')));
  await cas('P1 alice efface SON pass', 'autorisé', () => deleteDoc(doc(alice(), 'passes/alice_bob')));
  await cas('P4 l\'admin efface le pass de bob', 'autorisé', () => deleteDoc(doc(admin(), 'passes/bob_alice')));

  console.log('\n== aucune autre ouverture');
  await semer();
  await cas('P5a alice modifie SON pass (update)', 'refusé', () => updateDoc(doc(alice(), 'passes/alice_bob'), { toUid: 'x' }));
  await cas('P5b alice crée un pass au nom de bob', 'refusé', () => setDoc(doc(alice(), 'passes/bob_zed'), { fromUid: 'bob', toUid: 'zed' }));
  await cas('P5c alice lit le pass de bob', 'refusé', () => getDoc(doc(alice(), 'passes/bob_alice')));
  await cas('P5d alice crée SON pass (inchangé)', 'autorisé', () => setDoc(doc(alice(), 'passes/alice_zed'), { fromUid: 'alice', toUid: 'zed' }));
  await cas('P5e alice lit SON pass (inchangé)', 'autorisé', () => getDoc(doc(alice(), 'passes/alice_bob')));

  await env.cleanup();
  console.log(ecarts ? `\nROUGE — ${ecarts} écart(s)` : '\nVERT — 0 écart(s)');
  process.exit(ecarts ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
